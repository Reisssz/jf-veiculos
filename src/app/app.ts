import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SupabaseService } from './core/services/supabase.service';
import { ConfirmDialogComponent, ToastContainerComponent } from './shared/ui';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastContainerComponent, ConfirmDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!supabase.isConfigured) {
      <div class="bg-warning/15 px-4 py-2 text-center text-sm text-warning" role="alert">
        Configure <code>src/environments/environment.ts</code> com a URL e a chave anon do seu projeto Supabase.
      </div>
    }
    <router-outlet />
    <ui-toast-container />
    <ui-confirm-dialog />
  `,
})
export class App {
  protected readonly supabase = inject(SupabaseService);
}
