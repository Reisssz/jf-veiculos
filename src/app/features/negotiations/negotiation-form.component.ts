import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NEGOTIATION_STATUS_OPTIONS, PAYMENT_OPTIONS } from '../../core/models/labels';
import { NegotiationStatus, PaymentMethod } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { splitInstallments } from '../../core/utils/calc';
import { formatCurrency, maskPhone } from '../../core/utils/format';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { NegotiationService } from './negotiation.service';

const OPEN_STATUSES: NegotiationStatus[] = ['lead', 'visit', 'proposal', 'negotiating'];

@Component({
  selector: 'app-negotiation-form',
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, FieldComponent, CurrencyInputComponent, DateInputComponent, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header [title]="id() ? 'Editar negociação' : 'Nova negociação'" subtitle="Cliente, veículo e condições de pagamento. Trocas são adicionadas no detalhe." />

    @if (locked()) {
      <p class="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning" role="alert">Esta negociação está encerrada e não pode ser editada.</p>
    }

    <form [formGroup]="form" (ngSubmit)="submit()" class="grid gap-4 lg:grid-cols-3" novalidate>
      <section class="card space-y-3 p-4 lg:col-span-2">
        <h2 class="text-sm font-semibold">Partes</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <ui-field label="Cliente" [control]="form.controls.customer_id">
              <select class="input" formControlName="customer_id"><option value="">Selecione...</option>@for (c of customers(); track c.id) { <option [value]="c.id">{{ c.label }}</option> }</select>
            </ui-field>
            @if (!id()) { <button type="button" class="mt-1 text-xs text-primary hover:underline" (click)="customerOpen.set(true)">+ Cadastro rápido de cliente</button> }
          </div>
          <ui-field label="Veículo" [control]="form.controls.vehicle_id">
            <select class="input" formControlName="vehicle_id"><option value="">Selecione...</option>@for (v of vehicles(); track v.id) { <option [value]="v.id">{{ v.label }}</option> }</select>
          </ui-field>
          @if (canPickSeller()) {
            <ui-field label="Vendedor" [control]="form.controls.seller_id"><select class="input" formControlName="seller_id">@for (s of sellers(); track s.id) { <option [value]="s.id">{{ s.full_name }}</option> }</select></ui-field>
          }
          <ui-field label="Etapa" [control]="form.controls.status"><select class="input" formControlName="status">@for (o of statusOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
        </div>
        <div><ui-field label="Observações" [control]="form.controls.notes"><textarea class="input" rows="3" formControlName="notes"></textarea></ui-field></div>
      </section>

      <aside class="space-y-4">
        <section class="card space-y-3 p-4">
          <h2 class="text-sm font-semibold">Condições</h2>
          <ui-field label="Valor de venda" [control]="form.controls.sale_price"><ui-currency-input formControlName="sale_price" /></ui-field>
          <ui-field label="Forma de pagamento" [control]="form.controls.payment_method"><select class="input" formControlName="payment_method">@for (o of paymentOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
          <ui-field label="Entrada" [control]="form.controls.down_payment"><ui-currency-input formControlName="down_payment" /></ui-field>
          <ui-field label="Parcelas do saldo" [control]="form.controls.installments"><input class="input" type="number" min="1" max="120" formControlName="installments" /></ui-field>
          <ui-field label="Vencimento da 1ª parcela" [control]="form.controls.first_due_date"><ui-date-input formControlName="first_due_date" /></ui-field>
          <ui-field label="Comissão (%)" hint="Em branco = padrão do vendedor/empresa" [control]="form.controls.commission_pct"><input class="input" type="number" step="0.1" min="0" max="100" formControlName="commission_pct" /></ui-field>
          <dl class="rounded-lg bg-muted p-3 text-sm">
            <div class="flex justify-between"><dt class="text-muted-foreground">Saldo a parcelar</dt><dd class="tabular-nums">{{ money(balance()) }}</dd></div>
            <div class="flex justify-between"><dt class="text-muted-foreground">Parcela</dt><dd class="tabular-nums">{{ money(installmentValue()) }}</dd></div>
          </dl>
        </section>
        <div class="flex gap-2">
          <a [routerLink]="id() ? ['/negociacoes', id()] : ['/negociacoes']" class="btn-outline flex-1">Cancelar</a>
          <button type="submit" class="btn-primary flex-1" [disabled]="busy() || locked()">{{ busy() ? 'Salvando...' : 'Salvar' }}</button>
        </div>
      </aside>
    </form>

    <ui-modal [(open)]="customerOpen" title="Cadastro rápido de cliente" size="sm">
      <form [formGroup]="quick" class="space-y-3" novalidate>
        <ui-field label="Nome" [control]="quick.controls.name"><input class="input" formControlName="name" /></ui-field>
        <ui-field label="Telefone" [control]="quick.controls.phone"><input class="input" formControlName="phone" inputmode="tel" (input)="maskQuickPhone()" /></ui-field>
        <ui-field label="E-mail" [control]="quick.controls.email"><input class="input" type="email" formControlName="email" /></ui-field>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="customerOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" (click)="saveQuick()">Cadastrar</button>
      </ng-container>
    </ui-modal>
  `,
})
export class NegotiationFormComponent {
  readonly id = input<string>();
  readonly vehicleId = input<string>();

  private readonly fb = inject(FormBuilder);
  private readonly service = inject(NegotiationService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly statusOptions = NEGOTIATION_STATUS_OPTIONS.filter((o) => OPEN_STATUSES.includes(o.value as NegotiationStatus));
  protected readonly paymentOptions = PAYMENT_OPTIONS;
  protected readonly customers = signal<{ id: string; label: string }[]>([]);
  protected readonly vehicles = signal<{ id: string; label: string; asking_price: number }[]>([]);
  protected readonly sellers = signal<{ id: string; full_name: string }[]>([]);
  protected readonly busy = signal(false);
  protected readonly locked = signal(false);
  protected readonly customerOpen = signal(false);
  protected readonly canPickSeller = computed(() => this.auth.hasRole('admin', 'manager'));

  protected readonly form = this.fb.nonNullable.group({
    customer_id: ['', Validators.required],
    vehicle_id: ['', Validators.required],
    seller_id: [this.auth.profile()?.id ?? '', Validators.required],
    status: this.fb.nonNullable.control<NegotiationStatus>('lead'),
    sale_price: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0.01)]),
    payment_method: this.fb.nonNullable.control<PaymentMethod>('pix'),
    down_payment: this.fb.nonNullable.control(0, Validators.min(0)),
    installments: this.fb.nonNullable.control(1, [Validators.min(1), Validators.max(120)]),
    first_due_date: this.fb.control<string | null>(null),
    commission_pct: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(100)]),
    notes: [''],
  });

  protected readonly quick = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    phone: [''],
    email: ['', Validators.email],
  });

  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly balance = computed(() => Math.max(0, (this.values().sale_price ?? 0) - (this.values().down_payment ?? 0)));
  protected readonly installmentValue = computed(() => splitInstallments(this.balance(), this.values().installments ?? 1)[0]);
  protected readonly money = formatCurrency;

  constructor() {
    void this.init();
    this.form.controls.vehicle_id.valueChanges.subscribe((vid) => {
      const v = this.vehicles().find((x) => x.id === vid);
      if (v && !this.id() && !this.form.controls.sale_price.value) this.form.controls.sale_price.setValue(v.asking_price);
    });
  }

  protected maskQuickPhone(): void {
    const c = this.quick.controls.phone;
    c.setValue(maskPhone(c.value), { emitEvent: false });
  }

  protected async saveQuick(): Promise<void> {
    if (this.quick.invalid) return this.quick.markAllAsTouched();
    const v = this.quick.getRawValue();
    const newId = await this.toast.attempt(this.service.quickCustomer({ name: v.name.trim(), phone: v.phone || null, email: v.email || null }), 'Cliente cadastrado.');
    if (!newId) return;
    this.customers.set(await this.service.customerOptions());
    this.form.controls.customer_id.setValue(newId);
    this.customerOpen.set(false);
    this.quick.reset();
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const payload = {
      customer_id: v.customer_id, vehicle_id: v.vehicle_id, status: v.status, sale_price: v.sale_price, down_payment: v.down_payment,
      payment_method: v.payment_method, installments: v.installments, first_due_date: v.first_due_date, commission_pct: v.commission_pct,
      notes: v.notes.trim() || null, ...(this.canPickSeller() ? { seller_id: v.seller_id } : {}),
    };
    this.busy.set(true);
    const id = this.id();
    const saved = await this.toast.attempt(id ? this.service.update(id, payload).then(() => id) : this.service.create(payload).then((n) => n.id), 'Negociação salva.');
    this.busy.set(false);
    if (saved) await this.router.navigate(['/negociacoes', saved]);
  }

  private async init(): Promise<void> {
    const [customers, vehicles, sellers] = await Promise.all([
      this.service.customerOptions().catch(() => []), this.service.sellableVehicles().catch(() => []), this.service.sellers().catch(() => []),
    ]);
    this.customers.set(customers);
    this.vehicles.set(vehicles);
    this.sellers.set(sellers);
    const preset = this.vehicleId();
    if (preset && !this.id()) {
      this.form.controls.vehicle_id.setValue(preset);
    }
    const id = this.id();
    if (!id) return;
    const n = await this.toast.attempt(this.service.get(id));
    if (!n) return;
    if (!OPEN_STATUSES.includes(n.status)) {
      this.locked.set(true);
      this.form.disable();
    }
    this.form.patchValue({ ...n, notes: n.notes ?? '' });
  }
}
