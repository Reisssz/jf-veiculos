import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { passwordStrengthValidator } from '../../core/utils/validators';
import { FieldComponent } from '../../shared/ui/field.component';
import { AuthCardComponent } from './auth-card.component';

const passwordsMatch = (group: AbstractControl): ValidationErrors | null => {
  const confirm = group.get('confirm');
  const mismatch = group.get('password')?.value !== confirm?.value;
  if (confirm) {
    const { mismatch: _drop, ...rest } = confirm.errors ?? {};
    confirm.setErrors(mismatch ? { ...rest, mismatch: true } : Object.keys(rest).length ? rest : null);
  }
  return null;
};

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, AuthCardComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-card title="Criar conta" subtitle="Cadastre seu e-mail e senha de acesso">
      @if (result(); as r) {
        <div class="space-y-3 text-sm" role="status">
          <p class="font-medium">Conta criada!</p>
          <p class="text-muted-foreground">
            {{ r === 'confirm' ? 'Enviamos um e-mail de confirmação. Depois de confirmar, aguarde o administrador ativar seu acesso.' : 'Seu acesso será liberado assim que o administrador ativar sua conta.' }}
          </p>
          <a routerLink="/login" class="btn-primary w-full">Ir para o login</a>
        </div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-4" novalidate>
          <ui-field label="Seu nome" [control]="form.controls.fullName"><input class="input" formControlName="fullName" autocomplete="name" /></ui-field>
          <ui-field label="E-mail" [control]="form.controls.email"><input class="input" type="email" formControlName="email" autocomplete="email" /></ui-field>
          <ui-field label="Senha" [control]="form.controls.password"><input class="input" type="password" formControlName="password" autocomplete="new-password" /></ui-field>
          <ui-field label="Confirmar senha" [control]="form.controls.confirm"><input class="input" type="password" formControlName="confirm" autocomplete="new-password" /></ui-field>
          <button type="submit" class="btn-primary h-10 w-full" [disabled]="busy()">{{ busy() ? 'Criando...' : 'Criar conta' }}</button>
        </form>
        <p class="mt-6 text-center text-sm text-muted-foreground">Já tem conta? <a routerLink="/login" class="text-primary hover:underline">Entrar</a></p>
      }
    </app-auth-card>
  `,
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly busy = signal(false);
  protected readonly result = signal<'pending' | 'confirm' | null>(null);
  protected readonly form = this.fb.nonNullable.group(
    {
      fullName: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, passwordStrengthValidator]],
      confirm: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  protected async submit(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    const v = this.form.getRawValue();
    const outcome = await this.toast.attempt(
      this.auth.signUp({ email: v.email.trim(), password: v.password, fullName: v.fullName.trim() }),
    );
    this.busy.set(false);
    if (outcome === 'active') await this.router.navigateByUrl('/dashboard');
    else if (outcome) this.result.set(outcome);
  }
}
