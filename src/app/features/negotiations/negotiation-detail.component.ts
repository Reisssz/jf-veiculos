import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PAYMENT_LABELS, VEHICLE_TYPE_OPTIONS } from '../../core/models/labels';
import { Commission, Customer, Negotiation, NegotiationDocument, NegotiationStatus, TimelineEvent, TradeIn, Vehicle, VehicleType } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { calcTradeDifference, splitInstallments } from '../../core/utils/calc';
import { formatCurrency, formatDate, formatDateTime, normalizePlate } from '../../core/utils/format';
import { plateValidator } from '../../core/utils/validators';
import { StatusBadgeComponent } from '../../shared/ui/badge.component';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { FileUploadComponent } from '../../shared/ui/file-upload.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { ContractService } from './contract.service';
import { NegotiationService } from './negotiation.service';

const OPEN: NegotiationStatus[] = ['lead', 'visit', 'proposal', 'negotiating'];
const NEXT: Partial<Record<NegotiationStatus, { to: NegotiationStatus; label: string }>> = {
  lead: { to: 'visit', label: 'Registrar visita' },
  visit: { to: 'proposal', label: 'Enviar proposta' },
  proposal: { to: 'negotiating', label: 'Iniciar negociação' },
};

@Component({
  selector: 'app-negotiation-detail',
  imports: [
    ReactiveFormsModule, RouterLink, StatusBadgeComponent, IconComponent, ModalComponent, FieldComponent,
    CurrencyInputComponent, FileUploadComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (n(); as n) {
      <header class="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-xl font-semibold tracking-tight">Negociação #{{ n.number }}</h1>
            <ui-status-badge kind="negotiation" [value]="n.status" />
          </div>
          <p class="mt-1 text-sm text-muted-foreground">
            <a [routerLink]="['/clientes', n.customer_id]" class="hover:underline">{{ n.customer?.name }}</a> ·
            <a [routerLink]="['/estoque', n.vehicle_id]" class="hover:underline">{{ n.vehicle?.brand }} {{ n.vehicle?.model }} {{ n.vehicle?.plate }}</a> · vendedor {{ n.seller?.full_name }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-outline" (click)="contract()"><ui-icon name="file" [size]="16" />Contrato (PDF)</button>
          @if (canWrite() && isOpen()) {
            <a [routerLink]="['editar']" class="btn-outline"><ui-icon name="edit" [size]="16" />Editar</a>
            @if (next(); as nx) { <button type="button" class="btn-outline" (click)="advance(nx.to)">{{ nx.label }}</button> }
            <button type="button" class="btn-primary" (click)="closeOpen.set(true)"><ui-icon name="check" [size]="16" />Fechar venda</button>
            <button type="button" class="btn-outline text-danger" (click)="lostOpen.set(true)">Perdida</button>
          }
          @if (n.status === 'won' && canRevert()) { <button type="button" class="btn-outline text-danger" (click)="revert()">Cancelar venda</button> }
        </div>
      </header>

      <div class="grid gap-4 lg:grid-cols-3">
        <section class="card p-4 lg:col-span-2">
          <h2 class="mb-3 text-sm font-semibold">Resumo financeiro</h2>
          <dl class="divide-y divide-border text-sm">
            <div class="flex justify-between py-2"><dt class="text-muted-foreground">Valor de venda</dt><dd class="font-medium tabular-nums">{{ money(n.sale_price) }}</dd></div>
            <div class="flex justify-between py-2"><dt class="text-muted-foreground">(−) Veículos recebidos na troca</dt><dd class="tabular-nums">{{ money(tradeTotal()) }}</dd></div>
            <div class="flex justify-between py-2 font-medium">
              <dt>{{ difference() >= 0 ? 'Cliente paga (volta recebida)' : 'Loja devolve ao cliente' }}</dt>
              <dd class="tabular-nums" [class]="difference() >= 0 ? 'text-success' : 'text-danger'">{{ money(abs(difference())) }}</dd>
            </div>
            @if (difference() > 0) {
              <div class="flex justify-between py-2"><dt class="text-muted-foreground">Entrada</dt><dd class="tabular-nums">{{ money(down()) }}</dd></div>
              <div class="flex justify-between py-2"><dt class="text-muted-foreground">Saldo em {{ n.installments }}x ({{ payLabels[n.payment_method] }})</dt><dd class="tabular-nums">{{ money(installmentValue()) }} / mês</dd></div>
            }
            <div class="flex justify-between py-2"><dt class="text-muted-foreground">Comissão estimada ({{ commissionPct() }}%)</dt><dd class="tabular-nums">{{ money(commissionValue()) }}</dd></div>
          </dl>
          @if (receivables().length) {
            <h3 class="mt-4 mb-2 text-sm font-semibold">Contas geradas</h3>
            <ul class="divide-y divide-border text-sm">
              @for (r of receivables(); track r.id) {
                <li class="flex items-center justify-between py-1.5"><span class="truncate">{{ r.description }}</span><span class="shrink-0 tabular-nums">{{ date(r.due_date) }} · {{ money(r.amount) }}</span></li>
              }
            </ul>
          }
          @if (n.lost_reason) { <p class="mt-3 text-sm text-danger">Motivo da perda: {{ n.lost_reason }}</p> }
          @if (n.notes) { <p class="mt-3 rounded-lg bg-muted p-3 text-sm whitespace-pre-line">{{ n.notes }}</p> }
        </section>

        <section class="card p-4">
          <h2 class="mb-3 text-sm font-semibold">Linha do tempo</h2>
          @if (canWrite()) {
            <form [formGroup]="noteForm" (ngSubmit)="addNote()" class="mb-3 flex gap-2">
              <input class="input" formControlName="text" placeholder="Registrar evento ou observação" aria-label="Nova anotação" />
              <button type="submit" class="btn-outline" aria-label="Adicionar"><ui-icon name="plus" [size]="16" /></button>
            </form>
          }
          <ol class="max-h-80 space-y-3 overflow-y-auto border-l border-border pl-4">
            @for (e of timeline(); track e.id) {
              <li class="relative text-sm"><span class="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-primary"></span>
                <p>{{ e.description }}</p><p class="text-xs text-muted-foreground">{{ dt(e.created_at) }}</p></li>
            } @empty { <li class="text-sm text-muted-foreground">Sem eventos.</li> }
          </ol>
        </section>

        <section class="card p-4 lg:col-span-2">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-semibold">Veículos recebidos na troca</h2>
            @if (canWrite() && isOpen()) { <button type="button" class="btn-outline" (click)="openTrade()"><ui-icon name="plus" [size]="16" />Adicionar troca</button> }
          </div>
          @for (t of tradeIns(); track t.id) {
            <div class="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
              <div>
                <a [routerLink]="['/estoque', t.vehicle_id]" class="font-medium hover:underline">{{ t.vehicle?.brand }} {{ t.vehicle?.model }}</a>
                <p class="text-xs text-muted-foreground">{{ t.vehicle?.year_model }} · {{ t.vehicle?.color }} · {{ t.vehicle?.plate || 's/ placa' }} — fotos e avarias no cadastro do veículo</p>
              </div>
              <div class="flex items-center gap-2">
                <span class="font-semibold tabular-nums">{{ money(t.assigned_value) }}</span>
                @if (canWrite() && isOpen()) { <button type="button" class="btn-icon size-8 text-danger" aria-label="Remover troca" (click)="removeTrade(t)"><ui-icon name="trash" [size]="16" /></button> }
              </div>
            </div>
          } @empty { <p class="text-sm text-muted-foreground">Nenhum veículo de troca nesta negociação.</p> }
        </section>

        <section class="card p-4">
          <h2 class="mb-3 text-sm font-semibold">Documentos</h2>
          @if (canWrite()) { <ui-file-upload [multiple]="false" accept="application/pdf,image/*" label="Anexar documento" icon="clip" hint="Contrato assinado, comprovantes..." (filesSelected)="uploadDoc($event[0])" /> }
          <ul class="mt-3 divide-y divide-border text-sm">
            @for (d of docs(); track d.id) {
              <li class="flex items-center gap-2 py-2">
                <button type="button" class="min-w-0 flex-1 truncate text-left hover:underline" (click)="openDoc(d)">{{ d.name }}</button>
                @if (canWrite()) { <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir documento" (click)="removeDoc(d)"><ui-icon name="trash" [size]="16" /></button> }
              </li>
            }
          </ul>
        </section>
      </div>

      <ui-modal [(open)]="closeOpen" title="Fechar venda" size="sm">
        <p class="text-sm">Ao confirmar, o veículo passa para <strong>vendido</strong>, a comissão e os impostos entram no custo e as contas a receber são geradas.</p>
        <dl class="mt-3 space-y-1 rounded-lg bg-muted p-3 text-sm">
          <div class="flex justify-between"><dt>Valor de venda</dt><dd>{{ money(n.sale_price) }}</dd></div>
          <div class="flex justify-between"><dt>Trocas</dt><dd>{{ money(tradeTotal()) }}</dd></div>
          <div class="flex justify-between font-medium"><dt>{{ difference() >= 0 ? 'A receber' : 'A devolver' }}</dt><dd>{{ money(abs(difference())) }}</dd></div>
        </dl>
        <ng-container footer>
          <button type="button" class="btn-outline" (click)="closeOpen.set(false)">Voltar</button>
          <button type="button" class="btn-primary" [disabled]="busy()" (click)="closeSale()">Confirmar venda</button>
        </ng-container>
      </ui-modal>

      <ui-modal [(open)]="lostOpen" title="Marcar como perdida" size="sm">
        <ui-field label="Motivo"><input class="input" [formControl]="lostReason" placeholder="Ex.: comprou em outra loja" /></ui-field>
        <ng-container footer>
          <button type="button" class="btn-outline" (click)="lostOpen.set(false)">Voltar</button>
          <button type="button" class="btn-danger" (click)="markLost()">Confirmar</button>
        </ng-container>
      </ui-modal>

      <ui-modal [(open)]="tradeOpen" title="Veículo recebido na troca" size="lg">
        <form [formGroup]="tradeForm" class="grid gap-3 sm:grid-cols-3" novalidate>
          <ui-field label="Tipo" [control]="tradeForm.controls.type"><select class="input" formControlName="type">@for (o of typeOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
          <ui-field label="Marca" [control]="tradeForm.controls.brand"><input class="input" formControlName="brand" /></ui-field>
          <ui-field label="Modelo" [control]="tradeForm.controls.model"><input class="input" formControlName="model" /></ui-field>
          <ui-field label="Versão" [control]="tradeForm.controls.version"><input class="input" formControlName="version" /></ui-field>
          <ui-field label="Ano fabricação" [control]="tradeForm.controls.year_manufacture"><input class="input" type="number" formControlName="year_manufacture" /></ui-field>
          <ui-field label="Ano modelo" [control]="tradeForm.controls.year_model"><input class="input" type="number" formControlName="year_model" /></ui-field>
          <ui-field label="Placa" [control]="tradeForm.controls.plate"><input class="input uppercase" formControlName="plate" maxlength="7" (input)="plateUpper()" /></ui-field>
          <ui-field label="Cor" [control]="tradeForm.controls.color"><input class="input" formControlName="color" /></ui-field>
          <ui-field label="Quilometragem" [control]="tradeForm.controls.mileage"><input class="input" type="number" min="0" formControlName="mileage" /></ui-field>
          <div class="sm:col-span-3"><ui-field label="Valor atribuído à troca" [control]="tradeForm.controls.assigned_value"><ui-currency-input formControlName="assigned_value" /></ui-field></div>
        </form>
        <p class="mt-3 text-xs text-muted-foreground">O veículo entra no estoque “em preparação”, com o valor atribuído como custo de aquisição. Adicione fotos e avarias no cadastro dele.</p>
        <ng-container footer>
          <button type="button" class="btn-outline" (click)="tradeOpen.set(false)">Cancelar</button>
          <button type="button" class="btn-primary" [disabled]="busy()" (click)="saveTrade()">Adicionar</button>
        </ng-container>
      </ui-modal>
    } @else if (loading()) {
      <div class="space-y-3"><div class="skeleton h-8 w-72"></div><div class="skeleton h-64"></div></div>
    } @else { <p class="py-16 text-center text-muted-foreground">Negociação não encontrada.</p> }
  `,
})
export class NegotiationDetailComponent {
  readonly id = input.required<string>();

  private readonly service = inject(NegotiationService);
  private readonly contractService = inject(ContractService);
  private readonly storage = inject(StorageService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  protected readonly n = signal<Negotiation | null>(null);
  protected readonly tradeIns = signal<TradeIn[]>([]);
  protected readonly timeline = signal<TimelineEvent[]>([]);
  protected readonly docs = signal<NegotiationDocument[]>([]);
  protected readonly commission = signal<Commission | null>(null);
  protected readonly receivables = signal<{ id: string; description: string; amount: number; due_date: string; status: string }[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly closeOpen = signal(false);
  protected readonly lostOpen = signal(false);
  protected readonly tradeOpen = signal(false);

  protected readonly typeOptions = VEHICLE_TYPE_OPTIONS;
  protected readonly payLabels = PAYMENT_LABELS;
  protected readonly lostReason = this.fb.nonNullable.control('');
  protected readonly noteForm = this.fb.nonNullable.group({ text: ['', Validators.required] });
  protected readonly tradeForm = this.fb.nonNullable.group({
    type: this.fb.nonNullable.control<VehicleType>('car'),
    brand: ['', Validators.required],
    model: ['', Validators.required],
    version: [''],
    year_manufacture: this.fb.control<number | null>(null),
    year_model: this.fb.control<number | null>(null),
    plate: ['', plateValidator],
    color: [''],
    mileage: this.fb.nonNullable.control(0),
    assigned_value: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0.01)]),
  });

  protected readonly isOpen = computed(() => !!this.n() && OPEN.includes(this.n()!.status));
  protected readonly next = computed(() => NEXT[this.n()?.status ?? 'won']);
  protected readonly canWrite = computed(() => this.auth.hasRole('admin', 'manager') || (this.auth.hasRole('seller') && this.n()?.seller_id === this.auth.profile()?.id));
  protected readonly canRevert = computed(() => this.auth.hasRole('admin', 'manager'));

  protected readonly tradeTotal = computed(() => this.tradeIns().reduce((s, t) => s + t.assigned_value, 0));
  protected readonly difference = computed(() => calcTradeDifference(this.n()?.sale_price ?? 0, this.tradeTotal()));
  protected readonly down = computed(() => Math.min(this.n()?.down_payment ?? 0, Math.max(this.difference(), 0)));
  protected readonly installmentValue = computed(() => splitInstallments(Math.max(this.difference() - this.down(), 0), this.n()?.installments ?? 1)[0]);
  protected readonly commissionPct = computed(() => this.commission()?.pct ?? this.n()?.commission_pct ?? this.auth.company()?.default_commission_pct ?? 0);
  protected readonly commissionValue = computed(() => this.commission()?.amount ?? ((this.n()?.sale_price ?? 0) * this.commissionPct()) / 100);

  protected readonly money = formatCurrency;
  protected readonly date = formatDate;
  protected readonly dt = formatDateTime;
  protected readonly abs = Math.abs;

  constructor() {
    effect(() => void this.load());
  }

  protected async advance(to: NegotiationStatus): Promise<void> {
    if (await this.toast.attempt(this.service.setStatus(this.id(), to).then(() => true))) await this.load();
  }

  protected async closeSale(): Promise<void> {
    const n = this.n();
    if (!n) return;
    if (n.sale_price <= 0) return void this.toast.error('Defina o valor de venda antes de fechar.');
    this.busy.set(true);
    const ok = await this.toast.attempt(this.service.setStatus(n.id, 'won').then(() => true), 'Venda concluída!');
    this.busy.set(false);
    if (ok) {
      this.closeOpen.set(false);
      await this.load();
    }
  }

  protected async markLost(): Promise<void> {
    const ok = await this.toast.attempt(this.service.setStatus(this.id(), 'lost', this.lostReason.value.trim() || undefined).then(() => true), 'Negociação marcada como perdida.');
    if (ok) {
      this.lostOpen.set(false);
      await this.load();
    }
  }

  protected async revert(): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Cancelar venda?', message: 'O veículo volta ao estoque, comissão e custos da venda são removidos e as contas pendentes são canceladas.', confirmLabel: 'Cancelar venda', danger: true }))) return;
    if (await this.toast.attempt(this.service.setStatus(this.id(), 'canceled').then(() => true), 'Venda cancelada.')) await this.load();
  }

  protected async addNote(): Promise<void> {
    if (this.noteForm.invalid) return;
    const ok = await this.toast.attempt(this.service.addTimeline(this.id(), this.noteForm.getRawValue().text.trim()).then(() => true));
    if (ok) {
      this.noteForm.reset();
      this.timeline.set(await this.service.timeline(this.id()));
    }
  }

  protected openTrade(): void {
    this.tradeForm.reset({ type: 'car', brand: '', model: '', version: '', year_manufacture: null, year_model: null, plate: '', color: '', mileage: 0, assigned_value: 0 });
    this.tradeOpen.set(true);
  }

  protected plateUpper(): void {
    const c = this.tradeForm.controls.plate;
    c.setValue(normalizePlate(c.value), { emitEvent: false });
  }

  protected async saveTrade(): Promise<void> {
    if (this.tradeForm.invalid) return this.tradeForm.markAllAsTouched();
    const v = this.tradeForm.getRawValue();
    this.busy.set(true);
    const ok = await this.toast.attempt(this.service.addTradeIn(this.id(), {
      type: v.type, brand: v.brand.trim(), model: v.model.trim(), version: v.version.trim() || null, year_manufacture: v.year_manufacture,
      year_model: v.year_model, plate: v.plate || null, color: v.color.trim() || null, mileage: v.mileage,
    }, v.assigned_value).then(() => true), 'Troca adicionada.');
    this.busy.set(false);
    if (ok) {
      this.tradeOpen.set(false);
      await this.load();
    }
  }

  protected async removeTrade(t: TradeIn): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Remover veículo de troca?', message: 'O veículo também será removido do estoque.', confirmLabel: 'Remover', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeTradeIn(t).then(() => true), 'Troca removida.')) await this.load();
  }

  protected async uploadDoc(file: File | undefined): Promise<void> {
    if (!file) return;
    if (await this.toast.attempt(this.service.addDocument(this.id(), file).then(() => true), 'Documento anexado.')) this.docs.set(await this.service.documents(this.id()));
  }

  protected async openDoc(d: NegotiationDocument): Promise<void> {
    const url = await this.toast.attempt(this.storage.signedUrl('documents', d.storage_path));
    if (url) window.open(url, '_blank', 'noopener');
  }

  protected async removeDoc(d: NegotiationDocument): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir documento?', message: d.name, confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeDocument(d).then(() => true))) this.docs.set(await this.service.documents(this.id()));
  }

  protected async contract(): Promise<void> {
    const n = this.n();
    if (!n) return;
    await this.toast.attempt((async () => {
      const [customer, vehicle]: [Customer, Vehicle] = await Promise.all([this.service.customer(n.customer_id), this.service.vehicle(n.vehicle_id)]);
      await this.contractService.generate({ negotiation: n, customer, vehicle, tradeIns: this.tradeIns() });
    })());
  }

  private async load(): Promise<void> {
    const id = this.id();
    const n = await this.toast.attempt(this.service.get(id));
    this.n.set(n ?? null);
    this.loading.set(false);
    if (!n) return;
    const [trades, timeline, docs, commission, receivables] = await Promise.all([
      this.service.tradeIns(id).catch(() => []), this.service.timeline(id).catch(() => []), this.service.documents(id).catch(() => []),
      this.service.commission(id).catch(() => null), this.service.receivables(id).catch(() => []),
    ]);
    this.tradeIns.set(trades);
    this.timeline.set(timeline);
    this.docs.set(docs);
    this.commission.set(commission);
    this.receivables.set(receivables);
  }
}
