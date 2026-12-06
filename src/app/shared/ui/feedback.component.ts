import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { IconComponent } from './icon.component';

@Component({
  selector: 'ui-toast-container',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="no-print pointer-events-none fixed right-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] left-3 z-[100] flex flex-col gap-2 sm:left-auto sm:w-full sm:max-w-sm lg:bottom-4" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="pointer-events-auto animate-in flex items-start gap-3 rounded-lg border bg-card px-4 py-3 text-sm shadow-lg"
             [class]="t.kind === 'error' ? 'border-danger' : t.kind === 'success' ? 'border-success' : 'border-border'"
             [attr.role]="t.kind === 'error' ? 'alert' : 'status'">
          <span [class]="t.kind === 'error' ? 'text-danger' : t.kind === 'success' ? 'text-success' : 'text-primary'">
            <ui-icon [name]="t.kind === 'error' ? 'alert' : t.kind === 'success' ? 'check' : 'bell'" />
          </span>
          <p class="flex-1">{{ t.message }}</p>
          <button type="button" class="text-muted-foreground" aria-label="Dispensar" (click)="toast.dismiss(t.id)"><ui-icon name="x" [size]="16" /></button>
        </div>
      }
    </div>
  `,
})
export class ToastContainerComponent {
  protected readonly toast = inject(ToastService);
}

@Component({
  selector: 'ui-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (svc.state(); as s) {
      <div class="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" (click)="svc.answer(false)">
        <div class="animate-in w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-xl" role="alertdialog" aria-modal="true"
             aria-labelledby="confirm-title" (click)="$event.stopPropagation()" (keydown.escape)="svc.answer(false)">
          <h2 id="confirm-title" class="text-base font-semibold">{{ s.title }}</h2>
          @if (s.message) { <p class="mt-1.5 text-sm text-muted-foreground">{{ s.message }}</p> }
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="btn-outline" (click)="svc.answer(false)">Cancelar</button>
            <button type="button" [class]="s.danger ? 'btn-danger' : 'btn-primary'" (click)="svc.answer(true)">
              {{ s.confirmLabel ?? 'Confirmar' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  protected readonly svc = inject(ConfirmService);

  constructor() {
    effect(() => {
      if (this.svc.state()) setTimeout(() => document.getElementById('confirm-title')?.parentElement?.querySelector<HTMLButtonElement>('button:last-of-type')?.focus());
    });
  }
}
