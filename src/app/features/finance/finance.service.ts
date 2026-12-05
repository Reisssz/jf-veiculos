import { Injectable, inject } from '@angular/core';
import {
  AccountKind, BankStatementLine, CashFlowRow, Category, CostCenter, DreResult, FinancialAccount, FinancialTransaction,
} from '../../core/models/models';
import { SupabaseService } from '../../core/services/supabase.service';
import { splitInstallments } from '../../core/utils/calc';

export type AccountInput = Omit<FinancialAccount, 'id' | 'status' | 'paid_at' | 'paid_amount' | 'category' | 'cost_center' | 'negotiation_id'>;
export type TransactionInput = Pick<FinancialTransaction, 'kind' | 'amount' | 'occurred_on' | 'description' | 'payment_method' | 'category_id' | 'cost_center_id' | 'tags' | 'vehicle_id' | 'vehicle_cost_category'>;

const ACCOUNT_SELECT = '*, category:categories!financial_accounts_category_id_fkey(name,color), cost_center:cost_centers!financial_accounts_cost_center_id_fkey(name)';

@Injectable({ providedIn: 'root' })
export class FinanceService {
  private readonly sb = inject(SupabaseService).client;

  async accounts(kind: AccountKind): Promise<FinancialAccount[]> {
    const { data, error } = await this.sb.from('financial_accounts').select(ACCOUNT_SELECT).eq('kind', kind).order('due_date').range(0, 4999);
    if (error) throw error;
    return data as unknown as FinancialAccount[];
  }

  /** Creates one account or, when installments > 1, a monthly series. */
  async createAccount(input: AccountInput, installments = 1): Promise<void> {
    const parts = splitInstallments(input.amount, installments);
    const rows = parts.map((amount, i) => ({
      ...input,
      amount,
      due_date: this.addMonths(input.due_date, i),
      installment_no: parts.length > 1 ? i + 1 : null,
      installments_total: parts.length > 1 ? parts.length : null,
      description: parts.length > 1 ? `${input.description} (${i + 1}/${parts.length})` : input.description,
    }));
    const { error } = await this.sb.from('financial_accounts').insert(rows);
    if (error) throw error;
  }

  async updateAccount(id: string, input: Partial<AccountInput>): Promise<void> {
    const { error } = await this.sb.from('financial_accounts').update(input).eq('id', id);
    if (error) throw error;
  }

  async payAccount(id: string, paidAmount: number, paidOn: string, method: FinancialAccount['payment_method']): Promise<void> {
    const { error } = await this.sb.from('financial_accounts')
      .update({ status: 'paid', paid_amount: paidAmount, paid_at: `${paidOn}T12:00:00`, payment_method: method }).eq('id', id);
    if (error) throw error;
  }

  async reopenAccount(id: string): Promise<void> {
    const { error } = await this.sb.from('financial_accounts').update({ status: 'pending' }).eq('id', id);
    if (error) throw error;
  }

  async cancelAccount(id: string): Promise<void> {
    const { error } = await this.sb.from('financial_accounts').update({ status: 'canceled' }).eq('id', id);
    if (error) throw error;
  }

  async removeAccount(id: string): Promise<void> {
    const { error } = await this.sb.from('financial_accounts').delete().eq('id', id);
    if (error) throw error;
  }

  async transactions(from: string, to: string): Promise<FinancialTransaction[]> {
    const { data, error } = await this.sb.from('financial_transactions')
      .select('*, category:categories!financial_transactions_category_id_fkey(name,color), cost_center:cost_centers!financial_transactions_cost_center_id_fkey(name)')
      .gte('occurred_on', from).lte('occurred_on', to).order('occurred_on', { ascending: false }).range(0, 4999);
    if (error) throw error;
    return data as unknown as FinancialTransaction[];
  }

  async createTransaction(input: TransactionInput): Promise<FinancialTransaction> {
    const { data, error } = await this.sb.from('financial_transactions').insert(input).select().single();
    if (error) throw error;
    return data as FinancialTransaction;
  }

  async removeTransaction(id: string): Promise<void> {
    const { error } = await this.sb.from('financial_transactions').delete().eq('id', id);
    if (error) throw error;
  }

  async vehicleOptions(): Promise<{ id: string; label: string }[]> {
    const { data, error } = await this.sb.from('vehicles').select('id, brand, model, plate, status').order('created_at', { ascending: false }).range(0, 1999);
    if (error) throw error;
    return (data ?? []).map((v) => ({ id: v.id as string, label: `${v.brand} ${v.model} ${v.plate ?? ''}`.trim() }));
  }

  async customerOptions(): Promise<{ id: string; label: string }[]> {
    const { data, error } = await this.sb.from('customers').select('id, name').order('name').range(0, 1999);
    if (error) throw error;
    return (data ?? []).map((c) => ({ id: c.id as string, label: c.name as string }));
  }

  async categories(): Promise<Category[]> {
    const { data, error } = await this.sb.from('categories').select('*').order('name');
    if (error) throw error;
    return data as Category[];
  }

  async costCenters(): Promise<CostCenter[]> {
    const { data, error } = await this.sb.from('cost_centers').select('*').order('name');
    if (error) throw error;
    return data as CostCenter[];
  }

  async cashFlow(from: string, to: string, period: 'day' | 'week' | 'month' | 'year'): Promise<CashFlowRow[]> {
    const { data, error } = await this.sb.rpc('cash_flow', { p_from: from, p_to: to, p_period: period });
    if (error) throw error;
    return data as CashFlowRow[];
  }

  async dre(from: string, to: string): Promise<DreResult> {
    const { data, error } = await this.sb.rpc('dre', { p_from: from, p_to: to });
    if (error) throw error;
    return data as DreResult;
  }

  // ---- bank reconciliation ----
  async statementLines(): Promise<BankStatementLine[]> {
    const { data, error } = await this.sb.from('bank_statement_lines').select('*').order('line_date', { ascending: false }).range(0, 4999);
    if (error) throw error;
    return data as BankStatementLine[];
  }

  async importStatement(lines: Pick<BankStatementLine, 'line_date' | 'description' | 'amount' | 'hash'>[]): Promise<void> {
    const { error } = await this.sb.from('bank_statement_lines').upsert(lines, { onConflict: 'company_id,hash', ignoreDuplicates: true });
    if (error) throw error;
  }

  async match(lineId: string, transactionId: string | null): Promise<void> {
    const { error } = await this.sb.from('bank_statement_lines').update({ matched_transaction_id: transactionId }).eq('id', lineId);
    if (error) throw error;
    if (transactionId) {
      const { error: txError } = await this.sb.from('financial_transactions').update({ reconciled: true }).eq('id', transactionId);
      if (txError) throw txError;
    }
  }

  async unmatch(line: BankStatementLine): Promise<void> {
    if (line.matched_transaction_id) await this.sb.from('financial_transactions').update({ reconciled: false }).eq('id', line.matched_transaction_id);
    await this.match(line.id, null);
  }

  async removeLine(id: string): Promise<void> {
    const { error } = await this.sb.from('bank_statement_lines').delete().eq('id', id);
    if (error) throw error;
  }

  private addMonths(iso: string, n: number): string {
    if (n === 0) return iso;
    const [y, m, d] = iso.split('-').map(Number);
    const target = new Date(y, m - 1 + n, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d, lastDay));
    return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
  }
}
