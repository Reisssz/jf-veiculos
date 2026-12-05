import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ChartConfiguration } from 'chart.js';
import { CashFlowRow } from '../../core/models/models';
import { ExportColumn, ExportService } from '../../core/services/export.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatCurrency, formatDate, formatMonth, toIsoDate, todayIso } from '../../core/utils/format';
import { ChartComponent } from '../../shared/ui/chart.component';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { KpiCardComponent } from '../../shared/ui/kpi-card.component';
import { FinanceService } from './finance.service';

type Period = 'day' | 'week' | 'month' | 'year';

interface Preset { id: Period; label: string; range: () => { from: string; to: string } }

const PRESETS: Preset[] = [
  { id: 'day', label: 'Diário', range: () => ({ from: addDays(todayIso(), -29), to: todayIso() }) },
  { id: 'week', label: 'Semanal', range: () => ({ from: addDays(todayIso(), -7 * 11), to: todayIso() }) },
  { id: 'month', label: 'Mensal', range: () => ({ from: toIsoDate(new Date(new Date().getFullYear(), new Date().getMonth() - 11, 1)), to: todayIso() }) },
  { id: 'year', label: 'Anual', range: () => ({ from: `${new Date().getFullYear() - 4}-01-01`, to: todayIso() }) },
];

