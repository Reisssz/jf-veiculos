import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ExportService } from '../../core/services/export.service';
import { ToastService } from '../../core/services/toast.service';
import { todayIso } from '../../core/utils/format';
import { IconComponent } from '../../shared/ui/icon.component';
import { BACKUP_TABLES, SettingsService } from './settings.service';

@Component({
  selector: 'app-backup-tab',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card max-w-2xl space-y-4 p-4">
      <div>
        <h2 class="text-sm font-semibold">Backup e exportação de dados</h2>
        <p class="mt-1 text-sm text-muted-foreground">Exporta todos os dados da empresa ({{ total }} tabelas). Arquivos de fotos e documentos ficam no Storage do Supabase e não entram neste arquivo.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="run('json')"><ui-icon name="download" [size]="16" />Backup completo (JSON)</button>
        <button type="button" class="btn-outline" [disabled]="busy()" (click)="run('xlsx')"><ui-icon name="download" [size]="16" />Planilha Excel (uma aba por tabela)</button>
      </div>
      @if (busy()) { <p class="text-sm text-muted-foreground" role="status">Exportando {{ progress() }} de {{ total }} tabelas...</p> }
      <p class="rounded-lg bg-muted p-3 text-xs text-muted-foreground">LGPD: o backup contém dados pessoais de clientes. Guarde o arquivo em local seguro e descarte quando não for mais necessário.</p>
    </section>
  `,
})
export class BackupTabComponent {
  private readonly service = inject(SettingsService);
  private readonly exporter = inject(ExportService);
  private readonly toast = inject(ToastService);

  protected readonly total = BACKUP_TABLES.length;
  protected readonly busy = signal(false);
  protected readonly progress = signal(0);

  protected async run(format: 'json' | 'xlsx'): Promise<void> {
    this.busy.set(true);
    this.progress.set(0);
    await this.toast.attempt((async () => {
      const data: Record<string, Record<string, unknown>[]> = {};
      for (const table of BACKUP_TABLES) {
        data[table] = await this.service.dump(table);
        this.progress.update((n) => n + 1);
      }
      const name = `backup-jf-veiculos-${todayIso()}`;
      if (format === 'json') {
        this.exporter.download(new Blob([JSON.stringify({ exported_at: new Date().toISOString(), data }, null, 2)], { type: 'application/json' }), `${name}.json`);
      } else {
        const XLSX = await import('xlsx');
        const wb = XLSX.utils.book_new();
        for (const [table, rows] of Object.entries(data)) {
          const flat = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v !== null && typeof v === 'object' ? JSON.stringify(v) : v])));
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flat), table.slice(0, 31));
        }
        XLSX.writeFile(wb, `${name}.xlsx`);
      }
      return true;
    })(), 'Backup gerado.');
    this.busy.set(false);
  }
}
