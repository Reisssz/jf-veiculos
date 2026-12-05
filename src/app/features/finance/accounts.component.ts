import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { COST_CATEGORY_OPTIONS, PAYMENT_LABELS, PAYMENT_OPTIONS, RECURRENCE_OPTIONS } from '../../core/models/labels';
import { AccountKind, Category, CostCenter, FinancialAccount, PaymentMethod, RecurrenceType, VehicleCostCategory } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { ExportColumn, ExportService } from '../../core/services/export.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate, todayIso } from '../../core/utils/format';
import { StatusBadgeComponent } from '../../shared/ui/badge.component';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { KpiCardComponent } from '../../shared/ui/kpi-card.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { FinanceService } from './finance.service';

type Effective = 'pending' | 'paid' | 'canceled' | 'overdue';

@Component({
  selector: 'app-accounts',
  imports: [
    FormsModule, ReactiveFormsModule, DataTableComponent, CellDirective, StatusBadgeComponent, IconComponent, KpiCardComponent,
    ModalComponent, FieldComponent, CurrencyInputComponent, DateInputComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="flex rounded-lg border border-border p-0.5" role="tablist">
        <button type="button" role="tab" class="tab" [class.tab-active]="kind() === 'payable'" [attr.aria-selected]="kind() === 'payable'" (click)="setKind('payable')">A pagar</button>
        <button type="button" role="tab" class="tab" [class.tab-active]="kind() === 'receivable'" [attr.aria-selected]="kind() === 'receivable'" (click)="setKind('receivable')">A receber</button>
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn-outline" (click)="doExport('xlsx')"><ui-icon name="download" [size]="16" />Excel</button>
        <button type="button" class="btn-outline" (click)="doExport('pdf')"><ui-icon name="download" [size]="16" />PDF</button>
        <button type="button" class="btn-primary" (click)="openNew()"><ui-icon name="plus" [size]="16" />{{ kind() === 'payable' ? 'Nova conta a pagar' : 'Nova conta a receber' }}</button>
      </div>
    </div>

    <div class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <ui-kpi-card label="Pendente" icon="clock" [value]="money(totals().pending)" [hint]="counts().pending + ' conta(s)'" />
      <ui-kpi-card label="Vencido" icon="alert" [value]="money(totals().overdue)" valueClass="text-danger" [hint]="counts().overdue + ' conta(s)'" />
      <ui-kpi-card label="Vence em 7 dias" icon="calendar" [value]="money(totals().soon)" />
      <ui-kpi-card label="Pago (listado)" icon="check" [value]="money(totals().paid)" valueClass="text-success" />
    </div>

    <div class="card mb-4 flex flex-wrap items-end gap-3 p-3">
      <label class="min-w-48 flex-1"><span class="label">Buscar</span><input class="input" type="search" placeholder="Descrição ou fornecedor" [ngModel]="search()" (ngModelChange)="search.set($event)" /></label>
      <label><span class="label">Situação</span>
        <select class="input" [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)">
          <option value="">Todas</option><option value="pending">Pendentes</option><option value="overdue">Vencidas</option><option value="paid">Pagas</option><option value="canceled">Canceladas</option>
        </select>
      </label>
      <label><span class="label">Vencimento de</span><input class="input" type="date" [ngModel]="from()" (ngModelChange)="from.set($event)" /></label>
      <label><span class="label">até</span><input class="input" type="date" [ngModel]="to()" (ngModelChange)="to.set($event)" /></label>
    </div>

    <ui-data-table [columns]="columns" [rows]="filtered()" [loading]="loading()" [pageSize]="15" emptyText="Nenhuma conta encontrada.">
      <ng-template uiCell="description" let-a>
        <div class="font-medium">{{ a.description }}</div>
        <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
          @if (a.category) { <span class="size-2 rounded-full" [style.background]="a.category.color"></span>{{ a.category.name }} }
          @if (a.recurrence !== 'none') { · recorrente }
        </div>
      </ng-template>
      <ng-template uiCell="status" let-a><ui-status-badge kind="account" [value]="effective(a)" /></ng-template>
      <ng-template uiCell="actions" let-a>
        <div class="flex justify-end gap-1">
          @if (a.status === 'pending') {
            <button type="button" class="btn-outline h-8 px-2.5 text-xs" (click)="openPay(a)">{{ kind() === 'payable' ? 'Pagar' : 'Receber' }}</button>
            <button type="button" class="btn-icon size-8" aria-label="Editar" (click)="openEdit(a)"><ui-icon name="edit" [size]="16" /></button>
            <button type="button" class="btn-icon size-8" aria-label="Cancelar conta" (click)="cancel(a)"><ui-icon name="x" [size]="16" /></button>
          } @else if (a.status === 'paid') {
            <button type="button" class="btn-ghost h-8 px-2.5 text-xs" (click)="reopen(a)">Reabrir</button>
          }
          @if (a.status !== 'paid') { <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir" (click)="remove(a)"><ui-icon name="trash" [size]="16" /></button> }
        </div>
      </ng-template>
    </ui-data-table>

    <ui-modal [(open)]="formOpen" [title]="editingId() ? 'Editar conta' : kind() === 'payable' ? 'Nova conta a pagar' : 'Nova conta a receber'" size="lg">
      <form [formGroup]="form" class="grid gap-3 sm:grid-cols-2" novalidate>
        <div class="sm:col-span-2"><ui-field label="Descrição" [control]="form.controls.description"><input class="input" formControlName="description" /></ui-field></div>
        <ui-field label="Valor" [control]="form.controls.amount"><ui-currency-input formControlName="amount" /></ui-field>
        <ui-field label="Vencimento" [control]="form.controls.due_date"><ui-date-input formControlName="due_date" /></ui-field>
        <ui-field label="Categoria" [control]="form.controls.category_id"><select class="input" formControlName="category_id"><option value="">—</option>@for (c of categoryOptions(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }</select></ui-field>
        <ui-field label="Centro de custo" [control]="form.controls.cost_center_id"><select class="input" formControlName="cost_center_id"><option value="">—</option>@for (c of costCenters(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }</select></ui-field>
        <ui-field label="Forma de pagamento" [control]="form.controls.payment_method"><select class="input" formControlName="payment_method"><option value="">—</option>@for (o of paymentOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
        @if (kind() === 'payable') {
          <ui-field label="Fornecedor" [control]="form.controls.supplier"><input class="input" formControlName="supplier" /></ui-field>
        } @else {
          <ui-field label="Cliente" [control]="form.controls.customer_id"><select class="input" formControlName="customer_id"><option value="">—</option>@for (c of customers(); track c.id) { <option [value]="c.id">{{ c.label }}</option> }</select></ui-field>
        }
        <ui-field label="Veículo relacionado" [control]="form.controls.vehicle_id"><select class="input" formControlName="vehicle_id"><option value="">—</option>@for (v of vehicles(); track v.id) { <option [value]="v.id">{{ v.label }}</option> }</select></ui-field>
        @if (kind() === 'payable' && form.controls.vehicle_id.value) {
          <ui-field label="Lançar como custo do veículo" hint="Ao pagar, o valor entra no custo do veículo." [control]="form.controls.vehicle_cost_category">
            <select class="input" formControlName="vehicle_cost_category"><option value="">Não lançar</option>@for (o of costCategories; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select>
          </ui-field>
        }
        <ui-field label="Recorrência" [control]="form.controls.recurrence"><select class="input" formControlName="recurrence">@for (o of recurrenceOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
        @if (!editingId()) {
          <ui-field label="Parcelas" hint="Gera parcelas mensais com o valor dividido." [control]="form.controls.installments"><input class="input" type="number" min="1" max="60" formControlName="installments" /></ui-field>
        }
        <div class="sm:col-span-2"><ui-field label="Observações" [control]="form.controls.notes"><textarea class="input" rows="2" formControlName="notes"></textarea></ui-field></div>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="formOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="save()">Salvar</button>
      </ng-container>
    </ui-modal>

    <ui-modal [(open)]="payOpen" [title]="kind() === 'payable' ? 'Registrar pagamento' : 'Registrar recebimento'" size="sm">
      <form [formGroup]="payForm" class="space-y-3" novalidate>
        <ui-field label="Valor" [control]="payForm.controls.amount"><ui-currency-input formControlName="amount" /></ui-field>
        <ui-field label="Data" [control]="payForm.controls.date"><ui-date-input formControlName="date" /></ui-field>
        <ui-field label="Forma de pagamento" [control]="payForm.controls.method"><select class="input" formControlName="method">@for (o of paymentOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="payOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="confirmPay()">Confirmar</button>
      </ng-container>
    </ui-modal>
  `,
})
export class AccountsComponent {
  private readonly service = inject(FinanceService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly exporter = inject(ExportService);
  private readonly fb = inject(FormBuilder);

  protected readonly paymentOptions = PAYMENT_OPTIONS;
  protected readonly recurrenceOptions = RECURRENCE_OPTIONS;
  protected readonly costCategories = COST_CATEGORY_OPTIONS.filter((o) => o.value !== 'commission' && o.value !== 'tax');

  protected readonly kind = signal<AccountKind>('payable');
  protected readonly rows = signal<FinancialAccount[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly categories = signal<Category[]>([]);
  protected readonly costCenters = signal<CostCenter[]>([]);
  protected readonly vehicles = signal<{ id: string; label: string }[]>([]);
  protected readonly customers = signal<{ id: string; label: string }[]>([]);

  protected readonly search = signal('');
  protected readonly statusFilter = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');

  protected readonly formOpen = signal(false);
  protected readonly payOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  private payingId: string | null = null;

  protected readonly categoryOptions = computed(() => this.categories().filter((c) => c.kind === (this.kind() === 'payable' ? 'expense' : 'income')));

  protected readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.rows().filter((a) => {
      if (q && !`${a.description} ${a.supplier ?? ''}`.toLowerCase().includes(q)) return false;
      if (this.statusFilter() && this.effective(a) !== this.statusFilter()) return false;
      if (this.from() && a.due_date < this.from()) return false;
      if (this.to() && a.due_date > this.to()) return false;
      return true;
    });
  });

  protected readonly totals = computed(() => {
    const t = { pending: 0, overdue: 0, soon: 0, paid: 0 };
    const soonLimit = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    for (const a of this.filtered()) {
      const e = this.effective(a);
      if (e === 'paid') t.paid += a.paid_amount ?? a.amount;
      else if (e === 'overdue') t.overdue += a.amount;
      else if (e === 'pending') {
        t.pending += a.amount;
        if (a.due_date <= soonLimit) t.soon += a.amount;
      }
    }
    return t;
  });
  protected readonly counts = computed(() => {
    const c = { pending: 0, overdue: 0 };
    for (const a of this.filtered()) {
      const e = this.effective(a);
      if (e === 'pending') c.pending++;
      if (e === 'overdue') c.overdue++;
    }
    return c;
  });

  protected readonly columns: Column<FinancialAccount>[] = [
    { key: 'due_date', label: 'Vencimento', sortable: true, value: (a) => a.due_date.split('-').reverse().join('/') },
    { key: 'description', label: 'Descrição' },
    { key: 'party', label: 'Contato', value: (a) => a.supplier },
    { key: 'cost_center', label: 'Centro de custo', value: (a) => a.cost_center?.name },
    { key: 'amount', label: 'Valor', align: 'right', sortable: true, value: (a) => formatCurrency(a.amount) },
    { key: 'status', label: 'Situação' },
    { key: 'actions', label: '', align: 'right' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    description: ['', [Validators.required, Validators.maxLength(160)]],
    amount: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0.01)]),
    due_date: this.fb.control<string | null>(todayIso(), Validators.required),
    category_id: [''],
    cost_center_id: [''],
    payment_method: this.fb.nonNullable.control<PaymentMethod | ''>(''),
    supplier: [''],
    customer_id: [''],
    vehicle_id: [''],
    vehicle_cost_category: this.fb.nonNullable.control<VehicleCostCategory | ''>(''),
    recurrence: this.fb.nonNullable.control<RecurrenceType>('none'),
    installments: this.fb.nonNullable.control(1, [Validators.min(1), Validators.max(60)]),
    notes: [''],
  });

  protected readonly payForm = this.fb.nonNullable.group({
    amount: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0.01)]),
    date: this.fb.control<string | null>(todayIso(), Validators.required),
    method: this.fb.nonNullable.control<PaymentMethod>('pix'),
  });

  protected readonly money = formatCurrency;

  constructor() {
    void this.loadAll();
  }

  protected effective(a: FinancialAccount): Effective {
    return a.status === 'pending' && a.due_date < todayIso() ? 'overdue' : a.status;
  }

  protected setKind(k: AccountKind): void {
    this.kind.set(k);
    this.statusFilter.set('');
    void this.load();
  }

  protected openNew(): void {
    this.editingId.set(null);
    this.form.reset({ description: '', amount: 0, due_date: todayIso(), category_id: '', cost_center_id: '', payment_method: '', supplier: '', customer_id: '', vehicle_id: '', vehicle_cost_category: '', recurrence: 'none', installments: 1, notes: '' });
    this.formOpen.set(true);
  }

  protected openEdit(a: FinancialAccount): void {
    this.editingId.set(a.id);
    this.form.reset({
      description: a.description, amount: a.amount, due_date: a.due_date, category_id: a.category_id ?? '', cost_center_id: a.cost_center_id ?? '',
      payment_method: a.payment_method ?? '', supplier: a.supplier ?? '', customer_id: a.customer_id ?? '', vehicle_id: a.vehicle_id ?? '',
      vehicle_cost_category: a.vehicle_cost_category ?? '', recurrence: a.recurrence, installments: 1, notes: a.notes ?? '',
    });
    this.formOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const payload = {
      kind: this.kind(), description: v.description.trim(), amount: v.amount, due_date: v.due_date ?? todayIso(),
      payment_method: v.payment_method || null, category_id: v.category_id || null, cost_center_id: v.cost_center_id || null,
      vehicle_id: v.vehicle_id || null, customer_id: this.kind() === 'receivable' ? v.customer_id || null : null,
      vehicle_cost_category: this.kind() === 'payable' && v.vehicle_id ? v.vehicle_cost_category || null : null,
      supplier: this.kind() === 'payable' ? v.supplier.trim() || null : null,
      recurrence: v.recurrence, installment_no: null, installments_total: null, notes: v.notes.trim() || null,
    };
    this.busy.set(true);
    const id = this.editingId();
    const ok = await this.toast.attempt(
      (id ? this.service.updateAccount(id, payload) : this.service.createAccount(payload, v.installments)).then(() => true),
      'Conta salva.',
    );
    this.busy.set(false);
    if (ok) {
      this.formOpen.set(false);
      await this.load();
    }
  }

  protected openPay(a: FinancialAccount): void {
    this.payingId = a.id;
    this.payForm.reset({ amount: a.amount, date: todayIso(), method: a.payment_method ?? 'pix' });
    this.payOpen.set(true);
  }

  protected async confirmPay(): Promise<void> {
    if (this.payForm.invalid || !this.payingId) return this.payForm.markAllAsTouched();
    const v = this.payForm.getRawValue();
    this.busy.set(true);
    const ok = await this.toast.attempt(this.service.payAccount(this.payingId, v.amount, v.date ?? todayIso(), v.method).then(() => true), 'Baixa registrada.');
    this.busy.set(false);
    if (ok) {
      this.payOpen.set(false);
      await this.load();
    }
  }

  protected async reopen(a: FinancialAccount): Promise<void> {
    if (await this.toast.attempt(this.service.reopenAccount(a.id).then(() => true), 'Conta reaberta.')) await this.load();
  }

  protected async cancel(a: FinancialAccount): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Cancelar conta?', message: a.description, confirmLabel: 'Cancelar conta', danger: true }))) return;
    if (await this.toast.attempt(this.service.cancelAccount(a.id).then(() => true), 'Conta cancelada.')) await this.load();
  }

  protected async remove(a: FinancialAccount): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir conta?', message: a.description, confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeAccount(a.id).then(() => true), 'Conta excluída.')) await this.load();
  }

  protected async doExport(format: 'xlsx' | 'pdf'): Promise<void> {
    const cols: ExportColumn<FinancialAccount>[] = [
      { header: 'Vencimento', value: (a) => formatDate(a.due_date) },
      { header: 'Descrição', value: (a) => a.description },
      { header: 'Contato', value: (a) => a.supplier },
      { header: 'Categoria', value: (a) => a.category?.name },
      { header: 'Centro de custo', value: (a) => a.cost_center?.name },
      { header: 'Pagamento', value: (a) => (a.payment_method ? PAYMENT_LABELS[a.payment_method] : '') },
      { header: 'Situação', value: (a) => ({ pending: 'Pendente', paid: 'Pago', canceled: 'Cancelado', overdue: 'Vencido' })[this.effective(a)] },
      { header: 'Valor', value: (a) => a.amount, kind: 'currency' },
    ];
    const title = this.kind() === 'payable' ? 'Contas a pagar' : 'Contas a receber';
    const name = `${this.kind() === 'payable' ? 'contas-a-pagar' : 'contas-a-receber'}-${todayIso()}`;
    const t = this.totals();
    if (format === 'xlsx') await this.toast.attempt(this.exporter.exportXlsx(name, cols, this.filtered(), title));
    else await this.toast.attempt(this.exporter.exportPdf({
      filename: name, title, subtitle: `${this.filtered().length} contas`, columns: cols, rows: this.filtered(), orientation: 'landscape',
      summary: [['Pendente', formatCurrency(t.pending)], ['Vencido', formatCurrency(t.overdue)], ['Pago', formatCurrency(t.paid)]],
    }));
  }

  private async loadAll(): Promise<void> {
    const [cats, centers, vehicles, customers] = await Promise.all([
      this.service.categories().catch(() => []), this.service.costCenters().catch(() => []),
      this.service.vehicleOptions().catch(() => []), this.service.customerOptions().catch(() => []),
    ]);
    this.categories.set(cats);
    this.costCenters.set(centers);
    this.vehicles.set(vehicles);
    this.customers.set(customers);
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const rows = await this.toast.attempt(this.service.accounts(this.kind()));
    if (rows) this.rows.set(rows);
    this.loading.set(false);
  }
}
