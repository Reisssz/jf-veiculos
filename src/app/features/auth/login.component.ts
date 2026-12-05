import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { FieldComponent } from '../../shared/ui/field.component';
import { AuthCardComponent } from './auth-card.component';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, AuthCardComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-card title="Entrar" subtitle="Acesse o painel da sua revenda">
      <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-4" novalidate>
        <ui-field label="E-mail" [control]="form.controls.email">
          <input class="input" type="email" formControlName="email" autocomplete="email" />
        </ui-field>
        <ui-field label="Senha" [control]="form.controls.password">
          <input class="input" type="password" formControlName="password" autocomplete="current-password" />
        </ui-field>
        <div class="text-right"><a routerLink="/recuperar-senha" class="text-sm text-primary hover:underline">Esqueci minha senha</a></div>
        <button type="submit" class="btn-primary h-10 w-full" [disabled]="busy()">{{ busy() ? 'Entrando...' : 'Entrar' }}</button>
        @if (googleEnabled) {
          <button type="button" class="btn-outline h-10 w-full" (click)="google()">Entrar com Google</button>
        }
      </form>
      <p class="mt-6 text-center text-sm text-muted-foreground">Não tem conta? <a routerLink="/cadastro" class="text-primary hover:underline">Cadastre sua revenda</a></p>
    </app-auth-card>
  `,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  protected readonly googleEnabled = environment.enableGoogleLogin;
  protected readonly busy = signal(false);
  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    const { email, password } = this.form.getRawValue();
    const ok = await this.toast.attempt(this.auth.signIn(email.trim(), password).then(() => true));
    this.busy.set(false);
    if (ok) {
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      await this.router.navigateByUrl(returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/dashboard');
    }
  }

  protected google(): void {
    void this.toast.attempt(this.auth.signInWithGoogle());
  }
}
