import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards/auth.guard';
import { MODULE_ROLES } from './core/navigation';

export const routes: Routes = [
  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent), title: 'Entrar' },
  { path: 'cadastro', canActivate: [guestGuard], loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent), title: 'Criar conta' },
  { path: 'recuperar-senha', canActivate: [guestGuard], loadComponent: () => import('./features/auth/forgot-password.component').then((m) => m.ForgotPasswordComponent), title: 'Recuperar senha' },
  { path: 'redefinir-senha', loadComponent: () => import('./features/auth/reset-password.component').then((m) => m.ResetPasswordComponent), title: 'Redefinir senha' },
  {
    path: '',
    loadComponent: () => import('./layout/shell/shell.component').then((m) => m.ShellComponent),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard', data: { breadcrumb: 'Dashboard' }, title: 'Dashboard',
        loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      { path: 'estoque', data: { breadcrumb: 'Estoque' }, loadChildren: () => import('./features/vehicles/vehicles.routes').then((m) => m.VEHICLE_ROUTES) },
      {
        path: 'financeiro', canActivate: [roleGuard], data: { roles: MODULE_ROLES.finance, breadcrumb: 'Financeiro' },
        loadChildren: () => import('./features/finance/finance.routes').then((m) => m.FINANCE_ROUTES),
      },
      {
        path: 'negociacoes', canActivate: [roleGuard], data: { roles: MODULE_ROLES.negotiations, breadcrumb: 'Negociações' },
        loadChildren: () => import('./features/negotiations/negotiations.routes').then((m) => m.NEGOTIATION_ROUTES),
      },
      {
        path: 'oficina', canActivate: [roleGuard], data: { roles: MODULE_ROLES.workshop, breadcrumb: 'Oficina' },
        loadChildren: () => import('./features/workshop/workshop.routes').then((m) => m.WORKSHOP_ROUTES),
      },
      {
        path: 'clientes', canActivate: [roleGuard], data: { roles: MODULE_ROLES.customers, breadcrumb: 'Clientes' },
        loadChildren: () => import('./features/customers/customers.routes').then((m) => m.CUSTOMER_ROUTES),
      },
      {
        path: 'relatorios', canActivate: [roleGuard], data: { roles: MODULE_ROLES.reports, breadcrumb: 'Relatórios' }, title: 'Relatórios',
        loadComponent: () => import('./features/reports/reports.component').then((m) => m.ReportsComponent),
      },
      {
        path: 'notificacoes', data: { breadcrumb: 'Notificações' }, title: 'Notificações push',
        loadComponent: () => import('./features/notifications/push-settings.component').then((m) => m.PushSettingsComponent),
      },
      {
        path: 'configuracoes', canActivate: [roleGuard], data: { roles: MODULE_ROLES.settings, breadcrumb: 'Configurações' }, title: 'Configurações',
        loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
