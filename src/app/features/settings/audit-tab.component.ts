import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuditLog, Profile } from '../../core/models/models';
import { ToastService } from '../../core/services/toast.service';
import { formatDateTime } from '../../core/utils/format';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { CellDirective, Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { SettingsService } from './settings.service';

const TABLE_LABELS: Record<string, string> = {
  vehicles: 'Veículos', customers: 'Clientes', negotiations: 'Negociações', trade_ins: 'Trocas', commissions: 'Comissões', service_orders: 'Ordens de serviço',
  financial_accounts: 'Contas', financial_transactions: 'Lançamentos', vehicle_costs: 'Custos de veículos', profiles: 'Usuários', companies: 'Empresa', sales_goals: 'Metas',
};
const ACTION_LABELS: Record<string, string> = { INSERT: 'Criou', UPDATE: 'Alterou', DELETE: 'Excluiu' };

@Component({
  selector: 'app-audit-tab',
  imports: [FormsModule, DataTableComponent, CellDirective, BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-end gap-3">
      <label><span class="label">Entidade</span>
        <select class="input" [ngModel]="table()" (ngModelChange)="setTable($event)"><option value="">Todas</option>@for (t of tables; track t[0]) { <option [value]="t[0]">{{ t[1] }}</option> }</select>
      </label>
      <p class="text-xs text-muted-foreground">Últimos 200 registros. IP e navegador vêm dos cabeçalhos da requisição.</p>
    </div>

    <ui-data-table [columns]="columns" [rows]="logs()" [loading]="loading()" [pageSize]="15" trackKey="id" emptyText="Nenhum registro de auditoria.">
      <ng-template uiCell="action" let-l><ui-badge [tone]="l.action === 'DELETE' ? 'danger' : l.action === 'INSERT' ? 'success' : 'info'">{{ actions[l.action] }}</ui-badge></ng-template>
      <ng-template uiCell="changes" let-l>
        <details class="text-xs"><summary class="cursor-pointer text-primary">ver dados</summary>
          <pre class="mt-1 max-h-48 max-w-md overflow-auto rounded bg-muted p-2 whitespace-pre-wrap">{{ diff(l) }}</pre></details>
      </ng-template>
    </ui-data-table>
  `,
})
export class AuditTabComponent {
  private readonly service = inject(SettingsService);
  private readonly toast = inject(ToastService);

  protected readonly tables = Object.entries(TABLE_LABELS);
  protected readonly actions = ACTION_LABELS;
  protected readonly logs = signal<AuditLog[]>([]);
  protected readonly users = signal<Profile[]>([]);
  protected readonly loading = signal(true);
  protected readonly table = signal('');
  private readonly names = computed(() => new Map(this.users().map((u) => [u.id, u.full_name])));

  protected readonly columns: Column<AuditLog>[] = [
    { key: 'created_at', label: 'Quando', sortable: true, value: (l) => formatDateTime(l.created_at) },
    { key: 'user', label: 'Quem', value: (l) => (l.user_id ? this.names().get(l.user_id) ?? 'Usuário removido' : 'Sistema') },
    { key: 'action', label: 'Ação' },
    { key: 'table_name', label: 'Entidade', value: (l) => TABLE_LABELS[l.table_name] ?? l.table_name },
    { key: 'ip_address', label: 'IP' },
    { key: 'changes', label: 'Detalhes' },
  ];

  constructor() {
    void this.service.users().then((u) => this.users.set(u)).catch(() => undefined);
    void this.load();
  }

  protected setTable(t: string): void {
    this.table.set(t);
    void this.load();
  }

  protected diff(l: AuditLog): string {
    return JSON.stringify(l.action === 'DELETE' ? l.old_data : l.new_data, null, 1);
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    const logs = await this.toast.attempt(this.service.auditLogs(this.table()));
    if (logs) this.logs.set(logs);
    this.loading.set(false);
  }
}
