import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { COST_CATEGORY_LABELS, COST_CATEGORY_OPTIONS } from '../../core/models/labels';
import { VehicleCost, VehicleCostCategory } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate, todayIso } from '../../core/utils/format';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { VehicleService } from './vehicle.service';

@Component({
  selector: 'app-vehicle-costs-tab',
  imports: [ReactiveFormsModule, DataTableComponent, CellDirective, IconComponent, ModalComponent, FieldComponent, CurrencyInputComponent, DateInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm text-muted-foreground">Total de custos lançados: <strong class="text-foreground">{{ money(total()) }}</strong></p>
      @if (canEdit()) { <button type="button" class="btn-primary" (click)="modalOpen.set(true)"><ui-icon name="plus" [size]="16" />Lançar custo</button> }
    </div>

    <ui-data-table [columns]="columns" [rows]="costs()" [loading]="loading()" emptyText="Nenhum custo lançado para este veículo.">
      <ng-template uiCell="actions" let-c>
        @if (canEdit() && isManual(c)) { <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir custo" (click)="remove(c)"><ui-icon name="trash" [size]="16" /></button> }
        @else { <span class="text-xs text-muted-foreground">automático</span> }
      </ng-template>
    </ui-data-table>

    <ui-modal [(open)]="modalOpen" title="Lançar custo" size="sm">
      <form [formGroup]="form" class="space-y-3" novalidate>
        <ui-field label="Categoria" [control]="form.controls.category"><select class="input" formControlName="category">@for (o of options; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
        <ui-field label="Descrição" [control]="form.controls.description"><input class="input" formControlName="description" /></ui-field>
        <ui-field label="Valor" [control]="form.controls.amount"><ui-currency-input formControlName="amount" /></ui-field>
        <ui-field label="Data" [control]="form.controls.incurred_on"><ui-date-input formControlName="incurred_on" /></ui-field>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="modalOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" (click)="save()">Salvar</button>
      </ng-container>
    </ui-modal>
  `,
})
export class VehicleCostsTabComponent {
  readonly vehicleId = input.required<string>();
  readonly canEdit = input(true);
  readonly changed = output<void>();

  private readonly service = inject(VehicleService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  protected readonly options = COST_CATEGORY_OPTIONS.filter((o) => o.value !== 'commission' && o.value !== 'tax');
  protected readonly costs = signal<VehicleCost[]>([]);
  protected readonly loading = signal(true);
  protected readonly modalOpen = signal(false);
  protected readonly total = computed(() => this.costs().reduce((s, c) => s + c.amount, 0));
  protected readonly money = formatCurrency;

  protected readonly columns: Column<VehicleCost>[] = [
    { key: 'incurred_on', label: 'Data', sortable: true, value: (c) => formatDate(c.incurred_on) },
    { key: 'category', label: 'Categoria', value: (c) => COST_CATEGORY_LABELS[c.category] },
    { key: 'description', label: 'Descrição' },
    { key: 'amount', label: 'Valor', align: 'right', sortable: true, value: (c) => formatCurrency(c.amount) },
    { key: 'actions', label: '', align: 'right' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    category: this.fb.nonNullable.control<VehicleCostCategory>('preparation'),
    description: ['', Validators.required],
    amount: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0.01)]),
    incurred_on: this.fb.control<string | null>(todayIso(), Validators.required),
  });

  constructor() {
    effect(() => void this.load(this.vehicleId()));
  }

  protected isManual(c: VehicleCost): boolean {
    return !c.service_order_id && !c.negotiation_id;
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const ok = await this.toast.attempt(this.service.addCost(this.vehicleId(), { ...v, incurred_on: v.incurred_on ?? todayIso() }).then(() => true), 'Custo lançado.');
    if (!ok) return;
    this.modalOpen.set(false);
    this.form.reset({ category: 'preparation', description: '', amount: 0, incurred_on: todayIso() });
    await this.load(this.vehicleId());
    this.changed.emit();
  }

  protected async remove(c: VehicleCost): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir custo?', message: c.description, confirmLabel: 'Excluir', danger: true }))) return;
    await this.toast.attempt(this.service.removeCost(c.id), 'Custo excluído.');
    await this.load(this.vehicleId());
    this.changed.emit();
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    const costs = await this.toast.attempt(this.service.costs(id));
    if (costs) this.costs.set(costs);
    this.loading.set(false);
  }
}
