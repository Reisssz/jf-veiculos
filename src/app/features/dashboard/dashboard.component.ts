import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ChartConfiguration } from 'chart.js';
import { VEHICLE_STATUS_LABELS } from '../../core/models/labels';
import { DashboardKpis } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { SupabaseService } from '../../core/services/supabase.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatMonth, formatNumber, formatPercent, todayIso } from '../../core/utils/format';
import { ChartComponent } from '../../shared/ui/chart.component';
import { KpiCardComponent } from '../../shared/ui/kpi-card.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui/page-header.component';
import { DashboardService } from './dashboard.service';

const STATUS_COLORS: Record<string, string> = {
  available: '#16a34a', reserved: '#2563eb', in_preparation: '#d97706', consignment: '#7c3aed', sold: '#64748b',
};
const FUNNEL_LABELS: Record<string, string> = { lead: 'Leads', visit: 'Visitas', proposal: 'Propostas', negotiating: 'Negociação', won: 'Vendas' };

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, PageHeaderComponent, KpiCardComponent, ChartComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Dashboard" [subtitle]="'Olá, ' + firstName() + '. Visão geral da operação.'">
      <label class="flex items-center gap-2 text-sm text-muted-foreground">
        Mês
        <input class="input w-40" type="month" [value]="month()" (change)="onMonth($event)" aria-label="Mês de referência" />
      </label>
    </ui-page-header>

    <section class="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-5" aria-label="Indicadores">
      <ui-kpi-card label="Veículos em estoque" icon="car" [loading]="loading()" [value]="fmtNum(k()?.stock_count)" [hint]="'Anunciado: ' + fmt(k()?.stock_asking_value)" />
      <ui-kpi-card label="Patrimônio em estoque" icon="briefcase" [loading]="loading()" [value]="fmt(k()?.stock_equity)" hint="Custo investido" />
      <ui-kpi-card label="Vendidos no mês" icon="repeat" [loading]="loading()" [value]="fmtNum(k()?.sold_month)" />
      <ui-kpi-card label="Faturamento do mês" icon="dollar" [loading]="loading()" [value]="fmt(k()?.revenue_month)" />
      <ui-kpi-card label="Lucro líquido do mês" icon="trend" [loading]="loading()" [value]="fmt(k()?.net_profit_month)"
                   [valueClass]="(k()?.net_profit_month ?? 0) < 0 ? 'text-danger' : 'text-success'"
                   [hint]="'Veículos ' + fmt(k()?.vehicle_profit_month) + ' − despesas ' + fmt(k()?.operating_expenses_month)" />
      @if (canSeeCash()) {
        <ui-kpi-card label="Saldo do período" icon="dollar" [loading]="loading()" [value]="fmt(balance())"
                     [valueClass]="balance() < 0 ? 'text-danger' : 'text-success'"
                     [hint]="'Entradas ' + fmt(cash()?.income) + ' · Saídas ' + fmt(cash()?.expense)" />
      }
      <ui-kpi-card label="Ticket médio" icon="tag" [loading]="loading()" [value]="fmt(k()?.avg_ticket)" />
      <ui-kpi-card label="Giro médio de estoque" icon="clock" [loading]="loading()" [value]="fmtNum(k()?.avg_turnover_days) + ' dias'" hint="Últimos 12 meses" />
      <ui-kpi-card label="A pagar (7 dias)" icon="alert" [loading]="loading()" [value]="fmt(k()?.payable_due)"
                   [hint]="(k()?.payable_overdue_count ?? 0) + ' vencida(s)'" />
      <ui-kpi-card label="A receber (7 dias)" icon="dollar" [loading]="loading()" [value]="fmt(k()?.receivable_due)"
                   [hint]="(k()?.receivable_overdue_count ?? 0) + ' vencida(s)'" />
      <ui-kpi-card label="Margem do mês" icon="chart" [loading]="loading()" [value]="margin()" hint="Lucro líquido / faturamento" />
    </section>

    <section class="mt-4 grid gap-4 lg:grid-cols-3">
      <div class="card p-4 lg:col-span-2">
        <h2 class="mb-3 text-sm font-semibold">Faturamento por mês</h2>
        <ui-chart [config]="revenueChart()" label="Gráfico de barras do faturamento mensal" />
      </div>
      <div class="card p-4">
        <h2 class="mb-3 text-sm font-semibold">Situação do estoque</h2>
        <ui-chart [config]="stockChart()" label="Gráfico de pizza da situação do estoque" />
      </div>
      <div class="card p-4 lg:col-span-2">
        <h2 class="mb-3 text-sm font-semibold">Evolução do lucro (veículos)</h2>
        <ui-chart [config]="profitChart()" label="Gráfico de linha da evolução do lucro" />
      </div>
      <div class="card p-4">
        <h2 class="mb-3 text-sm font-semibold">Funil de negociações (6 meses)</h2>
        <ui-chart [config]="funnelChart()" label="Funil de conversão das negociações" />
      </div>
    </section>

    <section class="mt-4 grid gap-4 lg:grid-cols-2">
      <div class="card p-4">
        <h2 class="mb-3 text-sm font-semibold">Top 5 veículos mais lucrativos</h2>
        @if (k()?.top_vehicles?.length) {
          <ol class="divide-y divide-border">
            @for (v of k()!.top_vehicles; track v.id; let i = $index) {
              <li class="flex items-center justify-between gap-3 py-2 text-sm">
                <a [routerLink]="['/estoque', v.id]" class="truncate hover:underline"><span class="mr-2 text-muted-foreground">{{ i + 1 }}.</span>{{ v.label }}</a>
                <span class="shrink-0 font-medium text-success">{{ fmt(v.net_profit) }} <span class="text-xs text-muted-foreground">({{ pct(v.margin_pct) }})</span></span>
              </li>
            }
          </ol>
        } @else { <ui-empty-state icon="car" title="Sem vendas no período" /> }
      </div>
      <div class="card p-4">
        <h2 class="mb-3 text-sm font-semibold">Vendedores com melhor desempenho</h2>
        @if (k()?.top_sellers?.length) {
          <ol class="divide-y divide-border">
            @for (s of k()!.top_sellers; track s.seller_id; let i = $index) {
              <li class="flex items-center justify-between gap-3 py-2 text-sm">
                <span class="truncate"><span class="mr-2 text-muted-foreground">{{ i + 1 }}.</span>{{ s.name }}</span>
                <span class="shrink-0 font-medium">{{ fmt(s.revenue) }} <span class="text-xs text-muted-foreground">({{ s.units }} un.)</span></span>
              </li>
            }
          </ol>
        } @else { <ui-empty-state icon="users" title="Sem vendas no mês" /> }
      </div>
    </section>
  `,
})
export class DashboardComponent {
  private readonly service = inject(DashboardService);
  private readonly auth = inject(AuthService);
  private readonly sb = inject(SupabaseService).client;
  private readonly toast = inject(ToastService);

  protected readonly month = signal(todayIso().slice(0, 7));
  protected readonly k = signal<DashboardKpis | null>(null);
  protected readonly loading = signal(true);
  protected readonly cash = signal<{ income: number; expense: number } | null>(null);
  protected readonly canSeeCash = computed(() => this.auth.hasRole('admin', 'manager', 'finance'));
  protected readonly balance = computed(() => (this.cash()?.income ?? 0) - (this.cash()?.expense ?? 0));

  protected readonly firstName = computed(() => (this.auth.profile()?.full_name ?? '').split(' ')[0]);
  protected readonly margin = computed(() => {
    const k = this.k();
    return k && k.revenue_month > 0 ? formatPercent((k.net_profit_month / k.revenue_month) * 100) : '—';
  });

  protected readonly revenueChart = computed<ChartConfiguration>(() => {
    const rows = this.k()?.revenue_by_month ?? [];
    return {
      type: 'bar',
      data: { labels: rows.map((r) => formatMonth(r.month)), datasets: [{ label: 'Faturamento', data: rows.map((r) => r.revenue), backgroundColor: '#2563eb', borderRadius: 4 }] },
      options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => formatCurrency(c.parsed.y as number) } } }, scales: { y: { ticks: { callback: (v) => this.short(Number(v)) } } } },
    };
  });

  protected readonly profitChart = computed<ChartConfiguration>(() => {
    const rows = this.k()?.revenue_by_month ?? [];
    return {
      type: 'line',
      data: { labels: rows.map((r) => formatMonth(r.month)), datasets: [{ label: 'Lucro', data: rows.map((r) => r.profit), borderColor: '#16a34a', backgroundColor: '#16a34a33', fill: true, tension: 0.3 }] },
      options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => formatCurrency(c.parsed.y as number) } } }, scales: { y: { ticks: { callback: (v) => this.short(Number(v)) } } } },
    };
  });

  protected readonly stockChart = computed<ChartConfiguration>(() => {
    const rows = (this.k()?.stock_by_status ?? []).filter((s) => s.status !== 'sold');
    return {
      type: 'doughnut',
      data: {
        labels: rows.map((r) => VEHICLE_STATUS_LABELS[r.status]),
        datasets: [{ data: rows.map((r) => r.count), backgroundColor: rows.map((r) => STATUS_COLORS[r.status]), borderWidth: 0 }],
      },
      options: { plugins: { legend: { position: 'bottom' } }, cutout: '60%' },
    };
  });

  protected readonly funnelChart = computed<ChartConfiguration>(() => {
    const rows = this.k()?.funnel ?? [];
    return {
      type: 'bar',
      data: { labels: rows.map((r) => FUNNEL_LABELS[r.stage]), datasets: [{ data: rows.map((r) => r.count), backgroundColor: ['#1e40af', '#2563eb', '#3b82f6', '#60a5fa', '#16a34a'], borderRadius: 4 }] },
      options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { precision: 0 } } } },
    };
  });

  protected readonly fmt = formatCurrency;
  protected readonly fmtNum = formatNumber;
  protected readonly pct = (v: number | null) => formatPercent(v);

  constructor() {
    void this.load();
    this.listenRealtime();
  }

  protected onMonth(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!value) return;
    this.month.set(value);
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const [data, cash] = await Promise.all([
      this.toast.attempt(this.service.kpis(`${this.month()}-01`)),
      this.canSeeCash() ? this.service.cashTotals(this.month()).catch(() => null) : Promise.resolve(null),
    ]);
    if (data) this.k.set(data);
    this.cash.set(cash);
    this.loading.set(false);
  }

  /** Live KPIs: any change in stock, negotiations or accounts triggers a debounced refresh. */
  private listenRealtime(): void {
    const companyId = this.auth.companyId();
    if (!companyId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let channel = this.sb.channel(`dashboard:${companyId}`);
    for (const table of ['vehicles', 'negotiations', 'financial_accounts']) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `company_id=eq.${companyId}` }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void this.load(), 800);
      });
    }
    channel.subscribe();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(timer);
      void this.sb.removeChannel(channel);
    });
  }

  private short(v: number): string {
    return Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil` : `R$ ${v}`;
  }
}
