import { Routes } from '@angular/router';

export const VEHICLE_ROUTES: Routes = [
  { path: '', title: 'Estoque', loadComponent: () => import('./vehicle-list.component').then((m) => m.VehicleListComponent) },
  {
    path: 'novo', title: 'Novo veículo', data: { breadcrumb: 'Novo veículo' },
    loadComponent: () => import('./vehicle-form.component').then((m) => m.VehicleFormComponent),
  },
  {
    path: ':id', data: { breadcrumb: 'Detalhes' }, title: 'Veículo',
    loadComponent: () => import('./vehicle-detail.component').then((m) => m.VehicleDetailComponent),
  },
  {
    path: ':id/editar', data: { breadcrumb: 'Editar' }, title: 'Editar veículo',
    loadComponent: () => import('./vehicle-form.component').then((m) => m.VehicleFormComponent),
  },
];
