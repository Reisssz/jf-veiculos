import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NEGOTIATION_STATUS_LABELS, NEGOTIATION_STATUS_OPTIONS, PAYMENT_LABELS } from '../../core/models/labels';
import { Negotiation } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ExportColumn, ExportService } from '../../core/services/export.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate } from '../../core/utils/format';
import { StatusBadgeComponent } from '../../shared/ui/badge.component';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { NegotiationService } from './negotiation.service';

@Component({
  selector: 'app-negotiation-list',
  imports: [FormsModule, RouterLink, PageHeaderComponent, DataTableComponent, CellDirective, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Negociações e trocas" subtitle="Funil de vendas, propostas e fechamentos">
      <button type="button" class="btn-outline" (click)="doExport('xlsx')"><ui-icon name="download" [size]="16" />Excel</button>
      <button type="button" class="btn-outline" (click)="doExport('pdf')"><ui-icon name="download" [size]="16" />PDF</button>
      @if (canWrite()) { <a routerLink="nova" class="btn-primary"><ui-icon name="plus" [size]="16" />Nova negociação</a> }
    </ui-page-header>

    <div class="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por situação">
      <button type="button" class="tab border border-border" [class.tab-active]="!status()" (click)="status.set('')">Todas ({{ rows().length }})</button>
      @for (o of statusOptions; track o.value) {
        <button type="button" class="tab border border-border" [class.tab-active]="status() === o.value" (click)="status.set(o.value)">{{ o.label }} ({{ counts()[o.value] ?? 0 }})</button>
      }
    </div>

    <div class="card mb-4 flex flex-wrap items-end gap-3 p-3">
      <label class="min-w-56 flex-1"><span class="label">Buscar</span><input class="input" type="search" placeholder="Cliente, veículo ou placa" [ngModel]="search()" (ngModelChange)="search.set($event)" /></label>
      <p class="text-sm text-muted-foreground">Valor em aberto no funil: <strong class="text-foreground">{{ money(pipelineValue()) }}</strong></p>
    </div>

    <ui-data-table [columns]="columns" [rows]="filtered()" [loading]="loading()" [pageSize]="15" [clickable]="true" (rowClick)="open($event)" emptyText="Nenhuma negociação encontrada.">
      <ng-template uiCell="number" let-n><span class="font-medium">#{{ n.number }}</span></ng-template>
      <ng-template uiCell="status" let-n><ui-status-badge kind="negotiation" [value]="n.status" /></ng-template>
    </ui-data-table>
  `,
})
export class NegotiationListComponent {
  private readonly service = inject(NegotiationService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly exporter = inject(ExportService);

  protected readonly statusOptions = NEGOTIATION_STATUS_OPTIONS;
  protected readonly rows = signal<Negotiation[]>([]);
  protected readonly loading = signal(true);
  protected readonly status = signal('');
  protected readonly search = signal('');
  protected readonly canWrite = computed(() => this.auth.hasRole('admin', 'manager', 'seller'));

  protected readonly counts = computed(() => {
    const c: Record<string, number> = {};
    for (const n of this.rows()) c[n.status] = (c[n.status] ?? 0) + 1;
    return c;
  });
  protected readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.rows().filter((n) => (!this.status() || n.status === this.status())
      && (!q || `${n.customer?.name} ${n.vehicle?.brand} ${n.vehicle?.model} ${n.vehicle?.plate}`.toLowerCase().includes(q)));
  });
  protected readonly pipelineValue = computed(() => this.rows().filter((n) => ['lead', 'visit', 'proposal', 'negotiating'].includes(n.status)).reduce((s, n) => s + n.sale_price, 0));

  protected readonly columns: Column<Negotiation>[] = [
    { key: 'number', label: 'Nº', sortable: true },
    { key: 'customer', label: 'Cliente', sortable: true, value: (n) => n.customer?.name },
    { key: 'vehicle', label: 'Veículo', value: (n) => `${n.vehicle?.brand ?? ''} ${n.vehicle?.model ?? ''} ${n.vehicle?.plate ?? ''}`.trim() },
    { key: 'status', label: 'Situação' },
    { key: 'sale_price', label: 'Valor', align: 'right', sortable: true, value: (n) => formatCurrency(n.sale_price) },
    { key: 'seller', label: 'Vendedor', value: (n) => n.seller?.full_name },
    { key: 'created_at', label: 'Criada em', sortable: true, value: (n) => formatDate(n.created_at) },
  ];

  protected readonly money = formatCurrency;

  constructor() {
    void this.load();
  }

  protected open(n: Negotiation): void {
    void this.router.navigate(['/negociacoes', n.id]);
  }

  protected async doExport(format: 'xlsx' | 'pdf'): Promise<void> {
    const cols: ExportColumn<Negotiation>[] = [
      { header: 'Nº', value: (n) => n.number, kind: 'number' },
      { header: 'Cliente', value: (n) => n.customer?.name },
      { header: 'Veículo', value: (n) => `${n.vehicle?.brand ?? ''} ${n.vehicle?.model ?? ''} ${n.vehicle?.plate ?? ''}`.trim() },
      { header: 'Situação', value: (n) => NEGOTIATION_STATUS_LABELS[n.status] },
      { header: 'Pagamento', value: (n) => PAYMENT_LABELS[n.payment_method] },
      { header: 'Vendedor', value: (n) => n.seller?.full_name },
      { header: 'Criada em', value: (n) => formatDate(n.created_at) },
      { header: 'Valor', value: (n) => n.sale_price, kind: 'currency' },
    ];
    const name = `negociacoes-${new Date().toISOString().slice(0, 10)}`;
    if (format === 'xlsx') await this.toast.attempt(this.exporter.exportXlsx(name, cols, this.filtered(), 'Negociações'));
    else await this.toast.attempt(this.exporter.exportPdf({ filename: name, title: 'Relatório de negociações e trocas', subtitle: `${this.filtered().length} negociações`, columns: cols, rows: this.filtered(), orientation: 'landscape' }));
  }

  private async load(): Promise<void> {
    const rows = await this.toast.attempt(this.service.list());
    if (rows) this.rows.set(rows);
    this.loading.set(false);
  }
}
