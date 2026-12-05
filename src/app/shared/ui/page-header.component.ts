import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from './icon.component';

@Component({
  selector: 'ui-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-xl font-semibold tracking-tight">{{ title() }}</h1>
        @if (subtitle()) { <p class="mt-0.5 text-sm text-muted-foreground">{{ subtitle() }}</p> }
      </div>
      <div class="flex flex-wrap items-center gap-2"><ng-content /></div>
    </div>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input('');
}

@Component({
  selector: 'ui-empty-state',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <span class="text-muted-foreground"><ui-icon [name]="icon()" [size]="28" /></span>
      <p class="font-medium">{{ title() }}</p>
      @if (description()) { <p class="max-w-sm text-sm text-muted-foreground">{{ description() }}</p> }
      <ng-content />
    </div>
  `,
})
export class EmptyStateComponent {
  readonly icon = input('file');
  readonly title = input.required<string>();
  readonly description = input('');
}
