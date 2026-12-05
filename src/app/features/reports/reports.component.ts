import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ChartConfiguration } from 'chart.js';
import { ExportService } from '../../core/services/export.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatCurrency, monthRange, todayIso } from '../../core/utils/format';
import { ChartComponent } from '../../shared/ui/chart.component';
import { Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { NegotiationService } from '../negotiations/negotiation.service';
import { REPORTS, ReportData, ReportId, ReportsService, Row } from './reports.service';

@Component({
  selector: 'app-reports',
  imports: [FormsModule, PageHeaderComponent, DataTableComponent, ChartComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Relatórios" subtitle="Escolha o relatório, filtre o período e exporte em PDF, Excel ou CSV" />

    <div class="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <nav class="card h-fit p-2" aria-label="Relatórios disponíveis">
        @for (r of reports; track r.id) {
          <button type="button" class="flex w-full flex-col rounded-md px-3 py-2 text-left hover:bg-muted" [class.bg-accent]="selected() === r.id" [attr.aria-current]="selected() === r.id" (click)="select(r.id)">
            <span class="text-sm font-medium" [class.text-primary]="selected() === r.id">{{ r.label }}</span>
            <span class="text-xs text-muted-foreground">{{ r.description }}</span>
          </button>
        }
      </nav>

      <div class="min-w-0">
        <div class="card mb-4 flex flex-wrap items-end gap-3 p-3">
          @if (current().usesPeriod) {
            <label><span class="label">De</span><input class="input" type="date" [ngModel]="from()" (ngModelChange)="from.set($event)" /></label>
            <label><span class="label">Até</span><input class="input" type="date" [ngModel]="to()" (ngModelChange)="to.set($event)" /></label>
            <div class="flex gap-1">
              <button type="button" class="btn-ghost text-xs" (click)="preset('month')">Mês atual</button>
              <button type="button" class="btn-ghost text-xs" (click)="preset('90')">90 dias</button>
              <button type="button" class="btn-ghost text-xs" (click)="preset('year')">Ano</button>
            </div>
          }
          @if (current().usesSeller) {
            <label><span class="label">Vendedor</span>
              <select class="input" [ngModel]="sellerId()" (ngModelChange)="sellerId.set($event)"><option value="">Todos</option>@for (s of sellers(); track s.id) { <option [value]="s.id">{{ s.full_name }}</option> }</select>
            </label>
          }
          <button type="button" class="btn-primary" [disabled]="loading()" (click)="run()">{{ loading() ? 'Gerando...' : 'Gerar relatório' }}</button>
        </div>

        @if (data(); as d) {
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div><h2 class="text-base font-semibold">{{ d.title }}</h2><p class="text-xs text-muted-foreground">{{ d.subtitle }} · {{ d.rows.length }} linha(s)</p></div>
            <div class="flex gap-2">
              <button type="button" class="btn-outline" (click)="doExport('pdf')"><ui-icon name="download" [size]="16" />PDF</button>
              <button type="button" class="btn-outline" (click)="doExport('xlsx')"><ui-icon name="download" [size]="16" />Excel</button>
              <button type="button" class="btn-outline" (click)="doExport('csv')"><ui-icon name="download" [size]="16" />CSV</button>
            </div>
          </div>

          <div class="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            @for (s of d.summary; track s[0]) {
              <div class="card p-3"><p class="text-xs text-muted-foreground">{{ s[0] }}</p><p class="mt-0.5 text-lg font-semibold tabular-nums">{{ s[1] }}</p></div>
            }
          </div>

          @if (chart(); as ch) {
            <div class="card mb-4 p-4"><h3 class="mb-3 text-sm font-semibold">Comparativo dos últimos 12 meses</h3><ui-chart [config]="ch" label="Comparativo mensal de faturamento e lucro" /></div>
          }

          @for (sec of d.sections ?? []; track sec.title) {
            <section class="card mb-4 overflow-hidden">
              <table class="w-full text-sm">
                <caption class="sr-only">{{ sec.title }}</caption>
                <thead class="border-b border-border bg-muted/50"><tr><th class="th" scope="col">{{ sec.title }}</th><th class="th text-right" scope="col">Valor</th></tr></thead>
                <tbody class="divide-y divide-border">@for (r of sec.rows; track $index) { <tr><td class="td">{{ r[0] }}</td><td class="td text-right tabular-nums">{{ r[1] }}</td></tr> }</tbody>
              </table>
            </section>
          }

          <ui-data-table [columns]="columns()" [rows]="d.rows" [pageSize]="15" trackKey="__none" emptyText="Nenhum dado para os filtros selecionados." />
        } @else {
          <div class="card px-4 py-16 text-center text-sm text-muted-foreground">Selecione os filtros e clique em “Gerar relatório”.</div>
        }
      </div>
    </div>
  `,
})
export class ReportsComponent {
  private readonly service = inject(ReportsService);
  private readonly negotiations = inject(NegotiationService);
  private readonly exporter = inject(ExportService);
  private readonly toast = inject(ToastService);

  protected readonly reports = REPORTS;
  protected readonly selected = signal<ReportId>('profit');
  protected readonly current = computed(() => REPORTS.find((r) => r.id === this.selected())!);
  protected readonly from = signal(monthRange().from);
  protected readonly to = signal(monthRange().to);
  protected readonly sellerId = signal('');
  protected readonly sellers = signal<{ id: string; full_name: string }[]>([]);
  protected readonly data = signal<ReportData | null>(null);
  protected readonly loading = signal(false);

  protected readonly columns = computed<Column<Row>[]>(() =>
    (this.data()?.columns ?? []).map((c, i) => ({
      key: `c${i}`, label: c.header, sortable: true, align: c.kind && c.kind !== 'text' ? 'right' : 'left',
      value: (r) => {
        const v = c.value(r);
        return c.kind === 'currency' && typeof v === 'number' ? formatCurrency(v) : v;
      },
    })),
  );

  protected readonly chart = computed<ChartConfiguration | null>(() => {
    const c = this.data()?.chart;
    if (!c) return null;
    return {
      type: 'bar',
      data: {
        labels: c.labels,
        datasets: [
          { label: 'Faturamento', data: c.revenue, backgroundColor: '#2563eb', borderRadius: 3 },
          { label: 'Lucro', data: c.profit, backgroundColor: '#16a34a', borderRadius: 3 },
        ],
      },
      options: { plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (x) => `${x.dataset.label}: ${formatCurrency(x.parsed.y as number)}` } } } },
    };
  });

  constructor() {
    void this.negotiations.sellers().then((s) => this.sellers.set(s)).catch(() => undefined);
  }

  protected select(id: ReportId): void {
    this.selected.set(id);
    this.data.set(null);
  }

  protected preset(kind: 'month' | '90' | 'year'): void {
    if (kind === 'month') {
      const r = monthRange();
      this.from.set(r.from);
      this.to.set(r.to);
    } else if (kind === '90') {
      this.from.set(addDays(todayIso(), -90));
      this.to.set(todayIso());
    } else {
      this.from.set(`${new Date().getFullYear()}-01-01`);
      this.to.set(todayIso());
    }
  }

  protected async run(): Promise<void> {
    if (this.current().usesPeriod && this.from() > this.to()) return void this.toast.error('A data inicial deve ser anterior à final.');
    this.loading.set(true);
    const result = await this.toast.attempt(this.service.build(this.selected(), { from: this.from(), to: this.to(), sellerId: this.sellerId() }));
    this.loading.set(false);
    if (result) this.data.set(result);
  }

  protected async doExport(format: 'pdf' | 'xlsx' | 'csv'): Promise<void> {
    const d = this.data();
    if (!d) return;
    if (format === 'csv') this.exporter.exportCsv(d.filename, d.columns, d.rows);
    else if (format === 'xlsx') await this.toast.attempt(this.exporter.exportXlsx(d.filename, d.columns, d.rows, d.title));
    else await this.toast.attempt(this.exporter.exportPdf({ filename: d.filename, title: d.title, subtitle: d.subtitle, columns: d.columns, rows: d.rows, summary: d.summary, sections: d.sections, orientation: d.columns.length > 6 ? 'landscape' : 'portrait' }));
  }
}
