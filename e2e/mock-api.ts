import { Page, Route } from '@playwright/test';
import { environment } from '../src/environments/environment';

const SUPABASE = environment.supabaseUrl.replace(/\/$/, '');
const STORAGE_KEY = `sb-${new URL(SUPABASE).hostname.split('.')[0]}-auth-token`;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

export const PROFILE = {
  id: 'u-1', company_id: 'c-1', full_name: 'Ana Souza', role: 'admin', phone: null, avatar_url: null, commission_pct: null, active: true, created_at: '2026-01-01T00:00:00Z',
  company: { id: 'c-1', name: 'JF Veículos', legal_name: 'JF Veículos Ltda', cnpj: '11.222.333/0001-81', phone: null, email: null, address: null, city: 'São Paulo', state: 'SP', logo_url: null, default_commission_pct: 2, tax_pct: 0, stale_stock_days: 60, document_alert_days: 30 },
};

const vehicle = (i: number, over: Record<string, unknown> = {}) => ({
  id: `v-${i}`, company_id: 'c-1', type: 'car', brand: ['Volkswagen', 'Chevrolet', 'Toyota'][i % 3], model: ['Gol', 'Onix', 'Corolla'][i % 3], version: '1.0', year_manufacture: 2020, year_model: 2021,
  plate: `ABC1D2${i}`, chassis: null, renavam: null, color: 'Branco', fuel: 'flex', transmission: 'manual', mileage: 45000, condition: 'used', status: 'available', purchase_price: 40000, asking_price: 52000,
  sale_price: null, entry_date: '2026-10-01', sold_date: null, supplier: null, notes: null, ipva_due_date: null, licensing_due_date: null, created_at: '2026-10-01T00:00:00Z',
  workshop_cost: 1000, documentation_cost: 300, maintenance_cost: 0, preparation_cost: 700, commission_cost: 0, tax_cost: 0, other_cost: 0, costs_total: 2000, total_cost: 42000, invested_cost: 2000,
  gross_profit: null, net_profit: null, margin_pct: null, projected_profit: 10000, projected_margin_pct: 19.23, days_in_stock: 20 + i * 30, cover_thumb_path: null, cover_path: null, ...over,
});

export const VEHICLES = [vehicle(0), vehicle(1), vehicle(2, { status: 'in_preparation' }), vehicle(3, { days_in_stock: 95 }),
  vehicle(4, { status: 'sold', sale_price: 50000, sold_date: '2026-12-01', gross_profit: 10000, net_profit: 6000, margin_pct: 12, days_in_stock: 40 })];

const KPIS = {
  stock_count: 12, stock_asking_value: 640000, stock_equity: 520000, sold_month: 4, revenue_month: 238000, vehicle_profit_month: 41000, operating_expenses_month: 12000, net_profit_month: 29000,
  avg_ticket: 59500, avg_turnover_days: 41, payable_due: 8300, receivable_due: 21000, payable_overdue_count: 1, receivable_overdue_count: 2,
  stock_by_status: [{ status: 'available', count: 8 }, { status: 'reserved', count: 2 }, { status: 'in_preparation', count: 2 }, { status: 'sold', count: 30 }],
  revenue_by_month: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, revenue: 120000 + i * 9000, profit: 15000 + i * 2200, units: 3 + (i % 4) })),
  top_vehicles: [{ id: 'v-0', label: 'Toyota Corolla ABC1D23', net_profit: 14000, margin_pct: 12.5 }],
  top_sellers: [{ seller_id: 'u-1', name: 'Ana Souza', units: 4, revenue: 238000 }],
  funnel: [{ stage: 'lead', count: 40 }, { stage: 'visit', count: 26 }, { stage: 'proposal', count: 14 }, { stage: 'negotiating', count: 9 }, { stage: 'won', count: 6 }],
};

const DRE = { units: 4, revenue: 238000, cogs: 180000, gross_profit: 58000, vehicle_costs: { workshop: 6000, documentation: 1200, maintenance: 0, preparation: 3000, commission: 4760, tax: 0, other: 0 }, vehicle_costs_total: 14960, operating_expenses: [{ name: 'Operacional', amount: 12000 }], operating_expenses_total: 12000, net_profit: 31040, margin_pct: 13.04 };

/** Logs in with a fake session and answers the Supabase REST API with canned data. */
export async function mockBackend(page: Page, role = 'admin'): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u-1', exp, role: 'authenticated' })}.sig`,
    refresh_token: 'refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer',
    user: { id: 'u-1', aud: 'authenticated', email: 'ana@jf.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
  await page.addInitScript(([key, s]) => localStorage.setItem(key as string, JSON.stringify(s)), [STORAGE_KEY, session]);

  await page.route(`${SUPABASE}/**`, async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const wantsObject = (route.request().headers()['accept'] ?? '').includes('pgrst.object');
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rows = (list: unknown[]) => json(wantsObject ? list[0] ?? null : list);

    if (path.endsWith('/rest/v1/profiles')) return rows([{ ...PROFILE, role }]);
    if (path.endsWith('/rest/v1/companies')) return rows([PROFILE.company]);
    if (path.endsWith('/rpc/dashboard_kpis')) return json(KPIS);
    if (path.endsWith('/rpc/generate_alerts')) return json(0);
    if (path.endsWith('/rpc/dre')) return json(DRE);
    if (path.endsWith('/rpc/cash_flow')) return json([{ period: '2026-12-01', income: 52000, expense: 18500, balance: 33500 }]);
    if (path.endsWith('/v_vehicle_financials')) return rows(VEHICLES);
    if (path.includes('/rest/v1/notifications')) return json([{ id: 'n-1', kind: 'account_overdue', title: 'Conta vencida', body: 'Aluguel – R$ 6500.00', link: '/financeiro/contas', read_at: null, created_at: '2026-12-01T10:00:00Z' }]);
    if (path.includes('/rest/v1/')) return rows([]);
    return json({});
  });
}
