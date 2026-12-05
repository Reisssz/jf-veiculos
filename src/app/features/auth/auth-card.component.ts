import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../../shared/ui/icon.component';

@Component({
  selector: 'app-auth-card',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen items-center justify-center p-4">
      <main class="card animate-in w-full max-w-md p-6 shadow-sm sm:p-8">
        <div class="mb-6 flex items-center gap-3">
          <span class="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ui-icon name="car" [size]="22" /></span>
          <div>
            <p class="text-xs font-semibold tracking-widest text-primary uppercase">JF Veículos</p>
            <h1 class="text-lg font-semibold tracking-tight">{{ title() }}</h1>
            <p class="text-sm text-muted-foreground">{{ subtitle() }}</p>
          </div>
        </div>
        <ng-content />
      </main>
    </div>
  `,
})
export class AuthCardComponent {
  readonly title = input.required<string>();
  readonly subtitle = input('Gestão automotiva');
}
