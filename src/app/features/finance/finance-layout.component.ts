import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';

@Component({
  selector: 'app-finance-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Financeiro" subtitle="Contas, fluxo de caixa, DRE e conciliação" />
    <nav class="mb-5 flex gap-1 overflow-x-auto border-b border-border pb-2" aria-label="Seções do financeiro">
      @for (t of tabs; track t.path) {
        <a [routerLink]="t.path" routerLinkActive="tab-active" class="tab">{{ t.label }}</a>
      }
    </nav>
    <router-outlet />
  `,
})
export class FinanceLayoutComponent {
  protected readonly tabs = [
    { path: 'contas', label: 'Contas a pagar/receber' },
    { path: 'lancamentos', label: 'Entradas e saídas' },
    { path: 'fluxo-de-caixa', label: 'Fluxo de caixa' },
    { path: 'dre', label: 'DRE' },
    { path: 'conciliacao', label: 'Conciliação bancária' },
  ];
}
