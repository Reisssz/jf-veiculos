import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DreResult } from '../../core/models/models';
import { ExportService } from '../../core/services/export.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate, formatPercent, monthRange } from '../../core/utils/format';
import { IconComponent } from '../../shared/ui/icon.component';
import { KpiCardComponent } from '../../shared/ui/kpi-card.component';
import { dreLines, dreSectionRows } from './dre.utils';
import { FinanceService } from './finance.service';

@Component({
  selector: 'app-dre',
  imports: [FormsModule, KpiCardComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="flex flex-wrap items-end gap-3">
        <label><span class="label">De</span><input class="input" type="date" [ngModel]="from()" (ngModelChange)="set($event, to())" /></label>
        <label><span class="label">Até</span><input class="input" type="date" [ngModel]="to()" (ngModelChange)="set(from(), $event)" /></label>
        <button type="button" class="btn-outline" (click)="thisMonth()">Mês atual</button>
      </div>
      <button type="button" class="btn-outline" [disabled]="!dre()" (click)="exportPdf()"><ui-icon name="download" [size]="16" />PDF</button>
    </div>

    <div class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <ui-kpi-card label="Receita" icon="dollar" [loading]="loading()" [value]="money(dre()?.revenue)" />
      <ui-kpi-card label="Lucro bruto" icon="trend" [loading]="loading()" [value]="money(dre()?.gross_profit)" />
      <ui-kpi-card label="Lucro líquido" icon="chart" [loading]="loading()" [value]="money(dre()?.net_profit)" [valueClass]="(dre()?.net_profit ?? 0) < 0 ? 'text-danger' : 'text-success'" />
      <ui-kpi-card label="Margem líquida" icon="tag" [loading]="loading()" [value]="pct(dre()?.margin_pct)" />
    </div>

    <section class="card overflow-hidden">
      <table class="w-full text-sm">
        <caption class="sr-only">Demonstrativo de resultado do exercício</caption>
        <thead class="border-b border-border bg-muted/50"><tr><th class="th" scope="col">Conta</th><th class="th text-right" scope="col">Valor</th></tr></thead>
        <tbody class="divide-y divide-border">
          @for (l of lines(); track l.label) {
            <tr [class]="l.level === 'result' ? 'bg-accent font-semibold' : l.level === 'total' ? 'font-medium' : ''">
              <td class="td">{{ l.label }}</td>
              <td class="td text-right tabular-nums" [class.text-danger]="l.value < 0">{{ money(l.value) }}</td>
            </tr>
          } @empty { <tr><td class="px-3 py-10 text-center text-muted-foreground" colspan="2">Sem dados no período.</td></tr> }
        </tbody>
      </table>
    </section>
    <p class="mt-3 text-xs text-muted-foreground">Regime de competência: vendas e custos de veículos pela data da venda; despesas operacionais pelo lançamento de caixa.</p>
  `,
})
export class DreComponent {
  private readonly service = inject(FinanceService);
  private readonly toast = inject(ToastService);
  private readonly exporter = inject(ExportService);

  protected readonly from = signal(monthRange().from);
  protected readonly to = signal(monthRange().to);
  protected readonly dre = signal<DreResult | null>(null);
  protected readonly loading = signal(true);
  protected readonly lines = computed(() => (this.dre() ? dreLines(this.dre()!) : []));

  protected readonly money = formatCurrency;
  protected readonly pct = (v: number | undefined) => formatPercent(v ?? 0);

  constructor() {
    void this.load();
  }

  protected set(from: string, to: string): void {
    if (!from || !to) return;
    this.from.set(from);
    this.to.set(to);
    void this.load();
  }

  protected thisMonth(): void {
    const r = monthRange();
    this.set(r.from, r.to);
  }

  protected async exportPdf(): Promise<void> {
    const d = this.dre();
    if (!d) return;
    await this.toast.attempt(this.exporter.exportPdf({
      filename: `dre-${this.from()}-a-${this.to()}`, title: 'DRE – Demonstrativo de resultado', subtitle: `${formatDate(this.from())} a ${formatDate(this.to())}`,
      columns: [], rows: [], sections: [{ title: 'Demonstrativo', rows: dreSectionRows(d) }],
    }));
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const d = await this.toast.attempt(this.service.dre(this.from(), this.to()));
    if (d) this.dre.set(d);
    this.loading.set(false);
  }
}
