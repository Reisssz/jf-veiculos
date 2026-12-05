import { AppRole } from './models/models';

export interface NavItem {
  label: string;
  path: string;
  icon: string;
  roles: AppRole[];
}

const ALL: AppRole[] = ['admin', 'manager', 'seller', 'finance', 'mechanic'];

/** Single source of truth for module access: used by route guards and the sidebar. */
export const MODULE_ROLES = {
  dashboard: ALL,
  stock: ALL,
  finance: ['admin', 'manager', 'finance'] as AppRole[],
  negotiations: ['admin', 'manager', 'seller', 'finance'] as AppRole[],
  workshop: ['admin', 'manager', 'mechanic', 'finance'] as AppRole[],
  customers: ['admin', 'manager', 'seller'] as AppRole[],
  reports: ['admin', 'manager', 'finance'] as AppRole[],
  settings: ['admin', 'manager'] as AppRole[],
};

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: 'dashboard', roles: MODULE_ROLES.dashboard },
  { label: 'Estoque', path: '/estoque', icon: 'car', roles: MODULE_ROLES.stock },
  { label: 'Financeiro', path: '/financeiro', icon: 'dollar', roles: MODULE_ROLES.finance },
  { label: 'Negociações', path: '/negociacoes', icon: 'repeat', roles: MODULE_ROLES.negotiations },
  { label: 'Oficina', path: '/oficina', icon: 'wrench', roles: MODULE_ROLES.workshop },
  { label: 'Clientes', path: '/clientes', icon: 'users', roles: MODULE_ROLES.customers },
  { label: 'Relatórios', path: '/relatorios', icon: 'file', roles: MODULE_ROLES.reports },
  { label: 'Configurações', path: '/configuracoes', icon: 'settings', roles: MODULE_ROLES.settings },
];
