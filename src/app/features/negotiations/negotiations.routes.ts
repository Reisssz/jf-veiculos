import { Routes } from '@angular/router';

export const NEGOTIATION_ROUTES: Routes = [
  { path: '', title: 'Negociações', loadComponent: () => import('./negotiation-list.component').then((m) => m.NegotiationListComponent) },
  { path: 'nova', title: 'Nova negociação', data: { breadcrumb: 'Nova' }, loadComponent: () => import('./negotiation-form.component').then((m) => m.NegotiationFormComponent) },
  { path: ':id', title: 'Negociação', data: { breadcrumb: 'Detalhes' }, loadComponent: () => import('./negotiation-detail.component').then((m) => m.NegotiationDetailComponent) },
  { path: ':id/editar', title: 'Editar negociação', data: { breadcrumb: 'Editar' }, loadComponent: () => import('./negotiation-form.component').then((m) => m.NegotiationFormComponent) },
];
