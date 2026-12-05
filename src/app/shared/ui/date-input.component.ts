import { ChangeDetectionStrategy, Component, ElementRef, forwardRef, signal, viewChild } from '@angular/core';
import { AbstractControl, ControlValueAccessor, NG_VALIDATORS, NG_VALUE_ACCESSOR, ValidationErrors, Validator } from '@angular/forms';
import { brDateToIso, formatDate, maskDate } from '../../core/utils/format';
import { IconComponent } from './icon.component';

/** Brazilian date input (dd/mm/aaaa) bound to an ISO yyyy-mm-dd model, with a native picker button. */
@Component({
  selector: 'ui-date-input',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateInputComponent), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => DateInputComponent), multi: true },
  ],
  template: `
    <div class="relative">
      <input class="input pr-9" type="text" inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" autocomplete="off"
             [value]="text()" [disabled]="disabled()" (input)="onInput($event)" (blur)="onTouched()" />
      <button type="button" class="absolute top-0.5 right-0.5 btn-icon size-8" aria-label="Abrir calendário" [disabled]="disabled()" (click)="openPicker()">
        <ui-icon name="calendar" [size]="16" />
      </button>
      <input #picker type="date" class="pointer-events-none absolute right-0 bottom-0 h-0 w-0 opacity-0" tabindex="-1" aria-hidden="true"
             (change)="onPick($event)" />
    </div>
  `,
})
export class DateInputComponent implements ControlValueAccessor, Validator {
  protected readonly text = signal('');
  protected readonly disabled = signal(false);
  private readonly picker = viewChild.required<ElementRef<HTMLInputElement>>('picker');

  private onChange: (v: string | null) => void = () => undefined;
  protected onTouched: () => void = () => undefined;
  private invalid = false;

  writeValue(value: string | null): void {
    this.text.set(value ? formatDate(value) : '');
    this.invalid = false;
  }
  registerOnChange(fn: (v: string | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(isDisabled: boolean): void { this.disabled.set(isDisabled); }

  validate(_control: AbstractControl): ValidationErrors | null {
    return this.invalid ? { date: true } : null;
  }

  protected onInput(event: Event): void {
    const el = event.target as HTMLInputElement;
    const masked = maskDate(el.value);
    el.value = masked;
    this.text.set(masked);
    if (!masked) {
      this.invalid = false;
      this.onChange(null);
      return;
    }
    const iso = brDateToIso(masked);
    this.invalid = masked.length === 10 && !iso;
    this.onChange(iso);
  }

  protected openPicker(): void {
    const el = this.picker().nativeElement;
    el.value = brDateToIso(this.text()) ?? '';
    try { el.showPicker(); } catch { el.focus(); }
  }

  protected onPick(event: Event): void {
    const iso = (event.target as HTMLInputElement).value;
    this.text.set(iso ? formatDate(iso) : '');
    this.invalid = false;
    this.onChange(iso || null);
    this.onTouched();
  }
}
