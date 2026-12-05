import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { FieldComponent } from '../../shared/ui/field.component';
import { AuthCardComponent } from './auth-card.component';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthCardComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-card title="Recuperar senha" subtitle="Enviaremos um link para o seu e-mail">
      @if (sent()) {
        <p class="text-sm text-muted-foreground" role="status">Se o e-mail estiver cadastrado, você receberá as instruções em instantes.</p>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-4" novalidate>
          <ui-field label="E-mail" [control]="form.controls.email"><input class="input" type="email" formControlName="email" autocomplete="email" /></ui-field>
          <button type="submit" class="btn-primary h-10 w-full" [disabled]="busy()">Enviar link</button>
        </form>
      }
      <p class="mt-6 text-center text-sm"><a routerLink="/login" class="text-primary hover:underline">Voltar ao login</a></p>
    </app-auth-card>
  `,
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({ email: ['', [Validators.required, Validators.email]] });

  protected async submit(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    await this.toast.attempt(this.auth.sendPasswordReset(this.form.getRawValue().email.trim()));
    this.busy.set(false);
    this.sent.set(true);
  }
}
