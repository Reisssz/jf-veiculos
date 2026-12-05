import { ChangeDetectionStrategy, Component, ElementRef, effect, input, model, output, viewChild } from '@angular/core';
import { IconComponent } from './icon.component';

@Component({
  selector: 'ui-modal',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg (close)="onNativeClose()" (click)="onBackdrop($event)"
            class="m-auto w-full rounded-xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50"
            [class]="widthClass()" [attr.aria-labelledby]="'modal-title'">
      @if (open()) {
        <div class="flex max-h-[90vh] flex-col animate-in">
          <header class="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 id="modal-title" class="text-base font-semibold">{{ title() }}</h2>
            <button type="button" class="btn-icon" aria-label="Fechar" (click)="close()"><ui-icon name="x" /></button>
          </header>
          <div class="overflow-y-auto px-5 py-4"><ng-content /></div>
          <footer class="flex justify-end gap-2 border-t border-border px-5 py-3 empty:hidden"><ng-content select="[footer]" /></footer>
        </div>
      }
    </dialog>
  `,
})
export class ModalComponent {
  readonly open = model(false);
  readonly title = input('');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  readonly closed = output<void>();

  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const el = this.dlg().nativeElement;
      if (this.open() && !el.open) el.showModal();
      if (!this.open() && el.open) el.close();
    });
  }

  protected widthClass(): string {
    return { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-5xl' }[this.size()];
  }

  close(): void {
    this.open.set(false);
  }

  protected onNativeClose(): void {
    if (this.open()) this.open.set(false);
    this.closed.emit();
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dlg().nativeElement) this.close();
  }
}
