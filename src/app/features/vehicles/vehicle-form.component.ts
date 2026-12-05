import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  CONDITION_OPTIONS, FUEL_OPTIONS, TRANSMISSION_OPTIONS, VEHICLE_STATUS_OPTIONS, VEHICLE_TYPE_OPTIONS,
} from '../../core/models/labels';
import { FuelType, TransmissionType, VehicleCondition, VehicleStatus, VehicleType } from '../../core/models/models';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatPercent, normalizePlate, todayIso } from '../../core/utils/format';
import { chassisValidator, plateValidator } from '../../core/utils/validators';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { VehicleService } from './vehicle.service';

const year = (min: number) => [Validators.min(min), Validators.max(new Date().getFullYear() + 1)];

@Component({
  selector: 'app-vehicle-form',
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, FieldComponent, CurrencyInputComponent, DateInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header [title]="id() ? 'Editar veículo' : 'Novo veículo'" subtitle="Dados do veículo, valores e documentação" />

    <form [formGroup]="form" (ngSubmit)="submit()" class="grid gap-4 lg:grid-cols-3" novalidate>
      <div class="space-y-4 lg:col-span-2">
        <section class="card p-4">
          <h2 class="mb-3 text-sm font-semibold">Identificação</h2>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ui-field label="Tipo" [control]="form.controls.type"><select class="input" formControlName="type">@for (o of typeOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
            <ui-field label="Marca" [control]="form.controls.brand"><input class="input" formControlName="brand" /></ui-field>
            <ui-field label="Modelo" [control]="form.controls.model"><input class="input" formControlName="model" /></ui-field>
            <ui-field label="Versão" [control]="form.controls.version"><input class="input" formControlName="version" /></ui-field>
            <ui-field label="Ano de fabricação" [control]="form.controls.year_manufacture"><input class="input" type="number" formControlName="year_manufacture" /></ui-field>
            <ui-field label="Ano do modelo" [control]="form.controls.year_model"><input class="input" type="number" formControlName="year_model" /></ui-field>
            <ui-field label="Placa" [control]="form.controls.plate"><input class="input uppercase" formControlName="plate" maxlength="7" (input)="normalizePlateField()" /></ui-field>
            <ui-field label="Chassi" [control]="form.controls.chassis"><input class="input uppercase" formControlName="chassis" maxlength="17" /></ui-field>
            <ui-field label="RENAVAM" [control]="form.controls.renavam"><input class="input" formControlName="renavam" inputmode="numeric" maxlength="11" /></ui-field>
            <ui-field label="Cor" [control]="form.controls.color"><input class="input" formControlName="color" /></ui-field>
            <ui-field label="Combustível" [control]="form.controls.fuel"><select class="input" formControlName="fuel"><option value="">—</option>@for (o of fuelOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
            <ui-field label="Câmbio" [control]="form.controls.transmission"><select class="input" formControlName="transmission"><option value="">—</option>@for (o of transmissionOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
            <ui-field label="Quilometragem" [control]="form.controls.mileage"><input class="input" type="number" min="0" formControlName="mileage" /></ui-field>
            <ui-field label="Categoria" [control]="form.controls.condition"><select class="input" formControlName="condition">@for (o of conditionOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
          </div>
        </section>

        <section class="card p-4">
          <h2 class="mb-3 text-sm font-semibold">Origem e documentação</h2>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ui-field label="Data de entrada" [control]="form.controls.entry_date"><ui-date-input formControlName="entry_date" /></ui-field>
            <ui-field label="Fornecedor / origem" [control]="form.controls.supplier"><input class="input" formControlName="supplier" /></ui-field>
            <span></span>
            <ui-field label="Vencimento do IPVA" [control]="form.controls.ipva_due_date"><ui-date-input formControlName="ipva_due_date" /></ui-field>
            <ui-field label="Vencimento do licenciamento" [control]="form.controls.licensing_due_date"><ui-date-input formControlName="licensing_due_date" /></ui-field>
          </div>
          <div class="mt-3"><ui-field label="Observações internas" [control]="form.controls.notes"><textarea class="input" rows="3" formControlName="notes"></textarea></ui-field></div>
        </section>
      </div>

      <aside class="space-y-4">
        <section class="card p-4">
          <h2 class="mb-3 text-sm font-semibold">Situação e valores</h2>
          <div class="space-y-3">
            <ui-field label="Situação" [control]="form.controls.status" [hint]="isSold() ? 'Veículo vendido: altere pelo detalhe do veículo.' : ''">
              <select class="input" formControlName="status">@for (o of statusOptions(); track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select>
            </ui-field>
            <ui-field label="Valor pago na compra" [control]="form.controls.purchase_price"><ui-currency-input formControlName="purchase_price" /></ui-field>
            <ui-field label="Valor anunciado" [control]="form.controls.asking_price"><ui-currency-input formControlName="asking_price" /></ui-field>
          </div>
          <dl class="mt-4 space-y-1 rounded-lg bg-muted p-3 text-sm">
            <div class="flex justify-between"><dt class="text-muted-foreground">Custo atual</dt><dd class="tabular-nums">{{ money(currentCost()) }}</dd></div>
            <div class="flex justify-between font-medium"><dt>Margem projetada</dt>
              <dd class="tabular-nums" [class]="projected() < 0 ? 'text-danger' : 'text-success'">{{ money(projected()) }} ({{ pct(projectedPct()) }})</dd></div>
          </dl>
          @if (id()) { <p class="mt-2 text-xs text-muted-foreground">Gastos de oficina, documentação e preparação são lançados na aba “Custos” do veículo.</p> }
        </section>

        <div class="flex gap-2">
          <a [routerLink]="id() ? ['/estoque', id()] : ['/estoque']" class="btn-outline flex-1">Cancelar</a>
          <button type="submit" class="btn-primary flex-1" [disabled]="busy()">{{ busy() ? 'Salvando...' : 'Salvar' }}</button>
        </div>
      </aside>
    </form>
  `,
})
export class VehicleFormComponent {
  readonly id = input<string>();

  private readonly fb = inject(FormBuilder);
  private readonly service = inject(VehicleService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly typeOptions = VEHICLE_TYPE_OPTIONS;
  protected readonly fuelOptions = FUEL_OPTIONS;
  protected readonly transmissionOptions = TRANSMISSION_OPTIONS;
  protected readonly conditionOptions = CONDITION_OPTIONS;
  protected readonly busy = signal(false);
  protected readonly isSold = signal(false);
  protected readonly currentCost = signal(0);
  protected readonly statusOptions = computed(() => (this.isSold() ? VEHICLE_STATUS_OPTIONS : VEHICLE_STATUS_OPTIONS.filter((o) => o.value !== 'sold')));

  protected readonly form = this.fb.nonNullable.group({
    type: this.fb.nonNullable.control<VehicleType>('car'),
    brand: ['', [Validators.required, Validators.maxLength(60)]],
    model: ['', [Validators.required, Validators.maxLength(80)]],
    version: [''],
    year_manufacture: this.fb.control<number | null>(null, year(1900)),
    year_model: this.fb.control<number | null>(null, year(1900)),
    plate: ['', plateValidator],
    chassis: ['', chassisValidator],
    renavam: [''],
    color: [''],
    fuel: this.fb.nonNullable.control<FuelType | ''>(''),
    transmission: this.fb.nonNullable.control<TransmissionType | ''>(''),
    mileage: this.fb.nonNullable.control(0, [Validators.min(0)]),
    condition: this.fb.nonNullable.control<VehicleCondition>('used'),
    status: this.fb.nonNullable.control<VehicleStatus>('available'),
    purchase_price: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),
    asking_price: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),
    entry_date: this.fb.control<string | null>(todayIso(), Validators.required),
    supplier: [''],
    ipva_due_date: this.fb.control<string | null>(null),
    licensing_due_date: this.fb.control<string | null>(null),
    notes: [''],
  });

  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly projected = computed(() => (this.values().asking_price ?? 0) - (this.values().purchase_price ?? 0) - this.currentCost());
  protected readonly projectedPct = computed(() => ((this.values().asking_price ?? 0) > 0 ? (this.projected() / (this.values().asking_price ?? 1)) * 100 : 0));

  protected readonly money = formatCurrency;
  protected readonly pct = (v: number) => formatPercent(v);

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) void this.load(id);
    });
  }

  protected normalizePlateField(): void {
    const c = this.form.controls.plate;
    c.setValue(normalizePlate(c.value ?? ''), { emitEvent: false });
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    const v = this.form.getRawValue();
    const payload = { ...v, fuel: v.fuel || null, transmission: v.transmission || null, entry_date: v.entry_date ?? todayIso() };
    const id = this.id();
    const saved = await this.toast.attempt(
      id ? this.service.update(id, this.isSold() ? { ...payload, status: undefined } : payload).then(() => id) : this.service.create(payload).then((c) => c.id),
      'Veículo salvo.',
    );
    this.busy.set(false);
    if (saved) await this.router.navigate(['/estoque', saved]);
  }

  private async load(id: string): Promise<void> {
    const v = await this.toast.attempt(this.service.get(id));
    if (!v) return;
    this.isSold.set(v.status === 'sold');
    this.currentCost.set(v.costs_total);
    this.form.patchValue({
      type: v.type, brand: v.brand, model: v.model, version: v.version ?? '', year_manufacture: v.year_manufacture, year_model: v.year_model,
      plate: v.plate ?? '', chassis: v.chassis ?? '', renavam: v.renavam ?? '', color: v.color ?? '', fuel: v.fuel ?? '', transmission: v.transmission ?? '',
      mileage: v.mileage, condition: v.condition, status: v.status, purchase_price: v.purchase_price, asking_price: v.asking_price, entry_date: v.entry_date,
      supplier: v.supplier ?? '', ipva_due_date: v.ipva_due_date, licensing_due_date: v.licensing_due_date, notes: v.notes ?? '',
    });
    if (v.status === 'sold') this.form.controls.status.disable();
  }
}
