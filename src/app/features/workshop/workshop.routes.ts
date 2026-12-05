import { Routes } from '@angular/router';

export const WORKSHOP_ROUTES: Routes = [
  { path: '', title: 'Oficina', loadComponent: () => import('./order-list.component').then((m) => m.OrderListComponent) },
  { path: ':id', title: 'Ordem de serviço', data: { breadcrumb: 'Ordem de serviço' }, loadComponent: () => import('./order-detail.component').then((m) => m.OrderDetailComponent) },
];
