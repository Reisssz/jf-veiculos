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
}
