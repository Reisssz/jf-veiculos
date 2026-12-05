import { Routes } from '@angular/router';

export const CUSTOMER_ROUTES: Routes = [
  { path: '', title: 'Clientes', loadComponent: () => import('./customer-list.component').then((m) => m.CustomerListComponent) },
  { path: ':id', title: 'Cliente', data: { breadcrumb: 'Detalhes' }, loadComponent: () => import('./customer-detail.component').then((m) => m.CustomerDetailComponent) },
];
