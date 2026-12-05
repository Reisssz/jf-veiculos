import { ChangeDetectionStrategy, Component, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/** BRL input: types digits as cents ("1234" -> R$ 12,34); model value is a number (or null). */
@Component({
  selector: 'ui-currency-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CurrencyInputComponent), multi: true }],
  template: `
    <input class="input text-right tabular-nums" type="text" inputmode="numeric" autocomplete="off"
           [value]="text()" [disabled]="disabled()" [attr.placeholder]="placeholder()" [attr.aria-label]="ariaLabel() || null"
           (input)="onInput($event)" (blur)="onTouched()" />
  `,
})
export class CurrencyInputComponent implements ControlValueAccessor {
  readonly placeholder = input('R$ 0,00');
  readonly ariaLabel = input('');
  protected readonly text = signal('');
  protected readonly disabled = signal(false);

  private onChange: (v: number | null) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  writeValue(value: number | null): void {
    this.text.set(value === null || value === undefined ? '' : this.format(Math.round(value * 100)));
  }
  registerOnChange(fn: (v: number | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(isDisabled: boolean): void { this.disabled.set(isDisabled); }

  protected onInput(event: Event): void {
    const el = event.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '').replace(/^0+/, '');
    if (!digits) {
      el.value = '';
      this.text.set('');
      this.onChange(null);
      return;
    }
    const cents = Number(digits);
    this.text.set(this.format(cents));
    el.value = this.text();
    this.onChange(cents / 100);
  }

  private format(cents: number): string {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
}
