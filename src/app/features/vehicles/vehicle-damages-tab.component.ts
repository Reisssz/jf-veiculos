import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { SEVERITY_LABELS } from '../../core/models/labels';
import { VehicleDamage, VehiclePhoto } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency } from '../../core/utils/format';
import { StatusBadgeComponent } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { EmptyStateComponent } from '../../shared/ui/page-header.component';
import { DamageEditorComponent, DamageImage } from './damage-editor.component';
import { VehicleService } from './vehicle.service';

interface Group {
  image: DamageImage;
  damages: VehicleDamage[];
}

const MARKER_COLORS: Record<string, string> = { minor: '#d97706', moderate: '#ea580c', severe: '#dc2626' };

@Component({
  selector: 'app-vehicle-damages-tab',
  imports: [IconComponent, StatusBadgeComponent, EmptyStateComponent, DamageEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm text-muted-foreground">
        {{ damages().length }} avaria(s) · reparo estimado: <strong class="text-foreground">{{ money(totalEstimate()) }}</strong>
      </p>
      @if (canEdit()) { <button type="button" class="btn-primary" (click)="openNew(null)"><ui-icon name="plus" [size]="16" />Registrar avaria</button> }
    </div>

    @for (g of groups(); track g.image.storage_path) {
      <article class="card mb-4 overflow-hidden">
        <div class="grid gap-0 md:grid-cols-2">
          <div class="relative bg-muted">
            <img [src]="g.image.url" alt="Foto com avarias marcadas" class="block w-full" loading="lazy" />
            @for (d of g.damages; track d.id; let i = $index) {
              <div class="pointer-events-none absolute rounded-sm border-2" [style.border-color]="color(d)" [style.background]="color(d) + '33'"
                   [style.left.%]="d.x_pct" [style.top.%]="d.y_pct" [style.width.%]="d.w_pct" [style.height.%]="d.h_pct">
                <span class="absolute -top-2.5 -left-2.5 flex size-5 items-center justify-center rounded-full text-[11px] font-bold text-white" [style.background]="color(d)">{{ i + 1 }}</span>
              </div>
            }
          </div>
          <div class="flex flex-col p-4">
            <ul class="flex-1 divide-y divide-border">
              @for (d of g.damages; track d.id; let i = $index) {
                <li class="flex items-start gap-3 py-2.5 text-sm">
                  <span class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" [style.background]="color(d)">{{ i + 1 }}</span>
                  <div class="min-w-0 flex-1">
                    <p [class.line-through]="d.repaired" [class.text-muted-foreground]="d.repaired">{{ d.description }}</p>
                    <p class="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <ui-status-badge kind="severity" [value]="d.severity" />{{ money(d.repair_estimate) }}
                      @if (d.repaired) { <span class="text-success">· reparado</span> }
                    </p>
                  </div>
                  @if (canEdit()) {
                    <div class="flex shrink-0">
                      <button type="button" class="btn-icon size-8" [attr.aria-label]="d.repaired ? 'Marcar como não reparado' : 'Marcar como reparado'" (click)="toggleRepaired(d)"><ui-icon name="check" [size]="16" /></button>
                      <button type="button" class="btn-icon size-8" aria-label="Editar avaria" (click)="openEdit(d, g.image.url)"><ui-icon name="edit" [size]="16" /></button>
                      <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir avaria" (click)="remove(d)"><ui-icon name="trash" [size]="16" /></button>
                    </div>
                  }
                </li>
              }
            </ul>
            @if (canEdit()) { <button type="button" class="btn-outline mt-3" (click)="openNew(g.image)"><ui-icon name="plus" [size]="16" />Adicionar marcação nesta foto</button> }
          </div>
        </div>
      </article>
    } @empty {
      <div class="card"><ui-empty-state icon="alert" title="Nenhuma avaria registrada" description="Registre amassados, riscos e outros danos marcando a área sobre a foto." /></div>
    }

    <app-damage-editor [(open)]="editorOpen" [vehicleId]="vehicleId()" [photos]="photos()" [thumbUrls]="thumbUrls()"
                       [preset]="preset()" [damage]="editing()" (saved)="onSaved()" />
  `,
})
export class VehicleDamagesTabComponent {
  readonly vehicleId = input.required<string>();
  readonly canEdit = input(true);
  readonly changed = output<void>();

  private readonly service = inject(VehicleService);
  private readonly storage = inject(StorageService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly damages = signal<VehicleDamage[]>([]);
  protected readonly photos = signal<VehiclePhoto[]>([]);
  protected readonly urls = signal<Map<string, string>>(new Map());
  protected readonly thumbUrls = signal<Map<string, string>>(new Map());
  protected readonly editorOpen = signal(false);
  protected readonly preset = signal<DamageImage | null>(null);
  protected readonly editing = signal<(VehicleDamage & { url: string }) | null>(null);

  protected readonly totalEstimate = computed(() => this.damages().filter((d) => !d.repaired).reduce((s, d) => s + d.repair_estimate, 0));
  protected readonly groups = computed<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const d of this.damages()) {
      if (!d.storage_path || !d.thumb_path) continue;
      const g = map.get(d.storage_path) ?? {
        image: { storage_path: d.storage_path, thumb_path: d.thumb_path, photo_id: d.photo_id, url: this.urls().get(d.storage_path) ?? '' },
        damages: [],
      };
      g.damages.push(d);
      map.set(d.storage_path, g);
    }
    return [...map.values()];
  });

  protected readonly money = formatCurrency;
  protected readonly color = (d: VehicleDamage) => MARKER_COLORS[d.severity] ?? '#dc2626';
  protected readonly severityLabel = SEVERITY_LABELS;

  constructor() {
    effect(() => void this.load(this.vehicleId()));
  }

  protected openNew(image: DamageImage | null): void {
    this.editing.set(null);
    this.preset.set(image);
    this.editorOpen.set(true);
  }

  protected openEdit(d: VehicleDamage, url: string): void {
    this.preset.set(null);
    this.editing.set({ ...d, url });
    this.editorOpen.set(true);
  }

  protected async toggleRepaired(d: VehicleDamage): Promise<void> {
    await this.toast.attempt(this.service.saveDamage(this.vehicleId(), d.id, { repaired: !d.repaired }));
    await this.load(this.vehicleId());
  }

  protected async remove(d: VehicleDamage): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir avaria?', confirmLabel: 'Excluir', danger: true }))) return;
    const shared = this.damages().filter((x) => x.id !== d.id && x.storage_path === d.storage_path).length
      + (this.photos().some((p) => p.storage_path === d.storage_path) ? 1 : 0);
    await this.toast.attempt(this.service.removeDamage(d, shared), 'Avaria excluída.');
    await this.load(this.vehicleId());
  }

  protected async onSaved(): Promise<void> {
    await this.load(this.vehicleId());
    this.changed.emit();
  }

  private async load(id: string): Promise<void> {
    const [damages, photos] = await Promise.all([this.toast.attempt(this.service.damages(id)), this.toast.attempt(this.service.photos(id))]);
    if (!damages || !photos) return;
    this.photos.set(photos);
    this.damages.set(damages);
    const full = await this.storage.signedUrls('vehicle-media', damages.map((d) => d.storage_path)).catch(() => new Map<string, string>());
    this.urls.set(full);
    const thumbs = await this.storage.signedUrls('vehicle-media', photos.map((p) => p.thumb_path)).catch(() => new Map<string, string>());
    this.thumbUrls.set(thumbs);
  }
}
