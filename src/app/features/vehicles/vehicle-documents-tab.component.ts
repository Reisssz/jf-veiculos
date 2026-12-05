import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DOCUMENT_LABELS, DOCUMENT_OPTIONS } from '../../core/models/labels';
import { DocumentType, VehicleDocument } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatDate, todayIso } from '../../core/utils/format';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { DateInputComponent } from '../../shared/ui/date-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { FileUploadComponent } from '../../shared/ui/file-upload.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { EmptyStateComponent } from '../../shared/ui/page-header.component';
import { VehicleService } from './vehicle.service';

@Component({
  selector: 'app-vehicle-documents-tab',
  imports: [ReactiveFormsModule, FileUploadComponent, IconComponent, ModalComponent, FieldComponent, DateInputComponent, EmptyStateComponent, BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (canEdit()) {
      <ui-file-upload [multiple]="false" accept="application/pdf,image/*,.doc,.docx" label="Anexar documento" hint="CRLV, laudo cautelar, nota fiscal... (PDF ou imagem, até 10 MB)" icon="clip" (filesSelected)="pending.set($event[0]); form.patchValue({ name: $event[0].name }); modalOpen.set(true)" />
    }

    <div class="card mt-4 divide-y divide-border">
      @for (d of docs(); track d.id) {
        <div class="flex items-center gap-3 px-4 py-3 text-sm">
          <ui-icon name="file" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">{{ d.name }}</p>
            <p class="text-xs text-muted-foreground">{{ labels[d.doc_type] }} · enviado em {{ date(d.created_at) }}
              @if (d.expires_on) { · vence em {{ date(d.expires_on) }} }</p>
          </div>
          @if (expiry(d); as e) { <ui-badge [tone]="e.tone">{{ e.text }}</ui-badge> }
          <button type="button" class="btn-icon" aria-label="Baixar documento" (click)="open(d)"><ui-icon name="download" [size]="16" /></button>
          @if (canEdit()) { <button type="button" class="btn-icon text-danger" aria-label="Excluir documento" (click)="remove(d)"><ui-icon name="trash" [size]="16" /></button> }
        </div>
      } @empty {
        <ui-empty-state icon="file" title="Nenhum documento anexado" />
      }
    </div>

    <ui-modal [(open)]="modalOpen" title="Dados do documento" size="sm">
      <form [formGroup]="form" class="space-y-3" novalidate>
        <ui-field label="Tipo" [control]="form.controls.doc_type"><select class="input" formControlName="doc_type">@for (o of options; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></ui-field>
        <ui-field label="Nome" [control]="form.controls.name"><input class="input" formControlName="name" /></ui-field>
        <ui-field label="Validade (opcional)" [control]="form.controls.expires_on"><ui-date-input formControlName="expires_on" /></ui-field>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="modalOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="save()">{{ busy() ? 'Enviando...' : 'Enviar' }}</button>
      </ng-container>
    </ui-modal>
  `,
})
export class VehicleDocumentsTabComponent {
  readonly vehicleId = input.required<string>();
  readonly canEdit = input(true);
  readonly changed = output<void>();

  private readonly service = inject(VehicleService);
  private readonly storage = inject(StorageService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  protected readonly options = DOCUMENT_OPTIONS;
  protected readonly labels = DOCUMENT_LABELS;
  protected readonly docs = signal<VehicleDocument[]>([]);
  protected readonly pending = signal<File | null>(null);
  protected readonly modalOpen = signal(false);
  protected readonly busy = signal(false);
  protected readonly date = formatDate;

  protected readonly form = this.fb.nonNullable.group({
    doc_type: this.fb.nonNullable.control<DocumentType>('crlv'),
    name: ['', Validators.required],
    expires_on: this.fb.control<string | null>(null),
  });

  constructor() {
    effect(() => void this.load(this.vehicleId()));
  }

  protected expiry(d: VehicleDocument): { text: string; tone: 'danger' | 'warning' } | null {
    if (!d.expires_on) return null;
    if (d.expires_on < todayIso()) return { text: 'Vencido', tone: 'danger' };
    if (d.expires_on <= addDays(todayIso(), 30)) return { text: 'Vence em breve', tone: 'warning' };
    return null;
  }

  protected async save(): Promise<void> {
    const file = this.pending();
    if (!file || this.form.invalid) return this.form.markAllAsTouched();
    this.busy.set(true);
    const v = this.form.getRawValue();
    const ok = await this.toast.attempt(this.service.addDocument(this.vehicleId(), file, v).then(() => true), 'Documento enviado.');
    this.busy.set(false);
    if (ok) {
      this.modalOpen.set(false);
      this.pending.set(null);
      await this.load(this.vehicleId());
      this.changed.emit();
    }
  }

  protected async open(d: VehicleDocument): Promise<void> {
    const url = await this.toast.attempt(this.storage.signedUrl('documents', d.storage_path));
    if (url) window.open(url, '_blank', 'noopener');
  }

  protected async remove(d: VehicleDocument): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir documento?', message: d.name, confirmLabel: 'Excluir', danger: true }))) return;
    await this.toast.attempt(this.service.removeDocument(d), 'Documento excluído.');
    await this.load(this.vehicleId());
  }

  private async load(id: string): Promise<void> {
    const docs = await this.toast.attempt(this.service.documents(id));
    if (docs) this.docs.set(docs);
  }
}
