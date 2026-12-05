import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { AuditTabComponent } from './audit-tab.component';
import { BackupTabComponent } from './backup-tab.component';
import { CatalogTabComponent } from './catalog-tab.component';
import { CompanyTabComponent } from './company-tab.component';
import { UsersTabComponent } from './users-tab.component';

type Tab = 'company' | 'catalog' | 'users' | 'audit' | 'backup';

@Component({
  selector: 'app-settings',
  imports: [PageHeaderComponent, CompanyTabComponent, CatalogTabComponent, UsersTabComponent, AuditTabComponent, BackupTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Configurações" subtitle="Empresa, categorias, usuários, auditoria e backup" />
    <div class="mb-5 flex gap-1 overflow-x-auto border-b border-border pb-2" role="tablist">
      @for (t of tabs(); track t.id) {
        <button type="button" role="tab" class="tab" [class.tab-active]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">{{ t.label }}</button>
      }
    </div>
    @switch (tab()) {
      @case ('company') { <app-company-tab /> }
      @case ('catalog') { <app-catalog-tab /> }
      @case ('users') { <app-users-tab /> }
      @case ('audit') { <app-audit-tab /> }
      @case ('backup') { <app-backup-tab /> }
    }
  `,
})
export class SettingsComponent {
  private readonly auth = inject(AuthService);
  protected readonly tab = signal<Tab>('company');
  protected readonly tabs = computed<{ id: Tab; label: string }[]>(() => [
    { id: 'company', label: 'Empresa' },
    { id: 'catalog', label: 'Categorias e metas' },
    { id: 'users', label: 'Usuários e permissões' },
    { id: 'audit', label: 'Auditoria' },
    ...(this.auth.hasRole('admin') ? [{ id: 'backup' as const, label: 'Backup' }] : []),
  ]);
}
