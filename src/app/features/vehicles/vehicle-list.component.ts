import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CONDITION_LABELS, VEHICLE_STATUS_LABELS, VEHICLE_STATUS_OPTIONS, VEHICLE_TYPE_LABELS } from '../../core/models/labels';
import { VehicleFinancials } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ExportColumn, ExportService } from '../../core/services/export.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { stockAgeLevel } from '../../core/utils/calc';
import { formatCurrency, formatDate, formatNumber, formatPercent } from '../../core/utils/format';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui/page-header.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { StatusBadgeComponent } from '../../shared/ui/badge.component';
import { VehicleService } from './vehicle.service';

const PAGE_SIZE = 12;
type Scope = 'stock' | 'sold' | 'all';

@Component({
  selector: 'app-vehicle-list',
  imports: [FormsModule, RouterLink, PageHeaderComponent, DataTableComponent, CellDirective, StatusBadgeComponent, IconComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Estoque de veículos" [subtitle]="filtered().length + ' de ' + scoped().length + (scope() === 'sold' ? ' veículos vendidos' : ' veículos')">
      <div class="relative">
        <button type="button" class="btn-outline" aria-haspopup="menu" [attr.aria-expanded]="exportOpen()" (click)="exportOpen.set(!exportOpen())">
          <ui-icon name="download" [size]="16" />Exportar
        </button>
        @if (exportOpen()) {
          <div class="animate-in absolute right-0 z-10 mt-1 w-36 rounded-lg border border-border bg-card p-1 shadow-lg" role="menu">
            <button type="button" role="menuitem" class="btn-ghost w-full justify-start" (click)="doExport('pdf')">PDF</button>
            <button type="button" role="menuitem" class="btn-ghost w-full justify-start" (click)="doExport('xlsx')">Excel (XLSX)</button>
            <button type="button" role="menuitem" class="btn-ghost w-full justify-start" (click)="doExport('csv')">CSV</button>
          </div>
        }
      </div>
      @if (canWrite()) { <a routerLink="novo" class="btn-primary"><ui-icon name="plus" [size]="16" />Novo veículo</a> }
    </ui-page-header>

    <div class="mb-4 flex gap-2 overflow-x-auto" role="tablist" aria-label="Exibir veículos">
      @for (t of scopes; track t.id) {
        <button type="button" role="tab" class="tab border border-border" [class.tab-active]="scope() === t.id" [attr.aria-selected]="scope() === t.id" (click)="setScope(t.id)">
          {{ t.label }}<span class="ml-1.5 text-xs opacity-70">{{ counts()[t.id] }}</span>
        </button>
      }
    </div>

    <div class="card mb-4 p-3">
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative min-w-56 flex-1">
          <span class="pointer-events-none absolute top-2.5 left-3 text-muted-foreground"><ui-icon name="search" [size]="16" /></span>
          <input class="input pl-9" type="search" placeholder="Buscar por placa, chassi, marca ou modelo" aria-label="Buscar veículos"
                 [ngModel]="search()" (ngModelChange)="search.set($event); page.set(0)" />
        </div>
        @if (scope() !== 'sold') {
          <select class="input w-auto" aria-label="Situação" [ngModel]="status()" (ngModelChange)="status.set($event); page.set(0)">
            <option value="">Todas as situações</option>
            @for (o of statusOptions(); track o.value) { <option [value]="o.value">{{ o.label }}</option> }
          </select>
        }
        <select class="input w-auto" aria-label="Tipo" [ngModel]="type()" (ngModelChange)="type.set($event); page.set(0)">
          <option value="">Carros e motos</option>
          <option value="car">Carros</option>
          <option value="motorcycle">Motos</option>
        </select>
        <button type="button" class="btn-outline" [attr.aria-expanded]="advanced()" (click)="advanced.set(!advanced())"><ui-icon name="filter" [size]="16" />Filtros</button>
        <div class="ml-auto flex rounded-md border border-border p-0.5" role="group" aria-label="Modo de exibição">
          <button type="button" class="btn-icon size-8" [class.bg-accent]="view() === 'cards'" aria-label="Cards" (click)="view.set('cards')"><ui-icon name="dashboard" [size]="16" /></button>
          <button type="button" class="btn-icon size-8" [class.bg-accent]="view() === 'table'" aria-label="Tabela" (click)="view.set('table')"><ui-icon name="menu" [size]="16" /></button>
        </div>
      </div>
      @if (advanced()) {
        <div class="animate-in mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3 md:grid-cols-5">
          <label><span class="label">Marca</span>
            <select class="input" [ngModel]="brand()" (ngModelChange)="brand.set($event); page.set(0)">
              <option value="">Todas</option>
              @for (b of brands(); track b) { <option [value]="b">{{ b }}</option> }
            </select>
          </label>
          <label><span class="label">Ano de</span><input class="input" type="number" min="1900" [ngModel]="yearFrom()" (ngModelChange)="yearFrom.set($event); page.set(0)" /></label>
          <label><span class="label">Ano até</span><input class="input" type="number" min="1900" [ngModel]="yearTo()" (ngModelChange)="yearTo.set($event); page.set(0)" /></label>
          <label><span class="label">Preço de (R$)</span><input class="input" type="number" min="0" [ngModel]="priceFrom()" (ngModelChange)="priceFrom.set($event); page.set(0)" /></label>
          <label><span class="label">Preço até (R$)</span><input class="input" type="number" min="0" [ngModel]="priceTo()" (ngModelChange)="priceTo.set($event); page.set(0)" /></label>
          @if (scope() !== 'sold') {
            <label class="flex items-center gap-2 text-sm md:col-span-3">
              <input type="checkbox" [ngModel]="staleOnly()" (ngModelChange)="staleOnly.set($event); page.set(0)" />
              Somente parados há mais de {{ staleDays() }} dias
            </label>
          }
          <button type="button" class="btn-ghost md:col-start-5" (click)="clear()">Limpar filtros</button>
        </div>
      }
    </div>

    @if (view() === 'table') {
      <ui-data-table [columns]="columns()" [rows]="filtered()" [loading]="loading()" [pageSize]="15" [clickable]="true" (rowClick)="open($event)" [emptyText]="scope() === 'sold' ? 'Nenhum veículo vendido ainda.' : 'Nenhum registro encontrado.'">
        <ng-template uiCell="sold_date" let-v>{{ date(v.sold_date) }}</ng-template>
        <ng-template uiCell="sale_price" let-v>{{ money(v.sale_price) }}</ng-template>
        <ng-template uiCell="total_cost" let-v>{{ money(v.total_cost) }}</ng-template>
        <ng-template uiCell="net" let-v><span class="font-medium" [class]="(v.net_profit ?? 0) < 0 ? 'text-danger' : 'text-success'">{{ money(v.net_profit) }}</span></ng-template>
        <ng-template uiCell="margin_pct" let-v>{{ pct(v.margin_pct) }}</ng-template>
        <ng-template uiCell="vehicle" let-v>
          <div class="font-medium">{{ v.brand }} {{ v.model }}</div>
          <div class="text-xs text-muted-foreground">{{ v.version }} · {{ typeLabel(v.type) }}</div>
        </ng-template>
        <ng-template uiCell="status" let-v><ui-status-badge kind="vehicle" [value]="v.status" /></ng-template>
        <ng-template uiCell="days" let-v>
          <span [class]="ageClass(v)">{{ v.days_in_stock }} d @if (isStale(v)) { <ui-icon name="alert" [size]="14" /> }</span>
        </ng-template>
        <ng-template uiCell="margin" let-v>
          <span [class]="v.projected_profit < 0 ? 'text-danger' : 'text-success'">{{ money(v.projected_profit) }}</span>
        </ng-template>
      </ui-data-table>
    } @else {
      @if (loading()) {
        <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">@for (i of [1,2,3,4]; track i) { <div class="skeleton h-64"></div> }</div>
      } @else if (!filtered().length) {
        <div class="card"><ui-empty-state icon="car" [title]="scope() === 'sold' ? 'Nenhum veículo vendido' : 'Nenhum veículo encontrado'" [description]="scope() === 'sold' ? 'As vendas concluídas nas negociações aparecem aqui.' : 'Ajuste os filtros ou cadastre um novo veículo.'" /></div>
      } @else {
        <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          @for (v of pageRows(); track v.id) {
            <a [routerLink]="['/estoque', v.id]" class="card group overflow-hidden transition-shadow hover:shadow-md">
              <div class="relative aspect-[4/3] bg-muted">
                @if (cover(v); as url) { <img [src]="url" [alt]="v.brand + ' ' + v.model" class="size-full object-cover" loading="lazy" /> }
                @else { <div class="flex size-full items-center justify-center text-muted-foreground"><ui-icon name="car" [size]="36" /></div> }
                <span class="absolute top-2 left-2"><ui-status-badge kind="vehicle" [value]="v.status" /></span>
                @if (isStale(v)) {
                  <span class="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-danger px-2 py-0.5 text-xs font-medium text-white"><ui-icon name="clock" [size]="12" />{{ v.days_in_stock }} dias</span>
                }
              </div>
              <div class="space-y-1 p-3">
                <p class="truncate font-semibold group-hover:text-primary">{{ v.brand }} {{ v.model }}</p>
                <p class="truncate text-xs text-muted-foreground">{{ v.version || '—' }} · {{ v.year_manufacture }}/{{ v.year_model }} · {{ num(v.mileage) }} km</p>
                <div class="flex items-end justify-between pt-1">
                  @if (v.status === 'sold') {
                    <div><p class="text-base font-semibold tabular-nums sm:text-lg">{{ money(v.sale_price) }}</p>
                      <p class="text-xs text-muted-foreground">Vendido em {{ date(v.sold_date) }}</p></div>
                    <div class="text-right"><p class="text-xs font-semibold tabular-nums" [class]="(v.net_profit ?? 0) < 0 ? 'text-danger' : 'text-success'">{{ money(v.net_profit) }}</p>
                      <p class="text-xs text-muted-foreground">{{ pct(v.margin_pct) }}</p></div>
                  } @else {
                    <div><p class="text-base font-semibold tabular-nums sm:text-lg">{{ money(v.asking_price) }}</p>
                      <p class="text-xs text-muted-foreground">Custo {{ money(v.total_cost) }}</p></div>
                    <span class="text-xs font-medium" [class]="v.projected_profit < 0 ? 'text-danger' : 'text-success'">{{ pct(v.projected_margin_pct) }}</span>
                  }
                </div>
                <p class="text-xs text-muted-foreground">{{ v.plate || 's/ placa' }}</p>
              </div>
            </a>
          }
        </div>
        @if (pageCount() > 1) {
          <div class="mt-4 flex items-center justify-center gap-2 text-sm">
            <button type="button" class="btn-outline" [disabled]="page() === 0" (click)="page.set(page() - 1)">Anterior</button>
            <span class="text-muted-foreground">{{ page() + 1 }} / {{ pageCount() }}</span>
            <button type="button" class="btn-outline" [disabled]="page() >= pageCount() - 1" (click)="page.set(page() + 1)">Próxima</button>
          </div>
        }
      }
    }
  `,
})
export class VehicleListComponent {
  private readonly service = inject(VehicleService);
  private readonly storage = inject(StorageService);
  private readonly exporter = inject(ExportService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly scopes: { id: Scope; label: string }[] = [
    { id: 'stock', label: 'Em estoque' }, { id: 'sold', label: 'Vendidos' }, { id: 'all', label: 'Todos' },
  ];
  protected readonly scope = signal<Scope>('stock');
  protected readonly statusOptions = computed(() => VEHICLE_STATUS_OPTIONS.filter((o) => this.scope() === 'all' || o.value !== 'sold'));
  protected readonly rows = signal<VehicleFinancials[]>([]);
  protected readonly loading = signal(true);
  protected readonly covers = signal<Map<string, string>>(new Map());
  protected readonly view = signal<'cards' | 'table'>('cards');
  protected readonly advanced = signal(false);
  protected readonly exportOpen = signal(false);
  protected readonly page = signal(0);

  protected readonly search = signal('');
  protected readonly status = signal('');
  protected readonly type = signal('');
  protected readonly brand = signal('');
  protected readonly yearFrom = signal<number | null>(null);
  protected readonly yearTo = signal<number | null>(null);
  protected readonly priceFrom = signal<number | null>(null);
  protected readonly priceTo = signal<number | null>(null);
  protected readonly staleOnly = signal(false);

  protected readonly canWrite = computed(() => this.auth.hasRole('admin', 'manager', 'seller'));
  protected readonly staleDays = computed(() => this.auth.company()?.stale_stock_days ?? 60);
  protected readonly brands = computed(() => [...new Set(this.rows().map((r) => r.brand))].sort((a, b) => a.localeCompare(b, 'pt-BR')));

  protected readonly scoped = computed(() => {
    const rows = this.rows();
    switch (this.scope()) {
      case 'stock': return rows.filter((v) => v.status !== 'sold');
      case 'sold': return rows.filter((v) => v.status === 'sold').sort((a, b) => (b.sold_date ?? '').localeCompare(a.sold_date ?? ''));
      default: return rows;
    }
  });
  protected readonly counts = computed<Record<Scope, number>>(() => {
    const sold = this.rows().filter((v) => v.status === 'sold').length;
    return { stock: this.rows().length - sold, sold, all: this.rows().length };
  });

  protected readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const [yf, yt, pf, pt] = [this.yearFrom(), this.yearTo(), this.priceFrom(), this.priceTo()];
    return this.scoped().filter((v) => {
      if (q && ![v.brand, v.model, v.version, v.plate, v.chassis, v.renavam].some((x) => x?.toLowerCase().includes(q))) return false;
      if (this.status() && v.status !== this.status()) return false;
      if (this.type() && v.type !== this.type()) return false;
      if (this.brand() && v.brand !== this.brand()) return false;
      if (yf && (v.year_model ?? 0) < yf) return false;
      if (yt && (v.year_model ?? 9999) > yt) return false;
      if (pf && v.asking_price < pf) return false;
      if (pt && v.asking_price > pt) return false;
      if (this.staleOnly() && !this.isStale(v)) return false;
      return true;
    });
  });

  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  protected readonly pageRows = computed(() => this.filtered().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE));

  protected readonly columns = computed(() => (this.scope() === 'sold' ? this.soldColumns : this.stockColumns));

  private readonly soldColumns: Column<VehicleFinancials>[] = [
    { key: 'vehicle', label: 'Veículo', sortable: true, value: (v) => `${v.brand} ${v.model}` },
    { key: 'year', label: 'Ano', sortable: true, value: (v) => `${v.year_manufacture ?? ''}/${v.year_model ?? ''}` },
    { key: 'plate', label: 'Placa', sortable: true },
    { key: 'sold_date', label: 'Vendido em', sortable: true, value: (v) => v.sold_date },
    { key: 'days', label: 'Dias em estoque', sortable: true, value: (v) => v.days_in_stock },
    { key: 'total_cost', label: 'Custo total', align: 'right', sortable: true, value: (v) => v.total_cost, },
    { key: 'sale_price', label: 'Valor de venda', align: 'right', sortable: true, value: (v) => v.sale_price },
    { key: 'net', label: 'Lucro líquido', align: 'right', sortable: true, value: (v) => v.net_profit },
    { key: 'margin_pct', label: 'Margem', align: 'right', sortable: true, value: (v) => v.margin_pct },
  ];

  private readonly stockColumns: Column<VehicleFinancials>[] = [
    { key: 'vehicle', label: 'Veículo', sortable: true, value: (v) => `${v.brand} ${v.model}` },
    { key: 'year', label: 'Ano', sortable: true, value: (v) => `${v.year_manufacture ?? ''}/${v.year_model ?? ''}` },
    { key: 'plate', label: 'Placa', sortable: true },
    { key: 'status', label: 'Situação', sortable: true },
    { key: 'days', label: 'Estoque', sortable: true, value: (v) => v.days_in_stock },
    { key: 'purchase_price', label: 'Compra', align: 'right', sortable: true, value: (v) => formatCurrency(v.purchase_price) },
    { key: 'total_cost', label: 'Custo total', align: 'right', sortable: true, value: (v) => formatCurrency(v.total_cost) },
    { key: 'asking_price', label: 'Anunciado', align: 'right', sortable: true, value: (v) => formatCurrency(v.asking_price) },
    { key: 'margin', label: 'Margem proj.', align: 'right', sortable: true, value: (v) => v.projected_profit },
  ];

  protected readonly money = formatCurrency;
  protected readonly date = formatDate;
  protected readonly num = formatNumber;
  protected readonly pct = (v: number | null) => formatPercent(v);
  protected readonly typeLabel = (t: keyof typeof VEHICLE_TYPE_LABELS) => VEHICLE_TYPE_LABELS[t];

  constructor() {
    void this.load();
    effect(() => {
      const paths = this.view() === 'cards' ? this.pageRows().map((v) => v.cover_thumb_path) : [];
      if (!paths.some(Boolean)) return;
      void this.storage.signedUrls('vehicle-media', paths).then((m) => this.covers.update((old) => new Map([...old, ...m]))).catch(() => undefined);
    });
  }

  protected cover(v: VehicleFinancials): string | undefined {
    return v.cover_thumb_path ? this.covers().get(v.cover_thumb_path) : undefined;
  }

  protected isStale(v: VehicleFinancials): boolean {
    return v.status !== 'sold' && stockAgeLevel(v.days_in_stock, this.staleDays()) === 'critical';
  }

  protected ageClass(v: VehicleFinancials): string {
    if (v.status === 'sold') return '';
    return { ok: '', warning: 'text-warning', critical: 'font-medium text-danger' }[stockAgeLevel(v.days_in_stock, this.staleDays())];
  }

  protected setScope(scope: Scope): void {
    this.scope.set(scope);
    this.status.set('');
    this.staleOnly.set(false);
    this.page.set(0);
  }

  protected open(v: VehicleFinancials): void {
    void this.router.navigate(['/estoque', v.id]);
  }

  protected clear(): void {
    this.search.set(''); this.status.set(''); this.type.set(''); this.brand.set('');
    this.yearFrom.set(null); this.yearTo.set(null); this.priceFrom.set(null); this.priceTo.set(null); this.staleOnly.set(false);
    this.page.set(0);
  }

  protected async doExport(format: 'pdf' | 'xlsx' | 'csv'): Promise<void> {
    this.exportOpen.set(false);
    const cols: ExportColumn<VehicleFinancials>[] = [
      { header: 'Tipo', value: (v) => VEHICLE_TYPE_LABELS[v.type] },
      { header: 'Marca/Modelo', value: (v) => `${v.brand} ${v.model} ${v.version ?? ''}`.trim() },
      { header: 'Ano', value: (v) => `${v.year_manufacture ?? ''}/${v.year_model ?? ''}` },
      { header: 'Placa', value: (v) => v.plate },
      { header: 'Condição', value: (v) => CONDITION_LABELS[v.condition] },
      { header: 'Situação', value: (v) => VEHICLE_STATUS_LABELS[v.status] },
      { header: 'Entrada', value: (v) => formatDate(v.entry_date) },
      { header: 'Dias', value: (v) => v.days_in_stock, kind: 'number' },
      { header: 'Compra', value: (v) => v.purchase_price, kind: 'currency' },
      { header: 'Custo total', value: (v) => v.total_cost, kind: 'currency' },
      { header: 'Anunciado', value: (v) => v.asking_price, kind: 'currency' },
      { header: 'Margem proj.', value: (v) => v.projected_profit, kind: 'currency' },
    ];
    const rows = this.filtered();
    const sold = this.scope() === 'sold';
    if (sold) {
      cols.splice(6, cols.length - 6,
        { header: 'Vendido em', value: (v) => formatDate(v.sold_date) },
        { header: 'Dias em estoque', value: (v) => v.days_in_stock, kind: 'number' },
        { header: 'Compra', value: (v) => v.purchase_price, kind: 'currency' },
        { header: 'Custo total', value: (v) => v.total_cost, kind: 'currency' },
        { header: 'Valor de venda', value: (v) => v.sale_price, kind: 'currency' },
        { header: 'Lucro líquido', value: (v) => v.net_profit, kind: 'currency' },
        { header: 'Margem %', value: (v) => v.margin_pct, kind: 'number' },
      );
    }
    const name = `${sold ? 'vendidos' : 'estoque'}-${new Date().toISOString().slice(0, 10)}`;
    if (format === 'csv') this.exporter.exportCsv(name, cols, rows);
    else if (format === 'xlsx') await this.toast.attempt(this.exporter.exportXlsx(name, cols, rows, 'Estoque'));
    else {
      await this.toast.attempt(this.exporter.exportPdf({
        filename: name, title: sold ? 'Veículos vendidos' : 'Relatório de estoque', subtitle: `${rows.length} veículos`, columns: cols, rows, orientation: 'landscape',
        summary: sold
          ? [
            ['Faturamento', formatCurrency(rows.reduce((s, v) => s + (v.sale_price ?? 0), 0))],
            ['Lucro líquido', formatCurrency(rows.reduce((s, v) => s + (v.net_profit ?? 0), 0))],
          ]
          : [
            ['Valor anunciado', formatCurrency(rows.reduce((s, v) => s + v.asking_price, 0))],
            ['Patrimônio (custo total)', formatCurrency(rows.filter((v) => v.status !== 'sold').reduce((s, v) => s + v.total_cost, 0))],
          ],
      }));
    }
  }

  private async load(): Promise<void> {
    const data = await this.toast.attempt(this.service.list());
    if (data) this.rows.set(data);
    this.loading.set(false);
  }
}
