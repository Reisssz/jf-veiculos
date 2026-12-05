import { Injectable, inject } from '@angular/core';
import { AppRole, AuditLog, Category, Company, CostCenter, Profile, SalesGoal } from '../../core/models/models';
import { StorageService } from '../../core/services/storage.service';
import { SupabaseService } from '../../core/services/supabase.service';

export type CompanyInput = Pick<Company, 'name' | 'legal_name' | 'cnpj' | 'phone' | 'email' | 'address' | 'city' | 'state' | 'default_commission_pct' | 'tax_pct' | 'stale_stock_days' | 'document_alert_days'>;

export const BACKUP_TABLES = [
  'companies', 'profiles', 'vehicles', 'vehicle_costs', 'vehicle_damages', 'vehicle_documents', 'vehicle_status_history', 'customers', 'customer_interactions',
  'negotiations', 'trade_ins', 'negotiation_timeline', 'commissions', 'sales_goals', 'service_orders', 'service_items', 'categories', 'cost_centers',
  'financial_accounts', 'financial_transactions', 'bank_statement_lines',
] as const;

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly sb = inject(SupabaseService).client;
  private readonly storage = inject(StorageService);

  async updateCompany(id: string, input: CompanyInput): Promise<void> {
    const { error } = await this.sb.from('companies').update(input).eq('id', id);
    if (error) throw error;
  }

  async updateLogo(id: string, file: File): Promise<void> {
    const url = await this.storage.uploadCompanyLogo(file);
    const { error } = await this.sb.from('companies').update({ logo_url: url }).eq('id', id);
    if (error) throw error;
  }

  async categories(): Promise<Category[]> {
    const { data, error } = await this.sb.from('categories').select('*').order('kind').order('name');
    if (error) throw error;
    return data as Category[];
  }

  async saveCategory(id: string | null, input: Pick<Category, 'name' | 'kind' | 'color'>): Promise<void> {
    const { error } = id ? await this.sb.from('categories').update(input).eq('id', id) : await this.sb.from('categories').insert(input);
    if (error) throw error;
  }

  async removeCategory(id: string): Promise<void> {
    const { error } = await this.sb.from('categories').delete().eq('id', id);
    if (error) throw error;
  }

  async costCenters(): Promise<CostCenter[]> {
    const { data, error } = await this.sb.from('cost_centers').select('*').order('name');
    if (error) throw error;
    return data as CostCenter[];
  }

  async saveCostCenter(input: Pick<CostCenter, 'code' | 'name' | 'dre_group'>): Promise<void> {
    const { error } = await this.sb.from('cost_centers').insert(input);
    if (error) throw error;
  }

  async removeCostCenter(id: string): Promise<void> {
    const { error } = await this.sb.from('cost_centers').delete().eq('id', id);
    if (error) throw error;
  }

  async goals(): Promise<SalesGoal[]> {
    const { data, error } = await this.sb.from('sales_goals').select('*').order('month', { ascending: false }).limit(24);
    if (error) throw error;
    return data as SalesGoal[];
  }

  async saveGoal(month: string, targetAmount: number, targetUnits: number): Promise<void> {
    const { data: existing } = await this.sb.from('sales_goals').select('id').eq('month', month).is('seller_id', null).maybeSingle();
    const payload = { month, target_amount: targetAmount, target_units: targetUnits };
    const { error } = existing ? await this.sb.from('sales_goals').update(payload).eq('id', existing.id) : await this.sb.from('sales_goals').insert(payload);
    if (error) throw error;
  }

  async removeGoal(id: string): Promise<void> {
    const { error } = await this.sb.from('sales_goals').delete().eq('id', id);
    if (error) throw error;
  }

  async users(): Promise<Profile[]> {
    const { data, error } = await this.sb.from('profiles').select('*').order('full_name');
    if (error) throw error;
    return data as Profile[];
  }

  async updateUser(id: string, patch: Partial<Pick<Profile, 'role' | 'active' | 'commission_pct' | 'full_name' | 'phone'>>): Promise<void> {
    const { error } = await this.sb.from('profiles').update(patch).eq('id', id);
    if (error) throw error;
  }

  async inviteUser(input: { email: string; full_name: string; role: AppRole }): Promise<void> {
    const { data, error } = await this.sb.functions.invoke('invite-user', { body: { ...input, redirect_to: `${window.location.origin}/redefinir-senha` } });
    if (error) {
      const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
      throw new Error(detail?.error ?? error.message);
    }
    if (data?.error) throw new Error(data.error);
  }

  async auditLogs(table: string, limit = 200): Promise<AuditLog[]> {
    let q = this.sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit);
    if (table) q = q.eq('table_name', table);
    const { data, error } = await q;
    if (error) throw error;
    return data as AuditLog[];
  }

  async dump(table: (typeof BACKUP_TABLES)[number]): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.sb.from(table).select('*').range(from, from + 999);
      if (error) throw error;
      rows.push(...(data as Record<string, unknown>[]));
      if (data.length < 1000) break;
    }
    return rows;
  }
}
