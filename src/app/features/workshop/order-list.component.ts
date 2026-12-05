import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { OS_STATUS_OPTIONS } from '../../core/models/labels';
import { OsStatus, ServiceOrder } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate } from '../../core/utils/format';
import { StatusBadgeComponent } from '../../shared/ui/badge.component';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { KpiCardComponent } from '../../shared/ui/kpi-card.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { WorkshopService } from './workshop.service';

@Component({
  selector: 'app-order-list',
  imports: [FormsModule, ReactiveFormsModule, PageHeaderComponent, DataTableComponent, CellDirective, StatusBadgeComponent, IconComponent, KpiCardComponent, ModalComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Oficina e manutenção" subtitle="Ordens de serviço vinculadas ao estoque; o custo é agregado ao veículo ao concluir">
      @if (canWrite()) { <button type="button" class="btn-primary" (click)="openNew()"><ui-icon name="plus" [size]="16" />Nova OS</button> }
    </ui-page-header>

    <div class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <ui-kpi-card label="Abertas" icon="wrench" [value]="'' + count('open')" />
      <ui-kpi-card label="Em andamento" icon="clock" [value]="'' + count('in_progress')" />
      <ui-kpi-card label="Concluídas" icon="check" [value]="'' + count('completed')" />
      <ui-kpi-card label="Custo concluído" icon="dollar" [value]="money(completedCost())" />
    </div>

    <div class="mb-4 flex flex-wrap items-end gap-3">
      <label><span class="label">Situação</span>
        <select class="input" [ngModel]="status()" (ngModelChange)="status.set($event)"><option value="">Todas</option>@for (o of statusOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select>
      </label>
      <label class="min-w-56 flex-1"><span class="label">Buscar</span><input class="input" type="search" placeholder="Veículo, placa ou descrição" [ngModel]="search()" (ngModelChange)="search.set($event)" /></label>
    </div>

    <ui-data-table [columns]="columns" [rows]="filtered()" [loading]="loading()" [clickable]="true" [pageSize]="15" (rowClick)="open($event)" emptyText="Nenhuma ordem de serviço.">
      <ng-template uiCell="number" let-o><span class="font-medium">OS #{{ o.number }}</span></ng-template>
      <ng-template uiCell="status" let-o><ui-status-badge kind="os" [value]="o.status" /></ng-template>
    </ui-data-table>

    <ui-modal [(open)]="modalOpen" title="Nova ordem de serviço" size="md">
      <form [formGroup]="form" class="space-y-3" novalidate>
        <ui-field label="Veículo" [control]="form.controls.vehicle_id"><select class="input" formControlName="vehicle_id"><option value="">Selecione...</option>@for (v of vehicles(); track v.id) { <option [value]="v.id">{{ v.label }}</option> }</select></ui-field>
        <ui-field label="Serviço a executar" [control]="form.controls.description"><input class="input" formControlName="description" placeholder="Ex.: revisão completa e troca de pneus" /></ui-field>
        <ui-field label="Mecânico" [control]="form.controls.mechanic_id"><select class="input" formControlName="mechanic_id"><option value="">—</option>@for (m of mechanics(); track m.id) { <option [value]="m.id">{{ m.full_name }}</option> }</select></ui-field>
        <ui-field label="Observações" [control]="form.controls.notes"><textarea class="input" rows="2" formControlName="notes"></textarea></ui-field>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="modalOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" (click)="create()">Abrir OS</button>
      </ng-container>
    </ui-modal>
  `,
})
export class OrderListComponent {
  private readonly service = inject(WorkshopService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  protected readonly statusOptions = OS_STATUS_OPTIONS;
  protected readonly rows = signal<ServiceOrder[]>([]);
  protected readonly loading = signal(true);
  protected readonly status = signal('');
  protected readonly search = signal('');
  protected readonly modalOpen = signal(false);
  protected readonly vehicles = signal<{ id: string; label: string }[]>([]);
  protected readonly mechanics = signal<{ id: string; full_name: string }[]>([]);
  protected readonly canWrite = computed(() => this.auth.hasRole('admin', 'manager', 'mechanic'));

  protected readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.rows().filter((o) => (!this.status() || o.status === this.status())
      && (!q || `${o.vehicle?.brand} ${o.vehicle?.model} ${o.vehicle?.plate} ${o.description}`.toLowerCase().includes(q)));
  });
  protected readonly completedCost = computed(() => this.rows().filter((o) => o.status === 'completed').reduce((s, o) => s + o.total_cost, 0));

  protected readonly columns: Column<ServiceOrder>[] = [
    { key: 'number', label: 'OS', sortable: true },
    { key: 'vehicle', label: 'Veículo', value: (o) => `${o.vehicle?.brand ?? ''} ${o.vehicle?.model ?? ''} ${o.vehicle?.plate ?? ''}`.trim() },
    { key: 'description', label: 'Serviço' },
    { key: 'mechanic', label: 'Mecânico', value: (o) => o.mechanic?.full_name },
    { key: 'status', label: 'Situação' },
    { key: 'opened_at', label: 'Abertura', sortable: true, value: (o) => formatDate(o.opened_at) },
    { key: 'total_cost', label: 'Custo', align: 'right', sortable: true, value: (o) => formatCurrency(o.total_cost) },
  ];

  protected readonly form = this.fb.nonNullable.group({
    vehicle_id: ['', Validators.required],
    description: ['', [Validators.required, Validators.maxLength(200)]],
    mechanic_id: [''],
    notes: [''],
  });

  protected readonly money = formatCurrency;

  constructor() {
    void this.load();
    void this.service.vehicleOptions().then((v) => this.vehicles.set(v)).catch(() => undefined);
    void this.service.mechanics().then((m) => this.mechanics.set(m)).catch(() => undefined);
  }

  protected count(s: OsStatus): number {
    return this.rows().filter((o) => o.status === s).length;
  }

  protected openNew(): void {
    this.form.reset({ vehicle_id: '', description: '', mechanic_id: this.auth.hasRole('mechanic') ? this.auth.profile()?.id ?? '' : '', notes: '' });
    this.modalOpen.set(true);
  }

  protected open(o: ServiceOrder): void {
    void this.router.navigate(['/oficina', o.id]);
  }

  protected async create(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const created = await this.toast.attempt(this.service.createOrder({
      vehicle_id: v.vehicle_id, description: v.description.trim(), mechanic_id: v.mechanic_id || null, status: 'open', notes: v.notes.trim() || null,
    }), 'OS aberta.');
    if (created) {
      this.modalOpen.set(false);
      await this.router.navigate(['/oficina', created.id]);
    }
  }

  private async load(): Promise<void> {
    const rows = await this.toast.attempt(this.service.orders());
    if (rows) this.rows.set(rows);
    this.loading.set(false);
  }
}
