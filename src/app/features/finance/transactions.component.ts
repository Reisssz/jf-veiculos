import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { COST_CATEGORY_OPTIONS, PAYMENT_LABELS, PAYMENT_OPTIONS } from '../../core/models/labels';
import { Category, CostCenter, FinancialTransaction, PaymentMethod, TxKind, VehicleCostCategory } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { ExportColumn, ExportService } from '../../core/services/export.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate, monthRange, todayIso } from '../../core/utils/format';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { KpiCardComponent } from '../../shared/ui/kpi-card.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { FinanceService } from './finance.service';

@Component({
  selector: 'app-transactions',
  imports: [
    FormsModule, ReactiveFormsModule, DataTableComponent, CellDirective, BadgeComponent, IconComponent, KpiCardComponent,
    ModalComponent, FieldComponent, CurrencyInputComponent, DateInputComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="flex flex-wrap items-end gap-3">
        <label><span class="label">De</span><input class="input" type="date" [ngModel]="from()" (ngModelChange)="setFrom($event)" /></label>
        <label><span class="label">Até</span><input class="input" type="date" [ngModel]="to()" (ngModelChange)="setTo($event)" /></label>
        <label><span class="label">Tipo</span>
          <select class="input" [ngModel]="kindFilter()" (ngModelChange)="kindFilter.set($event)"><option value="">Todos</option><option value="income">Entradas</option><option value="expense">Saídas</option></select>
        </label>
        <label><span class="label">Tag</span><input class="input w-36" placeholder="ex.: IPVA" [ngModel]="tagFilter()" (ngModelChange)="tagFilter.set($event)" /></label>
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn-outline" (click)="doExport('csv')"><ui-icon name="download" [size]="16" />CSV</button>
        <button type="button" class="btn-outline" (click)="doExport('xlsx')"><ui-icon name="download" [size]="16" />Excel</button>
        <button type="button" class="btn-primary" (click)="openNew()"><ui-icon name="plus" [size]="16" />Novo lançamento</button>
      </div>
    </div>

    <div class="mb-4 grid grid-cols-3 gap-3">
      <ui-kpi-card label="Entradas" icon="trend" [value]="money(totals().income)" valueClass="text-success" />
      <ui-kpi-card label="Saídas" icon="alert" [value]="money(totals().expense)" valueClass="text-danger" />
      <ui-kpi-card label="Saldo do período" icon="dollar" [value]="money(totals().income - totals().expense)" [valueClass]="totals().income - totals().expense < 0 ? 'text-danger' : ''" />
    </div>

    <ui-data-table [columns]="columns" [rows]="filtered()" [loading]="loading()" [pageSize]="15" emptyText="Nenhum lançamento no período.">
      <ng-template uiCell="description" let-t>
        <div class="font-medium">{{ t.description }}</div>
        <div class="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          @if (t.category) { <span class="size-2 rounded-full" [style.background]="t.category.color"></span>{{ t.category.name }} }
          @for (tag of t.tags; track tag) { <ui-badge>#{{ tag }}</ui-badge> }
        </div>
      </ng-template>
      <ng-template uiCell="amount" let-t>
        <span class="font-medium tabular-nums" [class]="t.kind === 'income' ? 'text-success' : 'text-danger'">{{ t.kind === 'income' ? '+' : '−' }} {{ money(t.amount) }}</span>
      </ng-template>
      <ng-template uiCell="reconciled" let-t>@if (t.reconciled) { <ui-badge tone="success">Conciliado</ui-badge> }</ng-template>
      <ng-template uiCell="actions" let-t>
        @if (!t.account_id) { <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir lançamento" (click)="remove(t)"><ui-icon name="trash" [size]="16" /></button> }
      </ng-template>
    </ui-data-table>

    <ui-modal [(open)]="formOpen" title="Novo lançamento" size="lg">
      <form [formGroup]="form" class="grid gap-3 sm:grid-cols-2" novalidate>
        <ui-field label="Tipo" [control]="form.controls.kind"><select class="input" formControlName="kind"><option value="income">Entrada</option><option value="expense">Saída</option></select></ui-field>
        <ui-field label="Valor" [control]="form.controls.amount"><ui-currency-input formControlName="amount" /></ui-field>
        <div class="sm:col-span-2"><ui-field label="Descrição" [control]="form.controls.description"><input class="input" formControlName="description" /></ui-field></div>
        <ui-field label="Data" [control]="form.controls.occurred_on"><ui-date-input formControlName="occurred_on" /></ui-field>
        <ui-field label="Forma de pagamento" [control]="form.controls.payment_method"><select class="input" formControlName="payment_method"><option value="">—</option>@for (o of paymentOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
        <ui-field label="Categoria" [control]="form.controls.category_id"><select class="input" formControlName="category_id"><option value="">—</option>@for (c of categoryOptions(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }</select></ui-field>
        <ui-field label="Centro de custo" [control]="form.controls.cost_center_id"><select class="input" formControlName="cost_center_id"><option value="">—</option>@for (c of costCenters(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }</select></ui-field>
        <ui-field label="Tags" hint="Separe por vírgula" [control]="form.controls.tags"><input class="input" formControlName="tags" placeholder="ipva, documentação" /></ui-field>
        <ui-field label="Veículo relacionado" [control]="form.controls.vehicle_id"><select class="input" formControlName="vehicle_id"><option value="">—</option>@for (v of vehicles(); track v.id) { <option [value]="v.id">{{ v.label }}</option> }</select></ui-field>
        @if (form.controls.kind.value === 'expense' && form.controls.vehicle_id.value) {
          <ui-field label="Lançar como custo do veículo" [control]="form.controls.vehicle_cost_category">
            <select class="input" formControlName="vehicle_cost_category"><option value="">Não lançar</option>@for (o of costCategories; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select>
          </ui-field>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="formOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="save()">Salvar</button>
      </ng-container>
    </ui-modal>
  `,
})
export class TransactionsComponent {
  private readonly service = inject(FinanceService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly exporter = inject(ExportService);
  private readonly fb = inject(FormBuilder);

  protected readonly paymentOptions = PAYMENT_OPTIONS;
  protected readonly costCategories = COST_CATEGORY_OPTIONS.filter((o) => o.value !== 'commission' && o.value !== 'tax');
  protected readonly rows = signal<FinancialTransaction[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly categories = signal<Category[]>([]);
  protected readonly costCenters = signal<CostCenter[]>([]);
  protected readonly vehicles = signal<{ id: string; label: string }[]>([]);

  protected readonly from = signal(monthRange().from);
  protected readonly to = signal(monthRange().to);
  protected readonly kindFilter = signal('');
  protected readonly tagFilter = signal('');

  protected readonly filtered = computed(() => {
    const tag = this.tagFilter().trim().toLowerCase().replace(/^#/, '');
    return this.rows().filter((t) => (!this.kindFilter() || t.kind === this.kindFilter()) && (!tag || t.tags.some((x) => x.toLowerCase().includes(tag))));
  });
  protected readonly totals = computed(() => ({
    income: this.filtered().filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0),
    expense: this.filtered().filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amount, 0),
  }));
  protected readonly categoryOptions = computed(() => this.categories().filter((c) => c.kind === this.formKind()));

  protected readonly columns: Column<FinancialTransaction>[] = [
    { key: 'occurred_on', label: 'Data', sortable: true, value: (t) => t.occurred_on.split('-').reverse().join('/') },
    { key: 'description', label: 'Descrição' },
    { key: 'cost_center', label: 'Centro de custo', value: (t) => t.cost_center?.name },
    { key: 'payment_method', label: 'Pagamento', value: (t) => (t.payment_method ? PAYMENT_LABELS[t.payment_method] : '') },
    { key: 'amount', label: 'Valor', align: 'right', sortable: true, value: (t) => (t.kind === 'income' ? t.amount : -t.amount) },
    { key: 'reconciled', label: '' },
    { key: 'actions', label: '', align: 'right' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    kind: this.fb.nonNullable.control<TxKind>('expense'),
    amount: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0.01)]),
    description: ['', [Validators.required, Validators.maxLength(160)]],
    occurred_on: this.fb.control<string | null>(todayIso(), Validators.required),
    payment_method: this.fb.nonNullable.control<PaymentMethod | ''>(''),
    category_id: [''],
    cost_center_id: [''],
    tags: [''],
    vehicle_id: [''],
    vehicle_cost_category: this.fb.nonNullable.control<VehicleCostCategory | ''>(''),
  });
  private readonly formKind = signal<TxKind>('expense');

  protected readonly money = formatCurrency;

  constructor() {
    this.form.controls.kind.valueChanges.subscribe((k) => {
      this.formKind.set(k);
      this.form.controls.category_id.setValue('');
    });
    void this.init();
  }

  protected setFrom(v: string): void {
    this.from.set(v);
    void this.load();
  }

  protected setTo(v: string): void {
    this.to.set(v);
    void this.load();
  }

  protected openNew(): void {
    this.form.reset({ kind: 'expense', amount: 0, description: '', occurred_on: todayIso(), payment_method: '', category_id: '', cost_center_id: '', tags: '', vehicle_id: '', vehicle_cost_category: '' });
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.busy.set(true);
    const ok = await this.toast.attempt(this.service.createTransaction({
      kind: v.kind, amount: v.amount, description: v.description.trim(), occurred_on: v.occurred_on ?? todayIso(),
      payment_method: v.payment_method || null, category_id: v.category_id || null, cost_center_id: v.cost_center_id || null,
      vehicle_id: v.vehicle_id || null, vehicle_cost_category: v.kind === 'expense' && v.vehicle_id ? v.vehicle_cost_category || null : null,
      tags: v.tags.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean),
    }).then(() => true), 'Lançamento salvo.');
    this.busy.set(false);
    if (ok) {
      this.formOpen.set(false);
      await this.load();
    }
  }

  protected async remove(t: FinancialTransaction): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir lançamento?', message: t.description, confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeTransaction(t.id).then(() => true), 'Lançamento excluído.')) await this.load();
  }

  protected async doExport(format: 'csv' | 'xlsx'): Promise<void> {
    const cols: ExportColumn<FinancialTransaction>[] = [
      { header: 'Data', value: (t) => formatDate(t.occurred_on) },
      { header: 'Tipo', value: (t) => (t.kind === 'income' ? 'Entrada' : 'Saída') },
      { header: 'Descrição', value: (t) => t.description },
      { header: 'Categoria', value: (t) => t.category?.name },
      { header: 'Centro de custo', value: (t) => t.cost_center?.name },
      { header: 'Tags', value: (t) => t.tags.join(', ') },
      { header: 'Valor', value: (t) => (t.kind === 'income' ? t.amount : -t.amount), kind: 'currency' },
    ];
    const name = `lancamentos-${this.from()}-a-${this.to()}`;
    if (format === 'csv') this.exporter.exportCsv(name, cols, this.filtered());
    else await this.toast.attempt(this.exporter.exportXlsx(name, cols, this.filtered(), 'Lançamentos'));
  }

  private async init(): Promise<void> {
    const [cats, centers, vehicles] = await Promise.all([
      this.service.categories().catch(() => []), this.service.costCenters().catch(() => []), this.service.vehicleOptions().catch(() => []),
    ]);
    this.categories.set(cats);
    this.costCenters.set(centers);
    this.vehicles.set(vehicles);
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const rows = await this.toast.attempt(this.service.transactions(this.from(), this.to()));
    if (rows) this.rows.set(rows);
    this.loading.set(false);
  }
}
