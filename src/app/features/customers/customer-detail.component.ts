import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { INTERACTION_LABELS, INTERACTION_OPTIONS, LEAD_SOURCE_LABELS } from '../../core/models/labels';
import { Customer, CustomerInteraction, InteractionType, Negotiation } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatDate, formatDateTime, todayIso } from '../../core/utils/format';
import { BadgeComponent, StatusBadgeComponent } from '../../shared/ui/badge.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { CustomerFormComponent } from './customer-form.component';
import { CustomerService } from './customer.service';

@Component({
  selector: 'app-customer-detail',
  imports: [ReactiveFormsModule, RouterLink, StatusBadgeComponent, BadgeComponent, IconComponent, FieldComponent, DateInputComponent, CustomerFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (c(); as c) {
      <header class="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold tracking-tight">{{ c.name }}</h1>
          <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{{ c.person_type === 'company' ? 'CNPJ' : 'CPF' }} {{ c.document || '—' }}</span>
            @if (c.phone) { <span class="inline-flex items-center gap-1"><ui-icon name="phone" [size]="14" />{{ c.phone }}</span> }
            @if (c.email) { <span>{{ c.email }}</span> }
            <ui-badge>{{ sources[c.lead_source] }}</ui-badge>
          </p>
        </div>
        <div class="flex gap-2">
          <a routerLink="/negociacoes/nova" class="btn-primary"><ui-icon name="plus" [size]="16" />Nova negociação</a>
          <button type="button" class="btn-outline" (click)="formOpen.set(true)"><ui-icon name="edit" [size]="16" />Editar</button>
          @if (canDelete()) { <button type="button" class="btn-icon text-danger" aria-label="Excluir cliente" (click)="remove()"><ui-icon name="trash" /></button> }
        </div>
      </header>

      <div class="grid gap-4 lg:grid-cols-3">
        <section class="card p-4 lg:col-span-1">
          <h2 class="mb-3 text-sm font-semibold">Dados</h2>
          <dl class="space-y-2 text-sm">
            <div><dt class="text-xs text-muted-foreground">Endereço</dt><dd>{{ address() || '—' }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Cliente desde</dt><dd>{{ date(c.created_at) }}</dd></div>
            <div><dt class="text-xs text-muted-foreground">Total comprado</dt><dd class="font-semibold">{{ money(totalBought()) }}</dd></div>
            @if (c.notes) { <div><dt class="text-xs text-muted-foreground">Observações</dt><dd class="whitespace-pre-line">{{ c.notes }}</dd></div> }
          </dl>
        </section>

        <section class="card p-4 lg:col-span-2">
          <h2 class="mb-3 text-sm font-semibold">Histórico de compras e negociações</h2>
          <ul class="divide-y divide-border text-sm">
            @for (n of negotiations(); track n.id) {
              <li class="flex flex-wrap items-center justify-between gap-2 py-2">
                <a [routerLink]="['/negociacoes', n.id]" class="hover:underline">#{{ n.number }} · {{ n.vehicle?.brand }} {{ n.vehicle?.model }} {{ n.vehicle?.plate }}</a>
                <span class="flex items-center gap-2"><ui-status-badge kind="negotiation" [value]="n.status" /><span class="tabular-nums">{{ money(n.sale_price) }}</span></span>
              </li>
            } @empty { <li class="py-4 text-muted-foreground">Nenhuma negociação ainda.</li> }
          </ul>
        </section>

        <section class="card p-4 lg:col-span-3">
          <h2 class="mb-3 text-sm font-semibold">Interações e follow-ups</h2>
          <form [formGroup]="form" (ngSubmit)="addInteraction()" class="mb-4 grid gap-3 sm:grid-cols-6" novalidate>
            <ui-field label="Tipo" [control]="form.controls.type"><select class="input" formControlName="type">@for (o of types; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
            <div class="sm:col-span-3"><ui-field label="Descrição" [control]="form.controls.description"><input class="input" formControlName="description" /></ui-field></div>
            <ui-field label="Follow-up em" hint="Opcional" [control]="form.controls.due_date"><ui-date-input formControlName="due_date" /></ui-field>
            <div class="flex items-end"><button type="submit" class="btn-primary w-full">Registrar</button></div>
          </form>

          <ol class="space-y-3 border-l border-border pl-4">
            @for (i of interactions(); track i.id) {
              <li class="relative text-sm">
                <span class="absolute top-1.5 -left-[21px] size-2.5 rounded-full" [class]="i.due_date && !i.done ? 'bg-warning' : 'bg-primary'"></span>
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <p [class.line-through]="i.done"><strong>{{ labels[i.type] }}</strong> · {{ i.description }}</p>
                    <p class="text-xs text-muted-foreground">{{ dt(i.created_at) }}@if (i.due_date) { · follow-up {{ date(i.due_date) }} }</p>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    @if (i.due_date) {
                      <button type="button" class="btn-ghost h-8 px-2 text-xs" (click)="toggle(i)">{{ i.done ? 'Reabrir' : 'Concluir' }}</button>
                    }
                    <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir interação" (click)="removeInteraction(i)"><ui-icon name="trash" [size]="16" /></button>
                  </div>
                </div>
              </li>
            } @empty { <li class="text-sm text-muted-foreground">Nenhuma interação registrada.</li> }
          </ol>
        </section>
      </div>

      <app-customer-form [(open)]="formOpen" [customer]="c" (saved)="c$.set($event)" />
    } @else if (loading()) {
      <div class="skeleton h-64"></div>
    } @else { <p class="py-16 text-center text-muted-foreground">Cliente não encontrado.</p> }
  `,
})
export class CustomerDetailComponent {
  readonly id = input.required<string>();

  private readonly service = inject(CustomerService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  protected readonly c$ = signal<Customer | null>(null);
  protected readonly c = this.c$.asReadonly();
  protected readonly negotiations = signal<Negotiation[]>([]);
  protected readonly interactions = signal<CustomerInteraction[]>([]);
  protected readonly loading = signal(true);
  protected readonly formOpen = signal(false);

  protected readonly types = INTERACTION_OPTIONS;
  protected readonly labels = INTERACTION_LABELS;
  protected readonly sources = LEAD_SOURCE_LABELS;
  protected readonly canDelete = computed(() => this.auth.hasRole('admin', 'manager'));
  protected readonly totalBought = computed(() => this.negotiations().filter((n) => n.status === 'won').reduce((s, n) => s + n.sale_price, 0));
  protected readonly address = computed(() => {
    const c = this.c$();
    return c ? [c.street && `${c.street}${c.street_number ? ', ' + c.street_number : ''}`, c.district, c.city && `${c.city}${c.state ? '/' + c.state : ''}`, c.zip_code].filter(Boolean).join(' · ') : '';
  });

  protected readonly form = this.fb.nonNullable.group({
    type: this.fb.nonNullable.control<InteractionType>('call'),
    description: ['', [Validators.required, Validators.maxLength(300)]],
    due_date: this.fb.control<string | null>(null),
  });

  protected readonly money = formatCurrency;
  protected readonly date = formatDate;
  protected readonly dt = formatDateTime;

  constructor() {
    effect(() => void this.load());
  }

  protected async addInteraction(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const due = v.due_date;
    if (due && due < todayIso()) return void this.toast.error('A data de follow-up não pode estar no passado.');
    if (await this.toast.attempt(this.service.addInteraction(this.id(), { type: v.type, description: v.description.trim(), due_date: due }).then(() => true), 'Interação registrada.')) {
      this.form.reset({ type: v.type, description: '', due_date: null });
      this.interactions.set(await this.service.interactions(this.id()));
    }
  }

  protected async toggle(i: CustomerInteraction): Promise<void> {
    if (await this.toast.attempt(this.service.toggleDone(i.id, !i.done).then(() => true))) this.interactions.set(await this.service.interactions(this.id()));
  }

  protected async removeInteraction(i: CustomerInteraction): Promise<void> {
    if (await this.toast.attempt(this.service.removeInteraction(i.id).then(() => true))) this.interactions.set(await this.service.interactions(this.id()));
  }

  protected async remove(): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir cliente?', message: 'Clientes com negociações não podem ser excluídos.', confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.remove(this.id()).then(() => true), 'Cliente excluído.')) await this.router.navigate(['/clientes']);
  }

  private async load(): Promise<void> {
    const id = this.id();
    const c = await this.toast.attempt(this.service.get(id));
    this.c$.set(c ?? null);
    this.loading.set(false);
    if (!c) return;
    const [negotiations, interactions] = await Promise.all([this.service.negotiations(id).catch(() => []), this.service.interactions(id).catch(() => [])]);
    this.negotiations.set(negotiations);
    this.interactions.set(interactions);
  }
}