@Component({
  selector: 'app-cash-flow',
  imports: [FormsModule, ChartComponent, DataTableComponent, CellDirective, KpiCardComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="flex flex-wrap items-end gap-3">
        <div class="flex rounded-lg border border-border p-0.5" role="group" aria-label="Período">
          @for (p of presets; track p.id) {
            <button type="button" class="tab" [class.tab-active]="period() === p.id && preset() === p.id" (click)="applyPreset(p)">{{ p.label }}</button>
          }
        </div>
        <label><span class="label">De</span><input class="input" type="date" [ngModel]="from()" (ngModelChange)="custom($event, to())" /></label>
        <label><span class="label">Até</span><input class="input" type="date" [ngModel]="to()" (ngModelChange)="custom(from(), $event)" /></label>
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn-outline" (click)="doExport('xlsx')"><ui-icon name="download" [size]="16" />Excel</button>
        <button type="button" class="btn-outline" (click)="doExport('pdf')"><ui-icon name="download" [size]="16" />PDF</button>
      </div>
    </div>

    <div class="mb-4 grid grid-cols-3 gap-3">
      <ui-kpi-card label="Entradas" icon="trend" [value]="money(totals().income)" valueClass="text-success" />
      <ui-kpi-card label="Saídas" icon="alert" [value]="money(totals().expense)" valueClass="text-danger" />
      <ui-kpi-card label="Resultado" icon="dollar" [value]="money(totals().income - totals().expense)" [valueClass]="totals().income < totals().expense ? 'text-danger' : 'text-success'" />
    </div>

    <div class="card mb-4 p-4"><ui-chart [config]="chart()" [height]="300" label="Fluxo de caixa: entradas, saídas e saldo acumulado" /></div>

    <ui-data-table [columns]="columns" [rows]="rows()" [loading]="loading()" [pageSize]="20" emptyText="Sem movimentações no período.">
      <ng-template uiCell="income" let-r><span class="text-success tabular-nums">{{ money(r.income) }}</span></ng-template>
      <ng-template uiCell="expense" let-r><span class="text-danger tabular-nums">{{ money(r.expense) }}</span></ng-template>
      <ng-template uiCell="balance" let-r><span class="font-medium tabular-nums" [class.text-danger]="r.balance < 0">{{ money(r.balance) }}</span></ng-template>
    </ui-data-table>
  `,
})
export class CashFlowComponent {
  private readonly service = inject(FinanceService);
  private readonly toast = inject(ToastService);
  private readonly exporter = inject(ExportService);

  protected readonly presets = PRESETS;
  protected readonly period = signal<Period>('day');
  protected readonly preset = signal<Period | null>('day');
  protected readonly from = signal(PRESETS[0].range().from);
  protected readonly to = signal(PRESETS[0].range().to);
  protected readonly rows = signal<CashFlowRow[]>([]);
  protected readonly loading = signal(true);

  protected readonly totals = computed(() => ({
    income: this.rows().reduce((s, r) => s + r.income, 0),
    expense: this.rows().reduce((s, r) => s + r.expense, 0),
  }));

  protected readonly columns: Column<CashFlowRow>[] = [
    { key: 'period', label: 'Período', sortable: true, value: (r) => this.label(r.period) },
    { key: 'income', label: 'Entradas', align: 'right', value: (r) => r.income },
    { key: 'expense', label: 'Saídas', align: 'right', value: (r) => r.expense },
    { key: 'balance', label: 'Saldo', align: 'right', value: (r) => r.balance },
  ];

  protected readonly chart = computed<ChartConfiguration>(() => {
    const rows = this.rows();
    let acc = 0;
    return {
      type: 'bar',
      data: {
        labels: rows.map((r) => this.label(r.period)),
        datasets: [
          { type: 'line', label: 'Saldo acumulado', data: rows.map((r) => (acc += r.balance)), borderColor: '#2563eb', backgroundColor: '#2563eb', tension: 0.25, yAxisID: 'y' },
          { type: 'bar', label: 'Entradas', data: rows.map((r) => r.income), backgroundColor: '#16a34a', borderRadius: 3 },
          { type: 'bar', label: 'Saídas', data: rows.map((r) => r.expense), backgroundColor: '#dc2626', borderRadius: 3 },
        ],
      },
      options: { plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${formatCurrency(c.parsed.y as number)}` } } } },
    };
  });

  protected readonly money = formatCurrency;

  constructor() {
    void this.load();
  }

  protected applyPreset(p: Preset): void {
    const r = p.range();
    this.period.set(p.id);
    this.preset.set(p.id);
    this.from.set(r.from);
    this.to.set(r.to);
    void this.load();
  }

  protected custom(from: string, to: string): void {
    if (!from || !to) return;
    this.preset.set(null);
    this.from.set(from);
    this.to.set(to);
    void this.load();
  }

  protected async doExport(format: 'xlsx' | 'pdf'): Promise<void> {
    const cols: ExportColumn<CashFlowRow>[] = [
      { header: 'Período', value: (r) => this.label(r.period) },
      { header: 'Entradas', value: (r) => r.income, kind: 'currency' },
      { header: 'Saídas', value: (r) => r.expense, kind: 'currency' },
      { header: 'Saldo', value: (r) => r.balance, kind: 'currency' },
    ];
    const name = `fluxo-de-caixa-${this.from()}-a-${this.to()}`;
    if (format === 'xlsx') await this.toast.attempt(this.exporter.exportXlsx(name, cols, this.rows(), 'Fluxo de caixa'));
    else await this.toast.attempt(this.exporter.exportPdf({
      filename: name, title: 'Fluxo de caixa', subtitle: `${formatDate(this.from())} a ${formatDate(this.to())}`, columns: cols, rows: this.rows(),
      summary: [['Entradas', formatCurrency(this.totals().income)], ['Saídas', formatCurrency(this.totals().expense)], ['Resultado', formatCurrency(this.totals().income - this.totals().expense)]],
    }));
  }

  private label(iso: string): string {
    switch (this.period()) {
      case 'year': return iso.slice(0, 4);
      case 'month': return formatMonth(iso.slice(0, 7));
      case 'week': return `Sem. ${formatDate(iso).slice(0, 5)}`;
      default: return formatDate(iso).slice(0, 5);
    }
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const rows = await this.toast.attempt(this.service.cashFlow(this.from(), this.to(), this.period()));
    if (rows) this.rows.set(rows);
    this.loading.set(false);
  }
}
