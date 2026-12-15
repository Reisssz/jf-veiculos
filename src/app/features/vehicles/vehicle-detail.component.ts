import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  CONDITION_LABELS, FUEL_LABELS, TRANSMISSION_LABELS, VEHICLE_STATUS_LABELS, VEHICLE_STATUS_OPTIONS, VEHICLE_TYPE_LABELS,
} from '../../core/models/labels';
import { VehicleFinancials, VehicleStatus, VehicleStatusHistory } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { stockAgeLevel } from '../../core/utils/calc';
import { addDays, formatCurrency, formatDate, formatDateTime, formatNumber, formatPercent, todayIso } from '../../core/utils/format';
import { BadgeComponent, StatusBadgeComponent } from '../../shared/ui/badge.component';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { VehicleCostsTabComponent } from './vehicle-costs-tab.component';
import { VehicleDamagesTabComponent } from './vehicle-damages-tab.component';
import { VehicleDocumentsTabComponent } from './vehicle-documents-tab.component';
import { VehiclePhotosTabComponent } from './vehicle-photos-tab.component';
import { VehicleService } from './vehicle.service';

type Tab = 'summary' | 'photos' | 'damages' | 'documents' | 'costs' | 'history';

@Component({
  selector: 'app-vehicle-detail',
  imports: [
    FormsModule, RouterLink, StatusBadgeComponent, BadgeComponent, IconComponent, ModalComponent, CurrencyInputComponent, DateInputComponent,
    VehiclePhotosTabComponent, VehicleDamagesTabComponent, VehicleDocumentsTabComponent, VehicleCostsTabComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (v(); as v) {
      <header class="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-xl font-semibold tracking-tight">{{ v.brand }} {{ v.model }} <span class="font-normal text-muted-foreground">{{ v.version }}</span></h1>
            <ui-status-badge kind="vehicle" [value]="v.status" />
            @if (stale()) { <ui-badge tone="danger">{{ v.days_in_stock }} dias em estoque</ui-badge> }
          </div>
          <p class="mt-1 text-sm text-muted-foreground">
            {{ typeLabels[v.type] }} · {{ v.year_manufacture }}/{{ v.year_model }} · {{ v.color || 'cor n/i' }} · {{ num(v.mileage) }} km · {{ v.plate || 's/ placa' }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          @if (canEdit()) {
            @if (v.status !== 'sold') {
              <button type="button" class="btn-primary" (click)="openSold()"><ui-icon name="check" [size]="16" />Marcar como vendido</button>
            }
            <button type="button" class="btn-outline" (click)="openStatus()"><ui-icon name="repeat" [size]="16" />Alterar situação</button>
            <a [routerLink]="['editar']" class="btn-outline"><ui-icon name="edit" [size]="16" />Editar</a>
          }
          @if (canSell() && v.status !== 'sold') {
            <a routerLink="/negociacoes/nova" [queryParams]="{ vehicleId: v.id }" class="btn-outline"><ui-icon name="dollar" [size]="16" />Nova negociação</a>
          }
          @if (canDelete()) { <button type="button" class="btn-icon text-danger" aria-label="Excluir veículo" (click)="remove()"><ui-icon name="trash" /></button> }
        </div>
      </header>

      @if (docAlerts().length) {
        <div class="mb-4 space-y-1 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="alert">
          @for (a of docAlerts(); track a) { <p class="flex items-center gap-2 text-warning"><ui-icon name="alert" [size]="16" />{{ a }}</p> }
        </div>
      }

      <div class="mb-4 flex gap-1 overflow-x-auto border-b border-border pb-2" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">{{ t.label }}</button>
        }
      </div>

      @switch (tab()) {
        @case ('summary') {
          <div class="grid gap-4 lg:grid-cols-3">
            <section class="card p-4 lg:col-span-2">
              <h2 class="mb-3 text-sm font-semibold">Composição de custo</h2>
              <dl class="divide-y divide-border text-sm">
                @for (row of costRows(); track row.label) {
                  <div class="flex justify-between py-2"><dt class="text-muted-foreground">{{ row.label }}</dt><dd class="tabular-nums">{{ money(row.value) }}</dd></div>
                }
                <div class="flex justify-between py-2 font-semibold"><dt>Custo total</dt><dd class="tabular-nums">{{ money(v.total_cost) }}</dd></div>
              </dl>
            </section>
            <section class="card space-y-3 p-4">
              <h2 class="text-sm font-semibold">{{ v.status === 'sold' ? 'Resultado da venda' : 'Projeção' }}</h2>
              <div>
                <p class="text-xs text-muted-foreground">{{ v.status === 'sold' ? 'Valor de venda' : 'Valor anunciado' }}</p>
                <p class="text-2xl font-semibold tabular-nums">{{ money(v.status === 'sold' ? v.sale_price : v.asking_price) }}</p>
              </div>
              @if (v.status === 'sold') {
                <div class="flex justify-between text-sm"><span class="text-muted-foreground">Lucro bruto</span><span class="tabular-nums">{{ money(v.gross_profit) }}</span></div>
              }
              <div class="flex justify-between text-sm"><span class="text-muted-foreground">Lucro líquido{{ v.status === 'sold' ? '' : ' projetado' }}</span>
                <span class="font-semibold tabular-nums" [class]="profit() < 0 ? 'text-danger' : 'text-success'">{{ money(profit()) }}</span></div>
              <div class="flex justify-between text-sm"><span class="text-muted-foreground">Margem</span>
                <span class="font-semibold tabular-nums" [class]="profit() < 0 ? 'text-danger' : 'text-success'">{{ pct(margin()) }}</span></div>
            </section>

            <section class="card p-4 lg:col-span-3">
              <h2 class="mb-3 text-sm font-semibold">Dados do veículo</h2>
              <dl class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                @for (f of facts(); track f.label) { <div><dt class="text-xs text-muted-foreground">{{ f.label }}</dt><dd>{{ f.value || '—' }}</dd></div> }
              </dl>
              @if (v.notes) { <p class="mt-4 rounded-lg bg-muted p-3 text-sm whitespace-pre-line">{{ v.notes }}</p> }
            </section>
          </div>
        }
        @case ('photos') { <app-vehicle-photos-tab [vehicleId]="v.id" [canEdit]="canMedia()" (changed)="reload()" /> }
        @case ('damages') { <app-vehicle-damages-tab [vehicleId]="v.id" [canEdit]="canMedia()" (changed)="reload()" /> }
        @case ('documents') { <app-vehicle-documents-tab [vehicleId]="v.id" [canEdit]="canEdit()" (changed)="reload()" /> }
        @case ('costs') { <app-vehicle-costs-tab [vehicleId]="v.id" [canEdit]="canCosts()" (changed)="reload()" /> }
        @case ('history') {
          <ol class="card divide-y divide-border">
            @for (h of history(); track h.id) {
              <li class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  @if (h.from_status) { {{ statusLabels[h.from_status] }} → }<strong>{{ statusLabels[h.to_status] }}</strong>
                </span>
                <span class="text-xs text-muted-foreground">{{ dt(h.created_at) }}</span>
              </li>
            } @empty { <li class="px-4 py-8 text-center text-sm text-muted-foreground">Sem movimentações.</li> }
          </ol>
        }
      }

      <ui-modal [(open)]="soldOpen" title="Marcar como vendido" size="sm">
        <div class="space-y-3">
          <label><span class="label">Valor de venda</span><ui-currency-input [ngModel]="soldPrice()" (ngModelChange)="soldPrice.set($event)" /></label>
          <label><span class="label">Data da venda</span><ui-date-input [ngModel]="soldDate()" (ngModelChange)="soldDate.set($event)" /></label>
          <p class="rounded-lg bg-muted p-3 text-xs text-muted-foreground">Venda direta: o veículo sai do estoque e o lucro é calculado com o custo atual. Não gera comissão, impostos nem contas a receber; para isso use uma negociação.</p>
        </div>
        <ng-container footer>
          <button type="button" class="btn-outline" (click)="soldOpen.set(false)">Cancelar</button>
          <button type="button" class="btn-primary" [disabled]="busy()" (click)="confirmSold()">{{ busy() ? 'Salvando...' : 'Confirmar venda' }}</button>
        </ng-container>
      </ui-modal>

      <ui-modal [(open)]="statusOpen" title="Alterar situação" size="sm">
        <div class="space-y-3">
          <label><span class="label">Nova situação</span>
            <select class="input" [ngModel]="newStatus()" (ngModelChange)="newStatus.set($event)">
              @for (o of statusOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }
            </select>
          </label>
          @if (newStatus() === 'sold') {
            <label><span class="label">Valor de venda</span><ui-currency-input [ngModel]="salePrice()" (ngModelChange)="salePrice.set($event)" /></label>
            <p class="text-xs text-muted-foreground">Prefira concluir a venda pela negociação: ela gera comissão, impostos e contas a receber automaticamente.</p>
          }
        </div>
        <ng-container footer>
          <button type="button" class="btn-outline" (click)="statusOpen.set(false)">Cancelar</button>
          <button type="button" class="btn-primary" (click)="applyStatus()">Confirmar</button>
        </ng-container>
      </ui-modal>
    } @else if (loading()) {
      <div class="space-y-3"><div class="skeleton h-8 w-72"></div><div class="skeleton h-64"></div></div>
    } @else {
      <p class="py-16 text-center text-muted-foreground">Veículo não encontrado.</p>
    }
  `,
})
export class VehicleDetailComponent {
  readonly id = input.required<string>();

  private readonly service = inject(VehicleService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);

  protected readonly v = signal<VehicleFinancials | null>(null);
  protected readonly history = signal<VehicleStatusHistory[]>([]);
  protected readonly loading = signal(true);
  protected readonly tab = signal<Tab>('summary');
  protected readonly statusOpen = signal(false);
  protected readonly newStatus = signal<VehicleStatus>('available');
  protected readonly salePrice = signal<number | null>(null);
  protected readonly soldOpen = signal(false);
  protected readonly soldPrice = signal<number | null>(null);
  protected readonly soldDate = signal<string | null>(todayIso());
  protected readonly busy = signal(false);

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'summary', label: 'Resumo' }, { id: 'photos', label: 'Fotos' }, { id: 'damages', label: 'Avarias' },
    { id: 'documents', label: 'Documentos' }, { id: 'costs', label: 'Custos' }, { id: 'history', label: 'Histórico' },
  ];
  protected readonly statusOptions = VEHICLE_STATUS_OPTIONS;
  protected readonly statusLabels = VEHICLE_STATUS_LABELS;
  protected readonly typeLabels = VEHICLE_TYPE_LABELS;

  protected readonly canEdit = computed(() => this.auth.hasRole('admin', 'manager', 'seller'));
  protected readonly canSell = computed(() => this.auth.hasRole('admin', 'manager', 'seller'));
  protected readonly canMedia = computed(() => this.auth.hasRole('admin', 'manager', 'seller', 'mechanic'));
  protected readonly canCosts = computed(() => this.auth.hasRole('admin', 'manager', 'finance'));
  protected readonly canDelete = computed(() => this.auth.hasRole('admin', 'manager'));

  protected readonly stale = computed(() => {
    const v = this.v();
    return !!v && v.status !== 'sold' && stockAgeLevel(v.days_in_stock, this.auth.company()?.stale_stock_days ?? 60) === 'critical';
  });
  protected readonly profit = computed(() => {
    const v = this.v();
    return !v ? 0 : v.status === 'sold' ? v.net_profit ?? 0 : v.projected_profit;
  });
  protected readonly margin = computed(() => {
    const v = this.v();
    return !v ? 0 : v.status === 'sold' ? v.margin_pct ?? 0 : v.projected_margin_pct ?? 0;
  });
  protected readonly costRows = computed(() => {
    const v = this.v();
    return !v ? [] : [
      { label: 'Valor de compra', value: v.purchase_price }, { label: 'Oficina', value: v.workshop_cost },
      { label: 'Documentação', value: v.documentation_cost }, { label: 'Manutenção', value: v.maintenance_cost },
      { label: 'Preparação', value: v.preparation_cost }, { label: 'Comissão', value: v.commission_cost },
      { label: 'Impostos', value: v.tax_cost }, { label: 'Outros', value: v.other_cost },
    ];
  });
  protected readonly facts = computed(() => {
    const v = this.v();
    return !v ? [] : [
      { label: 'Categoria', value: CONDITION_LABELS[v.condition] }, { label: 'Combustível', value: v.fuel ? FUEL_LABELS[v.fuel] : '' },
      { label: 'Câmbio', value: v.transmission ? TRANSMISSION_LABELS[v.transmission] : '' }, { label: 'Chassi', value: v.chassis },
      { label: 'RENAVAM', value: v.renavam }, { label: 'Fornecedor / origem', value: v.supplier },
      { label: 'Entrada no estoque', value: formatDate(v.entry_date) }, { label: 'Venda', value: v.sold_date ? formatDate(v.sold_date) : '' },
      { label: 'IPVA', value: formatDate(v.ipva_due_date) }, { label: 'Licenciamento', value: formatDate(v.licensing_due_date) },
    ];
  });
  protected readonly docAlerts = computed(() => {
    const v = this.v();
    if (!v || v.status === 'sold') return [];
    const limit = addDays(todayIso(), this.auth.company()?.document_alert_days ?? 30);
    const out: string[] = [];
    for (const [label, date] of [['IPVA', v.ipva_due_date], ['Licenciamento', v.licensing_due_date]] as const) {
      if (!date) continue;
      if (date < todayIso()) out.push(`${label} vencido em ${formatDate(date)}.`);
      else if (date <= limit) out.push(`${label} vence em ${formatDate(date)}.`);
    }
    return out;
  });

  protected readonly money = formatCurrency;
  protected readonly num = formatNumber;
  protected readonly pct = (n: number) => formatPercent(n);
  protected readonly dt = formatDateTime;

  constructor() {
    effect(() => void this.reload());
    effect(() => {
      if (this.tab() === 'history') void this.loadHistory();
    });
  }

  protected async reload(): Promise<void> {
    const v = await this.toast.attempt(this.service.get(this.id()));
    this.v.set(v ?? null);
    this.loading.set(false);
  }

  protected openStatus(): void {
    const v = this.v();
    if (!v) return;
    this.newStatus.set(v.status);
    this.salePrice.set(v.sale_price ?? v.asking_price);
    this.statusOpen.set(true);
  }

  protected openSold(): void {
    const v = this.v();
    if (!v) return;
    this.soldPrice.set(v.asking_price > 0 ? v.asking_price : null);
    this.soldDate.set(todayIso());
    this.soldOpen.set(true);
  }

  protected async confirmSold(): Promise<void> {
    const v = this.v();
    const price = this.soldPrice();
    const date = this.soldDate();
    if (!v) return;
    if (!price || price <= 0) return void this.toast.error('Informe o valor de venda.');
    if (!date) return void this.toast.error('Informe uma data de venda válida.');
    if (date > todayIso()) return void this.toast.error('A data da venda não pode estar no futuro.');
    if (date < v.entry_date) return void this.toast.error('A venda não pode ser anterior à entrada no estoque.');
    this.busy.set(true);
    const ok = await this.toast.attempt(this.service.changeStatus(v.id, 'sold', price, date).then(() => true), 'Veículo marcado como vendido.');
    this.busy.set(false);
    if (!ok) return;
    this.soldOpen.set(false);
    await this.reload();
    if (this.tab() === 'history') await this.loadHistory();
  }

  protected async applyStatus(): Promise<void> {
    const v = this.v();
    if (!v) return;
    if (this.newStatus() === 'sold' && !(this.salePrice() && this.salePrice()! > 0)) return void this.toast.error('Informe o valor de venda.');
    const ok = await this.toast.attempt(this.service.changeStatus(v.id, this.newStatus(), this.salePrice()).then(() => true), 'Situação atualizada.');
    if (!ok) return;
    this.statusOpen.set(false);
    await this.reload();
    if (this.tab() === 'history') await this.loadHistory();
  }

  protected async remove(): Promise<void> {
    const v = this.v();
    if (!v) return;
    if (!(await this.confirm.confirm({ title: 'Excluir veículo?', message: 'Fotos, avarias, documentos e custos serão removidos permanentemente.', confirmLabel: 'Excluir', danger: true }))) return;
    const ok = await this.toast.attempt(this.service.remove(v.id).then(() => true), 'Veículo excluído.');
    if (ok) await this.router.navigate(['/estoque']);
  }

  private async loadHistory(): Promise<void> {
    const h = await this.toast.attempt(this.service.history(this.id()));
    if (h) this.history.set(h);
  }
}
