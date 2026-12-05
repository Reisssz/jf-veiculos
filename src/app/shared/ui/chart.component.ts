import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, input, viewChild } from '@angular/core';
import type { Chart, ChartConfiguration } from 'chart.js';
import { ThemeService } from '../../core/services/theme.service';

/** Thin Chart.js wrapper: lazy loads the library and re-themes when dark mode toggles. */
@Component({
  selector: 'ui-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="relative" [style.height.px]="height()"><canvas #canvas role="img" [attr.aria-label]="label()"></canvas></div>`,
})
export class ChartComponent implements OnDestroy {
  readonly config = input.required<ChartConfiguration>();
  readonly height = input(260);
  readonly label = input('Gráfico');

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly theme = inject(ThemeService);
  private chart: Chart | null = null;
  private renderId = 0;

  constructor() {
    effect(() => {
      const config = this.config();
      this.theme.theme();
      void this.render(config);
    });
  }

  ngOnDestroy(): void {
    this.renderId++;
    this.chart?.destroy();
  }

  private async render(config: ChartConfiguration): Promise<void> {
    const id = ++this.renderId;
    const { Chart, registerables } = await import('chart.js');
    if (id !== this.renderId) return;
    Chart.register(...registerables);

    const css = getComputedStyle(document.documentElement);
    const text = css.getPropertyValue('--muted-foreground').trim() || '#64748b';
    const grid = css.getPropertyValue('--border').trim() || '#e2e8f0';
    Chart.defaults.color = text;
    Chart.defaults.borderColor = grid;
    Chart.defaults.font.family = css.getPropertyValue('--font-sans') || 'system-ui';

    this.chart?.destroy();
    this.chart = new Chart(this.canvas().nativeElement, {
      ...config,
      options: { responsive: true, maintainAspectRatio: false, ...(config.options ?? {}) },
    });
  }
}
