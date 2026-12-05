import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BankStatementLine, FinancialTransaction } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { parseBankStatement } from '../../core/utils/csv';
import { addDays, formatCurrency, formatDate } from '../../core/utils/format';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { FileUploadComponent } from '../../shared/ui/file-upload.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { EmptyStateComponent } from '../../shared/ui/page-header.component';
import { FinanceService } from './finance.service';

@Component({
  selector: 'app-reconciliation',
  imports: [FileUploadComponent, BadgeComponent, IconComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-file-upload [multiple]="false" accept=".csv,text/csv" label="Importar extrato bancário (CSV)" icon="upload"
                    hint="Colunas: Data, Descrição e Valor (ou Crédito/Débito). Créditos positivos, débitos negativos." [busy]="busy()" (filesSelected)="importFile($event[0])" />

    <div class="mt-4 grid grid-cols-3 gap-3 text-center text-sm">
      <div class="card p-3"><p class="text-xs text-muted-foreground">Linhas importadas</p><p class="text-xl font-semibold">{{ lines().length }}</p></div>
      <div class="card p-3"><p class="text-xs text-muted-foreground">Conciliadas</p><p class="text-xl font-semibold text-success">{{ matchedCount() }}</p></div>
      <div class="card p-3"><p class="text-xs text-muted-foreground">Pendentes</p><p class="text-xl font-semibold text-warning">{{ lines().length - matchedCount() }}</p></div>
    </div>

    <div class="card mt-4 divide-y divide-border">
      @for (l of lines(); track l.id) {
        <div class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span class="w-24 text-muted-foreground">{{ date(l.line_date) }}</span>
          <span class="min-w-40 flex-1 truncate">{{ l.description }}</span>
          <span class="w-28 text-right font-medium tabular-nums" [class]="l.amount >= 0 ? 'text-success' : 'text-danger'">{{ money(l.amount) }}</span>
          <div class="flex min-w-60 flex-1 items-center justify-end gap-2">
            @if (l.matched_transaction_id) {
              <ui-badge tone="success">Conciliado</ui-badge>
              <button type="button" class="btn-ghost h-8 px-2 text-xs" (click)="unmatch(l)">Desfazer</button>
            } @else if (suggestion(l); as t) {
              <span class="truncate text-xs text-muted-foreground" [title]="t.description">Sugestão: {{ t.description }} ({{ date(t.occurred_on) }})</span>
              <button type="button" class="btn-outline h-8 px-2.5 text-xs" (click)="match(l, t)">Conciliar</button>
            } @else {
              <span class="text-xs text-muted-foreground">Sem correspondência</span>
              <button type="button" class="btn-outline h-8 px-2.5 text-xs" (click)="createFrom(l)">Criar lançamento</button>
            }
            <button type="button" class="btn-icon size-8 text-danger" aria-label="Remover linha" (click)="remove(l)"><ui-icon name="trash" [size]="16" /></button>
          </div>
        </div>
      } @empty {
        <ui-empty-state icon="file" title="Nenhum extrato importado" description="Importe o CSV do seu banco para conciliar com os lançamentos do caixa." />
      }
    </div>
  `,
})
export class ReconciliationComponent {
  private readonly service = inject(FinanceService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly lines = signal<BankStatementLine[]>([]);
  protected readonly transactions = signal<FinancialTransaction[]>([]);
  protected readonly busy = signal(false);
  protected readonly matchedCount = computed(() => this.lines().filter((l) => l.matched_transaction_id).length);
  protected readonly date = formatDate;
  protected readonly money = formatCurrency;

  constructor() {
    void this.load();
  }

  /** Same signed amount, within ±3 days, not yet reconciled. */
  protected suggestion(l: BankStatementLine): FinancialTransaction | undefined {
    const taken = new Set(this.lines().map((x) => x.matched_transaction_id).filter(Boolean));
    const lo = addDays(l.line_date, -3);
    const hi = addDays(l.line_date, 3);
    return this.transactions().find((t) =>
      !t.reconciled && !taken.has(t.id) && (t.kind === 'income' ? t.amount : -t.amount) === l.amount && t.occurred_on >= lo && t.occurred_on <= hi);
  }

  protected async importFile(file: File | undefined): Promise<void> {
    if (!file) return;
    this.busy.set(true);
    const ok = await this.toast.attempt((async () => {
      const parsed = parseBankStatement(await file.text());
      if (!parsed.length) throw new Error('Nenhuma linha válida encontrada no arquivo.');
      await this.service.importStatement(parsed);
      return parsed.length;
    })());
    this.busy.set(false);
    if (ok) {
      this.toast.success(`${ok} linha(s) processada(s). Duplicadas foram ignoradas.`);
      await this.load();
    }
  }

  protected async match(l: BankStatementLine, t: FinancialTransaction): Promise<void> {
    if (await this.toast.attempt(this.service.match(l.id, t.id).then(() => true), 'Conciliado.')) await this.load();
  }

  protected async unmatch(l: BankStatementLine): Promise<void> {
    if (await this.toast.attempt(this.service.unmatch(l).then(() => true))) await this.load();
  }

  protected async createFrom(l: BankStatementLine): Promise<void> {
    const ok = await this.toast.attempt((async () => {
      const tx = await this.service.createTransaction({
        kind: l.amount >= 0 ? 'income' : 'expense', amount: Math.abs(l.amount), occurred_on: l.line_date, description: l.description,
        payment_method: null, category_id: null, cost_center_id: null, tags: ['extrato'], vehicle_id: null, vehicle_cost_category: null,
      });
      await this.service.match(l.id, tx.id);
      return true;
    })(), 'Lançamento criado e conciliado.');
    if (ok) await this.load();
  }

  protected async remove(l: BankStatementLine): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Remover linha do extrato?', message: l.description, confirmLabel: 'Remover', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeLine(l.id).then(() => true))) await this.load();
  }

  private async load(): Promise<void> {
    const lines = await this.toast.attempt(this.service.statementLines());
    if (!lines) return;
    this.lines.set(lines);
    if (lines.length) {
      const dates = lines.map((l) => l.line_date).sort();
      const tx = await this.toast.attempt(this.service.transactions(addDays(dates[0], -3), addDays(dates[dates.length - 1], 3)));
      if (tx) this.transactions.set(tx);
    }
  }
}
