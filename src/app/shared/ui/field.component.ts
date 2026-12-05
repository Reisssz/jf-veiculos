import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import { AbstractControl, Validators } from '@angular/forms';
import { ERROR_MESSAGES } from '../../core/utils/validators';

/** Label + projected control + validation message. The label wraps the control, so they are associated for screen readers. */
@Component({
  selector: 'ui-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="block">
      <span class="label">{{ label() }}@if (required()) {<span class="text-danger" aria-hidden="true"> *</span>}</span>
      <ng-content />
    </label>
    @if (error(); as e) {
      <p class="mt-1 text-xs text-danger" role="alert">{{ e }}</p>
    } @else if (hint()) {
      <p class="mt-1 text-xs text-muted-foreground">{{ hint() }}</p>
    }
  `,
  host: { class: 'block' },
})
export class FieldComponent {
  readonly label = input.required<string>();
  readonly control = input<AbstractControl | null>(null);
  readonly hint = input('');
  private readonly tick = signal(0);

  constructor() {
    effect((onCleanup) => {
      const c = this.control();
      if (!c) return;
      const sub = c.events.subscribe(() => this.tick.update((n) => n + 1));
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected readonly required = computed(() => {
    this.tick();
    return this.control()?.hasValidator(Validators.required) ?? false;
  });

  protected readonly error = computed(() => {
    this.tick();
    const c = this.control();
    if (!c || !c.invalid || !(c.touched || c.dirty) || !c.errors) return null;
    const key = Object.keys(c.errors)[0];
    return ERROR_MESSAGES[key]?.(c.errors[key]) ?? 'Valor inválido';
  });
}
