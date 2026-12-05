import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ROLE_LABELS, ROLE_OPTIONS } from '../../core/models/labels';
import { AppRole, Profile } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { SettingsService } from './settings.service';

@Component({
  selector: 'app-users-tab',
  imports: [ReactiveFormsModule, ModalComponent, FieldComponent, BadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex items-center justify-between">
      <p class="text-sm text-muted-foreground">{{ users().length }} usuário(s) na empresa</p>
      @if (isAdmin()) { <button type="button" class="btn-primary" (click)="inviteOpen.set(true)"><ui-icon name="plus" [size]="16" />Convidar usuário</button> }
    </div>

    <div class="card overflow-x-auto">
      <table class="w-full min-w-max text-left">
        <caption class="sr-only">Usuários e permissões</caption>
        <thead class="border-b border-border bg-muted/50"><tr><th class="th" scope="col">Nome</th><th class="th" scope="col">Perfil de acesso</th><th class="th" scope="col">Comissão %</th><th class="th" scope="col">Situação</th></tr></thead>
        <tbody class="divide-y divide-border">
          @for (u of users(); track u.id) {
            <tr>
              <td class="td font-medium">{{ u.full_name }}@if (u.id === me()) { <span class="ml-1 text-xs text-muted-foreground">(você)</span> }</td>
              <td class="td">
                @if (isAdmin() && u.id !== me()) {
                  <select class="input w-40" [value]="u.role" [attr.aria-label]="'Perfil de ' + u.full_name" (change)="changeRole(u, $event)">@for (o of roles; track o.value) { <option [value]="o.value" [selected]="o.value === u.role">{{ o.label }}</option> }</select>
                } @else { {{ roleLabels[u.role] }} }
              </td>
              <td class="td">
                @if (isAdmin()) { <input class="input w-24" type="number" min="0" max="100" step="0.1" [value]="u.commission_pct ?? ''" placeholder="padrão" [attr.aria-label]="'Comissão de ' + u.full_name" (change)="changeCommission(u, $event)" /> }
                @else { {{ u.commission_pct ?? 'padrão' }} }
              </td>
              <td class="td">
                @if (isAdmin() && u.id !== me()) {
                  <button type="button" class="btn-ghost h-8 px-2" (click)="toggleActive(u)"><ui-badge [tone]="u.active ? 'success' : 'neutral'">{{ u.active ? 'Ativo' : 'Inativo' }}</ui-badge></button>
                } @else { <ui-badge [tone]="u.active ? 'success' : 'neutral'">{{ u.active ? 'Ativo' : 'Inativo' }}</ui-badge> }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <section class="card mt-4 p-4 text-sm">
      <h2 class="mb-2 font-semibold">Permissões por perfil</h2>
      <ul class="grid gap-1 text-muted-foreground sm:grid-cols-2">
        <li><strong class="text-foreground">Administrador:</strong> acesso total, usuários e empresa.</li>
        <li><strong class="text-foreground">Gerente:</strong> estoque, financeiro, negociações, relatórios e auditoria.</li>
        <li><strong class="text-foreground">Vendedor:</strong> estoque, clientes e suas próprias negociações.</li>
        <li><strong class="text-foreground">Financeiro:</strong> contas, fluxo de caixa, DRE e relatórios.</li>
        <li><strong class="text-foreground">Mecânico:</strong> oficina, fotos e avarias dos veículos.</li>
      </ul>
    </section>

    <ui-modal [(open)]="inviteOpen" title="Convidar usuário" size="sm">
      <form [formGroup]="form" class="space-y-3" novalidate>
        <ui-field label="Nome" [control]="form.controls.full_name"><input class="input" formControlName="full_name" /></ui-field>
        <ui-field label="E-mail" [control]="form.controls.email"><input class="input" type="email" formControlName="email" /></ui-field>
        <ui-field label="Perfil" [control]="form.controls.role"><select class="input" formControlName="role">@for (o of roles; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
        <p class="text-xs text-muted-foreground">O usuário recebe um e-mail para definir a própria senha.</p>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="inviteOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="invite()">{{ busy() ? 'Enviando...' : 'Enviar convite' }}</button>
      </ng-container>
    </ui-modal>
  `,
})
export class UsersTabComponent {
  private readonly service = inject(SettingsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  protected readonly roles = ROLE_OPTIONS;
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly users = signal<Profile[]>([]);
  protected readonly inviteOpen = signal(false);
  protected readonly busy = signal(false);
  protected readonly isAdmin = computed(() => this.auth.hasRole('admin'));
  protected readonly me = computed(() => this.auth.profile()?.id);

  protected readonly form = this.fb.nonNullable.group({
    full_name: ['', [Validators.required, Validators.minLength(3)]],
    email: ['', [Validators.required, Validators.email]],
    role: this.fb.nonNullable.control<AppRole>('seller'),
  });

  constructor() {
    void this.load();
  }

  protected async changeRole(u: Profile, e: Event): Promise<void> {
    const role = (e.target as HTMLSelectElement).value as AppRole;
    if (await this.toast.attempt(this.service.updateUser(u.id, { role }).then(() => true), 'Perfil atualizado.')) await this.load();
  }

  protected async changeCommission(u: Profile, e: Event): Promise<void> {
    const raw = (e.target as HTMLInputElement).value;
    const pct = raw === '' ? null : Number(raw);
    if (pct !== null && (Number.isNaN(pct) || pct < 0 || pct > 100)) return void this.toast.error('Informe um percentual entre 0 e 100.');
    if (await this.toast.attempt(this.service.updateUser(u.id, { commission_pct: pct }).then(() => true), 'Comissão atualizada.')) await this.load();
  }

  protected async toggleActive(u: Profile): Promise<void> {
    if (await this.toast.attempt(this.service.updateUser(u.id, { active: !u.active }).then(() => true))) await this.load();
  }

  protected async invite(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    const v = this.form.getRawValue();
    const ok = await this.toast.attempt(this.service.inviteUser({ email: v.email.trim(), full_name: v.full_name.trim(), role: v.role }).then(() => true), 'Convite enviado.');
    this.busy.set(false);
    if (ok) {
      this.inviteOpen.set(false);
      this.form.reset({ full_name: '', email: '', role: 'seller' });
      await this.load();
    }
  }

  private async load(): Promise<void> {
    const users = await this.toast.attempt(this.service.users());
    if (users) this.users.set(users);
  }
}
