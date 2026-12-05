import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { passwordStrengthValidator } from '../../core/utils/validators';
import { FieldComponent } from '../../shared/ui/field.component';
import { AuthCardComponent } from './auth-card.component';

/** Reached from the recovery e-mail link: Supabase has already created a session from the URL. */
@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, AuthCardComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-card title="Nova senha" subtitle="Defina uma nova senha de acesso">
      <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-4" novalidate>
        <ui-field label="Nova senha" [control]="form.controls.password"><input class="input" type="password" formControlName="password" autocomplete="new-password" /></ui-field>
        <button type="submit" class="btn-primary h-10 w-full" [disabled]="busy()">Salvar senha</button>
      </form>
    </app-auth-card>
  `,
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly busy = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({ password: ['', [Validators.required, passwordStrengthValidator]] });

  protected async submit(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    const ok = await this.toast.attempt(this.auth.updatePassword(this.form.getRawValue().password).then(() => true), 'Senha atualizada.');
    this.busy.set(false);
    if (ok) await this.router.navigateByUrl('/dashboard');
  }
}
