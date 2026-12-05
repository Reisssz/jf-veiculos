import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { IconComponent } from './icon.component';

@Component({
  selector: 'ui-file-upload',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm transition-colors focus-within:outline-2 focus-within:outline-primary"
           [class]="dragging() ? 'border-primary bg-accent' : 'border-border hover:bg-muted/50'"
           (dragover)="$event.preventDefault(); dragging.set(true)" (dragleave)="dragging.set(false)" (drop)="onDrop($event)">
      <ui-icon [name]="icon()" [size]="22" />
      <span class="font-medium">{{ busy() ? 'Enviando...' : label() }}</span>
      <span class="text-xs text-muted-foreground">{{ hint() }}</span>
      <input class="sr-only" type="file" [accept]="accept()" [multiple]="multiple()" [disabled]="busy()" (change)="onPick($event)" />
    </label>
    @if (error()) { <p class="mt-1 text-xs text-danger" role="alert">{{ error() }}</p> }
  `,
})
export class FileUploadComponent {
  readonly accept = input('image/*');
  readonly multiple = input(true);
  readonly maxSizeMb = input(10);
  readonly label = input('Arraste arquivos ou clique para selecionar');
  readonly hint = input('');
  readonly icon = input('upload');
  readonly busy = input(false);
  readonly filesSelected = output<File[]>();

  protected readonly dragging = signal(false);
  protected readonly error = signal('');

  protected onPick(event: Event): void {
    const el = event.target as HTMLInputElement;
    this.emit(Array.from(el.files ?? []));
    el.value = '';
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.emit(Array.from(event.dataTransfer?.files ?? []));
  }

  private emit(files: File[]): void {
    const limit = this.maxSizeMb() * 1024 * 1024;
    const accepted = this.accept().split(',').map((a) => a.trim());
    const valid = files.filter((f) => f.size <= limit && this.matches(f, accepted));
    this.error.set(valid.length < files.length ? `Alguns arquivos foram ignorados (máx. ${this.maxSizeMb()} MB, tipos: ${this.accept()}).` : '');
    if (valid.length) this.filesSelected.emit(this.multiple() ? valid : valid.slice(0, 1));
  }

  private matches(file: File, accepted: string[]): boolean {
    return accepted.some((a) =>
      a === '*/*' || (a.endsWith('/*') && file.type.startsWith(a.slice(0, -1))) || a === file.type || (a.startsWith('.') && file.name.toLowerCase().endsWith(a)),
    );
  }
}
