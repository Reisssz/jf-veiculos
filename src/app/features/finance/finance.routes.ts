import { Routes } from '@angular/router';

export const FINANCE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./finance-layout.component').then((m) => m.FinanceLayoutComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'contas' },
      { path: 'contas', title: 'Contas a pagar e receber', data: { breadcrumb: 'Contas' }, loadComponent: () => import('./accounts.component').then((m) => m.AccountsComponent) },
      { path: 'lancamentos', title: 'Lançamentos', data: { breadcrumb: 'Lançamentos' }, loadComponent: () => import('./transactions.component').then((m) => m.TransactionsComponent) },
      { path: 'fluxo-de-caixa', title: 'Fluxo de caixa', data: { breadcrumb: 'Fluxo de caixa' }, loadComponent: () => import('./cash-flow.component').then((m) => m.CashFlowComponent) },
      { path: 'dre', title: 'DRE', data: { breadcrumb: 'DRE' }, loadComponent: () => import('./dre.component').then((m) => m.DreComponent) },
      { path: 'conciliacao', title: 'Conciliação bancária', data: { breadcrumb: 'Conciliação' }, loadComponent: () => import('./reconciliation.component').then((m) => m.ReconciliationComponent) },
    ],
  },
];
