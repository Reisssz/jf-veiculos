import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LEAD_SOURCE_OPTIONS } from '../../core/models/labels';
import { Customer, LeadSource, PersonType } from '../../core/models/models';
import { ToastService } from '../../core/services/toast.service';
import { maskCep, maskDocument, maskPhone } from '../../core/utils/format';
import { documentValidator } from '../../core/utils/validators';
import { FieldComponent } from '../../shared/ui/field.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { CustomerService } from './customer.service';

const STATES = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

@Component({
  selector: 'app-customer-form',
  imports: [ReactiveFormsModule, ModalComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-modal [(open)]="open" [title]="customer() ? 'Editar cliente' : 'Novo cliente'" size="lg">
      <form [formGroup]="form" class="grid gap-3 sm:grid-cols-6" novalidate>
        <div class="sm:col-span-2"><ui-field label="Tipo de pessoa" [control]="form.controls.person_type">
          <select class="input" formControlName="person_type" (change)="onTypeChange()"><option value="individual">Pessoa física</option><option value="company">Pessoa jurídica</option></select></ui-field></div>
        <div class="sm:col-span-4"><ui-field [label]="form.controls.person_type.value === 'company' ? 'Razão social' : 'Nome completo'" [control]="form.controls.name"><input class="input" formControlName="name" autocomplete="off" /></ui-field></div>
        <div class="sm:col-span-2"><ui-field [label]="form.controls.person_type.value === 'company' ? 'CNPJ' : 'CPF'" [control]="form.controls.document">
          <input class="input" formControlName="document" inputmode="numeric" (input)="onDocInput()" autocomplete="off" /></ui-field></div>
        <div class="sm:col-span-2"><ui-field label="E-mail" [control]="form.controls.email"><input class="input" type="email" formControlName="email" /></ui-field></div>
        <div class="sm:col-span-2"><ui-field label="Telefone" [control]="form.controls.phone"><input class="input" formControlName="phone" inputmode="tel" (input)="onPhoneInput()" /></ui-field></div>
        <div class="sm:col-span-2"><ui-field label="CEP" [control]="form.controls.zip_code"><input class="input" formControlName="zip_code" inputmode="numeric" (input)="onCepInput()" /></ui-field></div>
        <div class="sm:col-span-3"><ui-field label="Rua" [control]="form.controls.street"><input class="input" formControlName="street" /></ui-field></div>
        <div class="sm:col-span-1"><ui-field label="Nº" [control]="form.controls.street_number"><input class="input" formControlName="street_number" /></ui-field></div>
        <div class="sm:col-span-2"><ui-field label="Bairro" [control]="form.controls.district"><input class="input" formControlName="district" /></ui-field></div>
        <div class="sm:col-span-3"><ui-field label="Cidade" [control]="form.controls.city"><input class="input" formControlName="city" /></ui-field></div>
        <div class="sm:col-span-1"><ui-field label="UF" [control]="form.controls.state"><select class="input" formControlName="state"><option value="">—</option>@for (s of states; track s) { <option [value]="s">{{ s }}</option> }</select></ui-field></div>
        <div class="sm:col-span-2"><ui-field label="Origem do lead" [control]="form.controls.lead_source"><select class="input" formControlName="lead_source">@for (o of sources; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field></div>
        <div class="sm:col-span-6"><ui-field label="Observações" [control]="form.controls.notes"><textarea class="input" rows="2" formControlName="notes"></textarea></ui-field></div>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="open.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="save()">{{ busy() ? 'Salvando...' : 'Salvar' }}</button>
      </ng-container>
    </ui-modal>
  `,
})
export class CustomerFormComponent {
  readonly open = model(false);
  readonly customer = input<Customer | null>(null);
  readonly saved = output<Customer>();

  private readonly fb = inject(FormBuilder);
  private readonly service = inject(CustomerService);
  private readonly toast = inject(ToastService);

  protected readonly states = STATES;
  protected readonly sources = LEAD_SOURCE_OPTIONS;
  protected readonly busy = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    person_type: this.fb.nonNullable.control<PersonType>('individual'),
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(120)]],
    document: ['', (control: AbstractControl) => documentValidator(() => control.parent?.get('person_type')?.value ?? 'individual')(control)],
    email: ['', Validators.email],
    phone: [''],
    zip_code: [''],
    street: [''],
    street_number: [''],
    district: [''],
    city: [''],
    state: [''],
    lead_source: this.fb.nonNullable.control<LeadSource>('walk_in'),
    notes: [''],
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const c = this.customer();
      untracked(() => {
        this.form.reset({
          person_type: c?.person_type ?? 'individual', name: c?.name ?? '', document: c?.document ?? '', email: c?.email ?? '', phone: c?.phone ?? '',
          zip_code: c?.zip_code ?? '', street: c?.street ?? '', street_number: c?.street_number ?? '', district: c?.district ?? '', city: c?.city ?? '',
          state: c?.state ?? '', lead_source: c?.lead_source ?? 'walk_in', notes: c?.notes ?? '',
        });
      });
    });
  }

  protected onTypeChange(): void {
    const c = this.form.controls.document;
    c.setValue(maskDocument(c.value, this.form.controls.person_type.value));
    c.updateValueAndValidity();
  }

  protected onDocInput(): void {
    const c = this.form.controls.document;
    c.setValue(maskDocument(c.value, this.form.controls.person_type.value), { emitEvent: false });
  }

  protected onPhoneInput(): void {
    const c = this.form.controls.phone;
    c.setValue(maskPhone(c.value), { emitEvent: false });
  }

  protected onCepInput(): void {
    const c = this.form.controls.zip_code;
    c.setValue(maskCep(c.value), { emitEvent: false });
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const empty = (s: string) => s.trim() || null;
    this.busy.set(true);
    const result = await this.toast.attempt(this.service.save(this.customer()?.id ?? null, {
      person_type: v.person_type, name: v.name.trim(), document: empty(v.document), email: empty(v.email), phone: empty(v.phone), zip_code: empty(v.zip_code),
      street: empty(v.street), street_number: empty(v.street_number), district: empty(v.district), city: empty(v.city), state: empty(v.state),
      lead_source: v.lead_source, notes: empty(v.notes),
    }), 'Cliente salvo.');
    this.busy.set(false);
    if (result) {
      this.open.set(false);
      this.saved.emit(result);
    }
  }
}
