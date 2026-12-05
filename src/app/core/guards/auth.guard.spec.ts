import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { authGuard, roleGuard } from './auth.guard';
import { AppRole } from '../models/models';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

function setup(auth: { isAuthenticated: boolean; role: AppRole | null }) {
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: { isAuthenticated: () => auth.isAuthenticated, hasRole: (...r: AppRole[]) => !!auth.role && r.includes(auth.role) } },
      { provide: Router, useValue: { createUrlTree: (commands: string[]) => ({ commands }) as unknown as UrlTree } },
      { provide: ToastService, useValue: { error: () => undefined } },
    ],
  });
}

const run = (guard: typeof authGuard, data: Record<string, unknown> = {}) =>
  TestBed.runInInjectionContext(() => guard({ data } as unknown as ActivatedRouteSnapshot, { url: '/financeiro' } as RouterStateSnapshot));

describe('route guards', () => {
  it('redirects anonymous users to /login', () => {
    setup({ isAuthenticated: false, role: null });
    expect(run(authGuard)).toEqual({ commands: ['/login'] });
  });

  it('lets authenticated users through', () => {
    setup({ isAuthenticated: true, role: 'seller' });
    expect(run(authGuard)).toBe(true);
  });

  it('blocks roles outside the module allow-list', () => {
    setup({ isAuthenticated: true, role: 'seller' });
    expect(run(roleGuard, { roles: ['admin', 'finance'] })).toEqual({ commands: ['/dashboard'] });
  });

  it('allows permitted roles', () => {
    setup({ isAuthenticated: true, role: 'finance' });
    expect(run(roleGuard, { roles: ['admin', 'finance'] })).toBe(true);
  });
});
