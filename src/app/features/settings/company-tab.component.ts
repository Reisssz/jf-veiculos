import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { maskCnpj, maskPhone } from '../../core/utils/format';
import { cnpjValidator } from '../../core/utils/validators';
import { FieldComponent } from '../../shared/ui/field.component';
import { FileUploadComponent } from '../../shared/ui/file-upload.component';
import { SettingsService } from './settings.service';

@Component({
  selector: 'app-company-tab',
  imports: [ReactiveFormsModule, FieldComponent, FileUploadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid gap-4 lg:grid-cols-3">
      <form [formGroup]="form" (ngSubmit)="save()" class="card space-y-4 p-4 lg:col-span-2" novalidate>
        <h2 class="text-sm font-semibold">Dados da empresa</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <ui-field label="Nome fantasia" [control]="form.controls.name"><input class="input" formControlName="name" /></ui-field>
          <ui-field label="Razão social" [control]="form.controls.legal_name"><input class="input" formControlName="legal_name" /></ui-field>
          <ui-field label="CNPJ" [control]="form.controls.cnpj"><input class="input" formControlName="cnpj" inputmode="numeric" (input)="maskCnpjField()" /></ui-field>
          <ui-field label="Telefone" [control]="form.controls.phone"><input class="input" formControlName="phone" (input)="maskPhoneField()" /></ui-field>
          <ui-field label="E-mail" [control]="form.controls.email"><input class="input" type="email" formControlName="email" /></ui-field>
          <ui-field label="Endereço" [control]="form.controls.address"><input class="input" formControlName="address" /></ui-field>
          <ui-field label="Cidade" [control]="form.controls.city"><input class="input" formControlName="city" /></ui-field>
          <ui-field label="UF" [control]="form.controls.state"><input class="input uppercase" maxlength="2" formControlName="state" /></ui-field>
        </div>
        <h2 class="pt-2 text-sm font-semibold">Regras de negócio</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <ui-field label="Comissão padrão (%)" hint="Usada quando o vendedor não tem percentual próprio" [control]="form.controls.default_commission_pct"><input class="input" type="number" step="0.1" min="0" max="100" formControlName="default_commission_pct" /></ui-field>
          <ui-field label="Impostos sobre a venda (%)" hint="Lançado como custo do veículo na venda" [control]="form.controls.tax_pct"><input class="input" type="number" step="0.1" min="0" max="100" formControlName="tax_pct" /></ui-field>
          <ui-field label="Alerta de estoque parado (dias)" [control]="form.controls.stale_stock_days"><input class="input" type="number" min="1" formControlName="stale_stock_days" /></ui-field>
          <ui-field label="Alerta de documentação (dias antes)" [control]="form.controls.document_alert_days"><input class="input" type="number" min="1" formControlName="document_alert_days" /></ui-field>
        </div>
        @if (isAdmin()) {
          <div class="text-right"><button type="submit" class="btn-primary">Salvar alterações</button></div>
        } @else { <p class="text-xs text-muted-foreground">Apenas administradores podem alterar os dados da empresa.</p> }
      </form>

      <section class="card space-y-3 p-4">
        <h2 class="text-sm font-semibold">Logo para relatórios</h2>
        @if (auth.company()?.logo_url; as logo) { <img [src]="logo" alt="Logo da empresa" class="max-h-24 rounded-md border border-border bg-white p-2" /> }
        @else { <p class="text-sm text-muted-foreground">Nenhuma logo enviada.</p> }
        @if (isAdmin()) { <ui-file-upload [multiple]="false" accept="image/png,image/jpeg" [maxSizeMb]="2" label="Enviar logo" hint="PNG ou JPG, até 2 MB" icon="image" (filesSelected)="uploadLogo($event[0])" /> }
      </section>
    </div>
  `,
})
export class CompanyTabComponent {
  protected readonly auth = inject(AuthService);
  private readonly service = inject(SettingsService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  protected readonly isAdmin = computed(() => this.auth.hasRole('admin'));
  protected readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    legal_name: [''],
    cnpj: ['', cnpjValidator],
    phone: [''],
    email: ['', Validators.email],
    address: [''],
    city: [''],
    state: [''],
    default_commission_pct: this.fb.nonNullable.control(2, [Validators.min(0), Validators.max(100)]),
    tax_pct: this.fb.nonNullable.control(0, [Validators.min(0), Validators.max(100)]),
    stale_stock_days: this.fb.nonNullable.control(60, Validators.min(1)),
    document_alert_days: this.fb.nonNullable.control(30, Validators.min(1)),
  });

  constructor() {
    effect(() => {
      const c = this.auth.company();
      if (!c) return;
      this.form.reset({
        name: c.name, legal_name: c.legal_name ?? '', cnpj: c.cnpj ?? '', phone: c.phone ?? '', email: c.email ?? '', address: c.address ?? '', city: c.city ?? '', state: c.state ?? '',
        default_commission_pct: c.default_commission_pct, tax_pct: c.tax_pct, stale_stock_days: c.stale_stock_days, document_alert_days: c.document_alert_days,
      });
      if (!this.isAdmin()) this.form.disable({ emitEvent: false });
    });
  }

  protected maskCnpjField(): void {
    const c = this.form.controls.cnpj;
    c.setValue(maskCnpj(c.value), { emitEvent: false });
  }

  protected maskPhoneField(): void {
    const c = this.form.controls.phone;
    c.setValue(maskPhone(c.value), { emitEvent: false });
  }

  protected async save(): Promise<void> {
    const id = this.auth.companyId();
    if (!id || !this.isAdmin()) return;
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const empty = (s: string) => s.trim() || null;
    const ok = await this.toast.attempt(this.service.updateCompany(id, {
      name: v.name.trim(), legal_name: empty(v.legal_name), cnpj: empty(v.cnpj), phone: empty(v.phone), email: empty(v.email), address: empty(v.address), city: empty(v.city),
      state: empty(v.state)?.toUpperCase() ?? null, default_commission_pct: v.default_commission_pct, tax_pct: v.tax_pct, stale_stock_days: v.stale_stock_days, document_alert_days: v.document_alert_days,
    }).then(() => true), 'Dados salvos.');
    if (ok) await this.auth.refreshCompany();
  }

  protected async uploadLogo(file: File | undefined): Promise<void> {
    const id = this.auth.companyId();
    if (!file || !id) return;
    if (await this.toast.attempt(this.service.updateLogo(id, file).then(() => true), 'Logo atualizada.')) await this.auth.refreshCompany();
  }
}
