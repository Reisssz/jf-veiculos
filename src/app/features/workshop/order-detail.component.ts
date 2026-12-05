import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { OS_STATUS_OPTIONS, SERVICE_ITEM_LABELS, SERVICE_ITEM_OPTIONS } from '../../core/models/labels';
import { OsStatus, ServiceItem, ServiceItemKind, ServiceOrder } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate } from '../../core/utils/format';
import { StatusBadgeComponent } from '../../shared/ui/badge.component';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { WorkshopService } from './workshop.service';

@Component({
  selector: 'app-order-detail',
  imports: [FormsModule, ReactiveFormsModule, RouterLink, StatusBadgeComponent, IconComponent, FieldComponent, CurrencyInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (o(); as o) {
      <header class="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-xl font-semibold tracking-tight">OS #{{ o.number }}</h1>
            <ui-status-badge kind="os" [value]="o.status" />
          </div>
          <p class="mt-1 text-sm text-muted-foreground">
            <a [routerLink]="['/estoque', o.vehicle_id]" class="hover:underline">{{ o.vehicle?.brand }} {{ o.vehicle?.model }} {{ o.vehicle?.plate }}</a>
            · {{ o.description }} · aberta em {{ date(o.opened_at) }}@if (o.completed_at) { · concluída em {{ date(o.completed_at) }} }
          </p>
        </div>
        @if (canWrite()) {
          <div class="flex items-center gap-2">
            <label class="flex items-center gap-2 text-sm"><span class="text-muted-foreground">Situação</span>
              <select class="input w-auto" [ngModel]="o.status" (ngModelChange)="setStatus($event)">@for (s of statusOptions; track s.value) { <option [value]="s.value">{{ s.label }}</option> }</select>
            </label>
            <button type="button" class="btn-icon text-danger" aria-label="Excluir OS" (click)="remove()"><ui-icon name="trash" /></button>
          </div>
        }
      </header>

      @if (o.status === 'completed') {
        <p class="mb-4 rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-success" role="status">Custo de {{ money(o.total_cost) }} agregado ao veículo automaticamente.</p>
      }

      <section class="card overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left">
            <caption class="sr-only">Itens da ordem de serviço</caption>
            <thead class="border-b border-border bg-muted/50"><tr><th class="th" scope="col">Tipo</th><th class="th" scope="col">Descrição</th><th class="th text-right" scope="col">Qtd.</th><th class="th text-right" scope="col">Unitário</th><th class="th text-right" scope="col">Total</th><th class="th" scope="col"><span class="sr-only">Ações</span></th></tr></thead>
            <tbody class="divide-y divide-border">
              @for (i of items(); track i.id) {
                <tr>
                  <td class="td">{{ kindLabels[i.kind] }}</td>
                  <td class="td">{{ i.description }}</td>
                  <td class="td text-right tabular-nums">{{ i.quantity }}</td>
                  <td class="td text-right tabular-nums">{{ money(i.unit_cost) }}</td>
                  <td class="td text-right font-medium tabular-nums">{{ money(i.total) }}</td>
                  <td class="td text-right whitespace-nowrap">
                    @if (i.invoice_path) { <button type="button" class="btn-icon size-8" aria-label="Abrir nota fiscal" (click)="openInvoice(i)"><ui-icon name="clip" [size]="16" /></button> }
                    @if (canWrite()) { <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir item" (click)="removeItem(i)"><ui-icon name="trash" [size]="16" /></button> }
                  </td>
                </tr>
              } @empty { <tr><td class="px-3 py-10 text-center text-sm text-muted-foreground" colspan="6">Nenhum item lançado.</td></tr> }
            </tbody>
            <tfoot class="border-t border-border bg-muted/50"><tr><td class="td font-semibold" colspan="4">Total da OS</td><td class="td text-right font-semibold tabular-nums">{{ money(total()) }}</td><td></td></tr></tfoot>
          </table>
        </div>
      </section>

      @if (canWrite()) {
        <form [formGroup]="form" (ngSubmit)="addItem()" class="card mt-4 grid gap-3 p-4 sm:grid-cols-6" novalidate>
          <ui-field label="Tipo" [control]="form.controls.kind"><select class="input" formControlName="kind">@for (k of kindOptions; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></ui-field>
          <div class="sm:col-span-2"><ui-field label="Descrição" [control]="form.controls.description"><input class="input" formControlName="description" /></ui-field></div>
          <ui-field label="Quantidade" [control]="form.controls.quantity"><input class="input" type="number" min="0.01" step="0.01" formControlName="quantity" /></ui-field>
          <ui-field label="Valor unitário" [control]="form.controls.unit_cost"><ui-currency-input formControlName="unit_cost" /></ui-field>
          <label class="block"><span class="label">Nota fiscal</span><input class="input pt-1.5" type="file" accept="application/pdf,image/*" (change)="onInvoice($event)" /></label>
          <div class="sm:col-span-6 sm:text-right"><button type="submit" class="btn-primary" [disabled]="busy()"><ui-icon name="plus" [size]="16" />Adicionar item</button></div>
        </form>
      }
    } @else if (loading()) {
      <div class="skeleton h-64"></div>
    } @else { <p class="py-16 text-center text-muted-foreground">Ordem de serviço não encontrada.</p> }
  `,
})
export class OrderDetailComponent {
  readonly id = input.required<string>();

  private readonly service = inject(WorkshopService);
  private readonly storage = inject(StorageService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  protected readonly o = signal<ServiceOrder | null>(null);
  protected readonly items = signal<ServiceItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly invoice = signal<File | null>(null);
  protected readonly kindOptions = SERVICE_ITEM_OPTIONS;
  protected readonly kindLabels = SERVICE_ITEM_LABELS;
  protected readonly statusOptions = OS_STATUS_OPTIONS;
  protected readonly canWrite = computed(() => this.auth.hasRole('admin', 'manager', 'mechanic'));
  protected readonly total = computed(() => this.items().reduce((s, i) => s + i.total, 0));

  protected readonly form = this.fb.nonNullable.group({
    kind: this.fb.nonNullable.control<ServiceItemKind>('part'),
    description: ['', Validators.required],
    quantity: this.fb.nonNullable.control(1, [Validators.required, Validators.min(0.01)]),
    unit_cost: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),
  });

  protected readonly money = formatCurrency;
  protected readonly date = formatDate;

  constructor() {
    effect(() => void this.load());
  }

  protected onInvoice(e: Event): void {
    this.invoice.set((e.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected async addItem(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.busy.set(true);
    const ok = await this.toast.attempt(this.service.addItem(this.id(), { ...v, description: v.description.trim() }, this.invoice() ?? undefined).then(() => true), 'Item adicionado.');
    this.busy.set(false);
    if (ok) {
      this.form.reset({ kind: v.kind, description: '', quantity: 1, unit_cost: 0 });
      this.invoice.set(null);
      await this.load();
    }
  }

  protected async removeItem(i: ServiceItem): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir item?', message: i.description, confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeItem(i).then(() => true))) await this.load();
  }

  protected async openInvoice(i: ServiceItem): Promise<void> {
    if (!i.invoice_path) return;
    const url = await this.toast.attempt(this.storage.signedUrl('documents', i.invoice_path));
    if (url) window.open(url, '_blank', 'noopener');
  }

  protected async setStatus(status: OsStatus): Promise<void> {
    if (await this.toast.attempt(this.service.updateOrder(this.id(), { status }).then(() => true), 'Situação atualizada.')) await this.load();
  }

  protected async remove(): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir ordem de serviço?', message: 'O custo agregado ao veículo também será removido.', confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeOrder(this.id()).then(() => true), 'OS excluída.')) await this.router.navigate(['/oficina']);
  }

  private async load(): Promise<void> {
    const id = this.id();
    const [o, items] = await Promise.all([this.toast.attempt(this.service.order(id)), this.service.items(id).catch(() => [] as ServiceItem[])]);
    this.o.set(o ?? null);
    this.items.set(items);
    this.loading.set(false);
  }
}
