import { Injectable, inject } from '@angular/core';
import { DashboardKpis } from '../../core/models/models';
import { SupabaseService } from '../../core/services/supabase.service';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly sb = inject(SupabaseService).client;

  async kpis(monthIso: string): Promise<DashboardKpis> {
    const { data, error } = await this.sb.rpc('dashboard_kpis', { p_month: monthIso });
    if (error) throw error;
    return data as DashboardKpis;
  }

  /** Cash in/out of the month (same source as Financeiro > Entradas e saídas). */
  async cashTotals(yyyyMm: string): Promise<{ income: number; expense: number }> {
    const [y, m] = yyyyMm.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    const { data, error } = await this.sb.rpc('cash_flow', { p_from: `${yyyyMm}-01`, p_to: `${yyyyMm}-${String(last).padStart(2, '0')}`, p_period: 'month' });
    if (error) throw error;
    const rows = data as { income: number; expense: number }[];
    return { income: rows.reduce((s, r) => s + r.income, 0), expense: rows.reduce((s, r) => s + r.expense, 0) };
  }
}
