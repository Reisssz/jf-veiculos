import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { VehiclePhoto } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { FileUploadComponent } from '../../shared/ui/file-upload.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { EmptyStateComponent } from '../../shared/ui/page-header.component';
import { VehicleService } from './vehicle.service';

@Component({
  selector: 'app-vehicle-photos-tab',
  imports: [FileUploadComponent, IconComponent, ModalComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (canEdit()) {
      <ui-file-upload accept="image/*" [busy]="busy()" label="Adicionar fotos do veículo" hint="JPG, PNG ou WEBP · comprimidas automaticamente" icon="camera" (filesSelected)="upload($event)" />
    }
    @if (photos().length) {
      <ul class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        @for (p of photos(); track p.id) {
          <li class="group relative overflow-hidden rounded-lg border border-border bg-muted">
            <button type="button" class="block aspect-[4/3] w-full" (click)="show(p)" aria-label="Ampliar foto">
              @if (urls().get(p.thumb_path); as src) { <img [src]="src" alt="Foto do veículo" class="size-full object-cover" loading="lazy" /> }
            </button>
            @if (p.is_cover) { <span class="absolute top-2 left-2 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Capa</span> }
            @if (canEdit()) {
              <div class="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/60 p-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                @if (!p.is_cover) { <button type="button" class="btn-icon size-8 bg-card" aria-label="Definir como capa" (click)="cover(p)"><ui-icon name="check" [size]="16" /></button> }
                <button type="button" class="btn-icon size-8 bg-card text-danger" aria-label="Excluir foto" (click)="remove(p)"><ui-icon name="trash" [size]="16" /></button>
              </div>
            }
          </li>
        }
      </ul>
    } @else {
      <ui-empty-state icon="image" title="Nenhuma foto cadastrada" description="Envie fotos para destacar o veículo no estoque." />
    }

    <ui-modal [(open)]="lightboxOpen" title="Foto" size="xl">
      @if (lightboxUrl()) { <img [src]="lightboxUrl()" alt="Foto ampliada do veículo" class="mx-auto max-h-[70vh] rounded-lg" /> }
    </ui-modal>
  `,
})
export class VehiclePhotosTabComponent {
  readonly vehicleId = input.required<string>();
  readonly canEdit = input(true);
  readonly changed = output<void>();

  private readonly service = inject(VehicleService);
  private readonly storage = inject(StorageService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly photos = signal<VehiclePhoto[]>([]);
  protected readonly urls = signal<Map<string, string>>(new Map());
  protected readonly busy = signal(false);
  protected readonly lightboxOpen = signal(false);
  protected readonly lightboxUrl = signal('');

  constructor() {
    effect(() => void this.load(this.vehicleId()));
  }

  protected async upload(files: File[]): Promise<void> {
    this.busy.set(true);
    await this.toast.attempt(this.service.addPhotos(this.vehicleId(), files, this.photos().length), `${files.length} foto(s) enviada(s).`);
    this.busy.set(false);
    await this.load(this.vehicleId());
    this.changed.emit();
  }

  protected async show(p: VehiclePhoto): Promise<void> {
    const url = await this.toast.attempt(this.storage.signedUrl('vehicle-media', p.storage_path));
    if (!url) return;
    this.lightboxUrl.set(url);
    this.lightboxOpen.set(true);
  }

  protected async cover(p: VehiclePhoto): Promise<void> {
    await this.toast.attempt(this.service.setCover(this.vehicleId(), p.id), 'Capa atualizada.');
    await this.load(this.vehicleId());
    this.changed.emit();
  }

  protected async remove(p: VehiclePhoto): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir foto?', message: 'Esta ação não pode ser desfeita.', confirmLabel: 'Excluir', danger: true }))) return;
    await this.toast.attempt(this.service.removePhoto(p), 'Foto excluída.');
    await this.load(this.vehicleId());
    this.changed.emit();
  }

  private async load(id: string): Promise<void> {
    const photos = await this.toast.attempt(this.service.photos(id));
    if (!photos) return;
    this.photos.set(photos);
    const urls = await this.storage.signedUrls('vehicle-media', photos.map((p) => p.thumb_path)).catch(() => new Map<string, string>());
    this.urls.set(urls);
  }
}
