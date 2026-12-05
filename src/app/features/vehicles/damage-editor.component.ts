import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, model, output, signal, untracked, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SEVERITY_OPTIONS } from '../../core/models/labels';
import { DamageSeverity, VehicleDamage, VehiclePhoto } from '../../core/models/models';
import { ToastService } from '../../core/services/toast.service';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { FileUploadComponent } from '../../shared/ui/file-upload.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { VehicleService } from './vehicle.service';

export interface DamageImage {
  storage_path: string;
  thumb_path: string;
  photo_id: string | null;
  url: string;
}

interface Rect { x: number; y: number; w: number; h: number }

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number) => Math.min(100, Math.max(0, n));

/** Draw a rectangle over the photo to mark where the damage is. */
@Component({
  selector: 'app-damage-editor',
  imports: [ReactiveFormsModule, ModalComponent, FieldComponent, CurrencyInputComponent, FileUploadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-modal [(open)]="open" [title]="damage() ? 'Editar avaria' : 'Registrar avaria'" size="lg">
      @if (!image() && !preset()) {
        <div class="mb-3">
          @if (photos().length) {
            <p class="label">Usar uma foto já cadastrada</p>
            <ul class="mb-3 flex gap-2 overflow-x-auto pb-1">
              @for (p of photos(); track p.id) {
                <li>
                  <button type="button" class="block h-16 w-24 overflow-hidden rounded-md border-2" [class]="p.id === pickedId() ? 'border-primary' : 'border-transparent'" (click)="pick(p)" aria-label="Selecionar foto">
                    @if (thumbUrls().get(p.thumb_path); as t) { <img [src]="t" alt="" class="size-full object-cover" /> }
                  </button>
                </li>
              }
            </ul>
            <p class="label">Ou enviar uma nova foto da avaria</p>
          }
          <ui-file-upload [multiple]="false" accept="image/*" label="Enviar foto da avaria" icon="camera" (filesSelected)="onFile($event[0])" />
        </div>
      }

      @if (previewUrl(); as src) {
        <p class="label">Clique e arraste sobre a imagem para marcar a área do dano</p>
        <div #area class="relative mx-auto w-fit max-w-full touch-none overflow-hidden rounded-lg bg-muted select-none"
             (pointerdown)="start($event)" (pointermove)="move($event)" (pointerup)="end($event)" (pointercancel)="end($event)">
          <img [src]="src" alt="Foto para marcação da avaria" class="block max-h-[50vh] max-w-full" draggable="false" />
          @if (rect(); as r) {
            <div class="pointer-events-none absolute rounded-sm border-2 border-danger bg-danger/20"
                 [style.left.%]="r.x" [style.top.%]="r.y" [style.width.%]="r.w" [style.height.%]="r.h"></div>
          }
        </div>
        @if (rect(); as r) {
          <div class="mt-2 grid grid-cols-4 gap-2">
            @for (f of fields; track f.key) {
              <label><span class="label">{{ f.label }} (%)</span>
                <input class="input" type="number" min="0" max="100" step="1" [value]="r[f.key]" (input)="setRect(f.key, $event)" /></label>
            }
          </div>
        }

        <form [formGroup]="form" class="mt-4 grid gap-3 sm:grid-cols-2" novalidate>
          <div class="sm:col-span-2"><ui-field label="Descrição do dano" [control]="form.controls.description"><input class="input" formControlName="description" placeholder="Ex.: amassado na porta dianteira direita" /></ui-field></div>
          <ui-field label="Gravidade" [control]="form.controls.severity"><select class="input" formControlName="severity">@for (o of severityOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
          <ui-field label="Estimativa de reparo" [control]="form.controls.repair_estimate"><ui-currency-input formControlName="repair_estimate" /></ui-field>
        </form>
      }

      <ng-container footer>
        <button type="button" class="btn-outline" (click)="open.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" [disabled]="busy() || !previewUrl()" (click)="save()">{{ busy() ? 'Salvando...' : 'Salvar avaria' }}</button>
      </ng-container>
    </ui-modal>
  `,
})
export class DamageEditorComponent {
  readonly open = model(false);
  readonly vehicleId = input.required<string>();
  readonly photos = input<VehiclePhoto[]>([]);
  readonly thumbUrls = input<Map<string, string>>(new Map());
  /** Existing image when adding another marking to a photo already used by damages */
  readonly preset = input<DamageImage | null>(null);
  readonly damage = input<(VehicleDamage & { url: string }) | null>(null);
  readonly saved = output<void>();

  private readonly fb = inject(FormBuilder);
  private readonly service = inject(VehicleService);
  private readonly toast = inject(ToastService);
  private readonly area = viewChild<ElementRef<HTMLDivElement>>('area');

  protected readonly severityOptions = SEVERITY_OPTIONS;
  protected readonly fields: { key: keyof Rect; label: string }[] = [
    { key: 'x', label: 'X' }, { key: 'y', label: 'Y' }, { key: 'w', label: 'Largura' }, { key: 'h', label: 'Altura' },
  ];
  protected readonly busy = signal(false);
  protected readonly rect = signal<Rect | null>(null);
  protected readonly image = signal<DamageImage | null>(null);
  protected readonly pickedId = signal<string | null>(null);
  protected readonly newFile = signal<File | null>(null);
  protected readonly previewUrl = computed(() => this.fileUrl() ?? this.image()?.url ?? this.preset()?.url ?? this.damage()?.url ?? null);
  private readonly fileUrl = signal<string | null>(null);
  private origin: { x: number; y: number } | null = null;

  protected readonly form = this.fb.nonNullable.group({
    description: ['', [Validators.required, Validators.maxLength(200)]],
    severity: this.fb.nonNullable.control<DamageSeverity>('minor'),
    repair_estimate: this.fb.nonNullable.control(0, Validators.min(0)),
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const d = this.damage();
        this.resetFile();
        this.image.set(null);
        this.pickedId.set(null);
        this.origin = null;
        this.form.reset({ description: d?.description ?? '', severity: d?.severity ?? 'minor', repair_estimate: d?.repair_estimate ?? 0 });
        this.rect.set(d && d.x_pct !== null ? { x: d.x_pct, y: d.y_pct ?? 0, w: d.w_pct ?? 8, h: d.h_pct ?? 8 } : null);
      });
    });
  }

  protected pick(p: VehiclePhoto): void {
    this.resetFile();
    this.pickedId.set(p.id);
    const url = this.thumbUrls().get(p.thumb_path) ?? '';
    this.image.set({ storage_path: p.storage_path, thumb_path: p.thumb_path, photo_id: p.id, url });
  }

  protected onFile(file: File | undefined): void {
    if (!file) return;
    this.resetFile();
    this.image.set(null);
    this.pickedId.set(null);
    this.newFile.set(file);
    this.fileUrl.set(URL.createObjectURL(file));
  }

  protected start(e: PointerEvent): void {
    const p = this.point(e);
    if (!p) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.origin = p;
    this.rect.set({ x: p.x, y: p.y, w: 0, h: 0 });
  }

  protected move(e: PointerEvent): void {
    const p = this.point(e);
    if (!this.origin || !p) return;
    this.rect.set({
      x: Math.min(this.origin.x, p.x), y: Math.min(this.origin.y, p.y),
      w: round2(Math.abs(p.x - this.origin.x)), h: round2(Math.abs(p.y - this.origin.y)),
    });
  }

  protected end(_e: PointerEvent): void {
    const r = this.rect();
    if (this.origin && r && r.w < 2 && r.h < 2) {
      const size = 10;
      this.rect.set({ x: round2(clamp(this.origin.x - size / 2)), y: round2(clamp(this.origin.y - size / 2)), w: size, h: size });
    }
    this.origin = null;
  }

  protected setRect(key: keyof Rect, event: Event): void {
    const r = this.rect();
    if (r) this.rect.set({ ...r, [key]: clamp(Number((event.target as HTMLInputElement).value) || 0) });
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const r = this.rect();
    if (!r) return void this.toast.error('Marque a área do dano sobre a imagem.');

    this.busy.set(true);
    const result = await this.toast.attempt(this.persist(r));
    this.busy.set(false);
    if (result !== undefined) {
      this.toast.success('Avaria salva.');
      this.open.set(false);
      this.saved.emit();
    }
  }

  private async persist(r: Rect): Promise<true> {
    const d = this.damage();
    const preset = this.image() ?? this.preset();
    let paths: { storage_path: string | null; thumb_path: string | null; photo_id: string | null };
    const file = this.newFile();
    if (file) {
      const up = await this.service.uploadDamageImage(this.vehicleId(), file);
      paths = { ...up, photo_id: null };
    } else if (preset) {
      paths = { storage_path: preset.storage_path, thumb_path: preset.thumb_path, photo_id: preset.photo_id };
    } else if (d) {
      paths = { storage_path: d.storage_path, thumb_path: d.thumb_path, photo_id: d.photo_id };
    } else {
      throw new Error('Selecione ou envie uma foto.');
    }
    await this.service.saveDamage(this.vehicleId(), d?.id ?? null, {
      ...this.form.getRawValue(), ...paths,
      x_pct: round2(r.x), y_pct: round2(r.y), w_pct: round2(r.w), h_pct: round2(r.h),
    });
    return true;
  }

  private point(e: PointerEvent): { x: number; y: number } | null {
    const el = this.area()?.nativeElement;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    return { x: round2(clamp(((e.clientX - box.left) / box.width) * 100)), y: round2(clamp(((e.clientY - box.top) / box.height) * 100)) };
  }

  private resetFile(): void {
    const url = this.fileUrl();
    if (url) URL.revokeObjectURL(url);
    this.fileUrl.set(null);
    this.newFile.set(null);
  }
}
