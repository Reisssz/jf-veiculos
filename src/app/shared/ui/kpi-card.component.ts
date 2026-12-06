import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from './icon.component';

@Component({
  selector: 'ui-kpi-card',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card p-3 sm:p-4">
      <div class="flex items-center justify-between text-muted-foreground">
        <span class="text-xs font-medium">{{ label() }}</span>
        <ui-icon [name]="icon()" [size]="16" />
      </div>
      @if (loading()) {
        <div class="skeleton mt-2 h-7 w-28"></div>
      } @else {
        <p class="mt-1.5 text-xl font-semibold tracking-tight tabular-nums break-words sm:text-2xl" [class]="valueClass()">{{ value() }}</p>
        @if (hint()) { <p class="mt-0.5 text-xs text-muted-foreground">{{ hint() }}</p> }
      }
    </div>
  `,
})
export class KpiCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly hint = input('');
  readonly icon = input('chart');
  readonly loading = input(false);
  readonly valueClass = input('');
}
