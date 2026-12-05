import { Injectable, inject } from '@angular/core';
import {
  NEGOTIATION_STATUS_LABELS, PAYMENT_LABELS, VEHICLE_STATUS_LABELS, VEHICLE_TYPE_LABELS,
} from '../../core/models/labels';
import { DashboardKpis, DreResult, FinancialAccount, Negotiation, VehicleFinancials } from '../../core/models/models';
import { ExportColumn } from '../../core/services/export.service';
import { SupabaseService } from '../../core/services/supabase.service';
import { formatCurrency, formatDate, formatMonth, formatNumber } from '../../core/utils/format';
import { dreSectionRows } from '../finance/dre.utils';

export type Row = Record<string, string | number | null>;

export interface ReportFilters {
  from: string;
  to: string;
  sellerId: string;
}

export interface ReportData {
  title: string;
  subtitle: string;
  filename: string;
  columns: ExportColumn<Row>[];
  rows: Row[];
  summary: [string, string][];
  sections?: { title: string; rows: [string, string][] }[];
  chart?: { labels: string[]; revenue: number[]; profit: number[] };
}

export type ReportId = 'profit' | 'monthly' | 'cashflow' | 'stock' | 'negotiations' | 'accounts' | 'commissions';

export const REPORTS: { id: ReportId; label: string; description: string; usesSeller?: boolean; usesPeriod: boolean }[] = [
  { id: 'profit', label: 'Lucro por veículo', description: 'Custo, lucro bruto, líquido e margem de cada veículo vendido.', usesPeriod: true },
  { id: 'monthly', label: 'Consolidado mensal', description: 'DRE do período, vendas e comparativo dos últimos 12 meses.', usesPeriod: true },
  { id: 'cashflow', label: 'Fluxo de caixa', description: 'Entradas, saídas e saldo por mês.', usesPeriod: true },
  { id: 'stock', label: 'Estoque', description: 'Idade, giro e valor investido nos veículos em estoque.', usesPeriod: false },
  { id: 'negotiations', label: 'Negociações e trocas', description: 'Funil, valores e veículos recebidos em troca.', usesPeriod: true, usesSeller: true },
  { id: 'accounts', label: 'Contas a pagar/receber', description: 'Todas as contas com vencimento no período.', usesPeriod: true },
  { id: 'commissions', label: 'Comissões por vendedor', description: 'Comissões geradas e situação de pagamento.', usesPeriod: true, usesSeller: true },
];

const col = (header: string, key: string, kind?: ExportColumn<Row>['kind']): ExportColumn<Row> => ({ header, value: (r) => r[key], kind });
const brl = formatCurrency;
const sum = (rows: Row[], key: string) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);

@Injectable({ providedIn: 'root' })
export class ReportsService {
  private readonly sb = inject(SupabaseService).client;

  async build(id: ReportId, f: ReportFilters): Promise<ReportData> {
    const period = `${formatDate(f.from)} a ${formatDate(f.to)}`;
    switch (id) {
      case 'profit': return this.profit(f, period);
      case 'monthly': return this.monthly(f, period);
      case 'cashflow': return this.cashflow(f, period);
      case 'stock': return this.stock();
      case 'negotiations': return this.negotiations(f, period);
      case 'accounts': return this.accounts(f, period);
      case 'commissions': return this.commissions(f, period);
    }
  }

  private async sold(f: ReportFilters): Promise<VehicleFinancials[]> {
    const { data, error } = await this.sb.from('v_vehicle_financials').select('*').eq('status', 'sold')
      .gte('sold_date', f.from).lte('sold_date', f.to).order('sold_date').range(0, 4999);
    if (error) throw error;
    return data as VehicleFinancials[];
  }

  private soldRows(vehicles: VehicleFinancials[]): Row[] {
    return vehicles.map((v) => ({
      sold_date: formatDate(v.sold_date), vehicle: `${v.brand} ${v.model} ${v.version ?? ''}`.trim(), plate: v.plate, days: v.days_in_stock,
      purchase: v.purchase_price, costs: v.costs_total, total_cost: v.total_cost, sale: v.sale_price, gross: v.gross_profit, net: v.net_profit, margin: v.margin_pct,
    }));
  }

  private readonly profitColumns: ExportColumn<Row>[] = [
    col('Venda', 'sold_date'), col('Veículo', 'vehicle'), col('Placa', 'plate'), col('Dias em estoque', 'days', 'number'),
    col('Compra', 'purchase', 'currency'), col('Custos', 'costs', 'currency'), col('Custo total', 'total_cost', 'currency'),
    col('Valor de venda', 'sale', 'currency'), col('Lucro bruto', 'gross', 'currency'), col('Lucro líquido', 'net', 'currency'), col('Margem %', 'margin', 'number'),
  ];

  private async profit(f: ReportFilters, period: string): Promise<ReportData> {
    const rows = this.soldRows(await this.sold(f));
    const revenue = sum(rows, 'sale');
    return {
      title: 'Lucro por veículo', subtitle: period, filename: `lucro-por-veiculo-${f.from}-a-${f.to}`, columns: this.profitColumns, rows,
      summary: [['Veículos vendidos', formatNumber(rows.length)], ['Faturamento', brl(revenue)], ['Custo total', brl(sum(rows, 'total_cost'))],
        ['Lucro líquido', brl(sum(rows, 'net'))], ['Margem média', revenue ? `${((sum(rows, 'net') / revenue) * 100).toFixed(1).replace('.', ',')}%` : '—']],
    };
  }

  private async monthly(f: ReportFilters, period: string): Promise<ReportData> {
    const [vehicles, dreRes, kpiRes] = await Promise.all([
      this.sold(f),
      this.sb.rpc('dre', { p_from: f.from, p_to: f.to }),
      this.sb.rpc('dashboard_kpis', { p_month: `${f.to.slice(0, 7)}-01` }),
    ]);
    if (dreRes.error) throw dreRes.error;
    if (kpiRes.error) throw kpiRes.error;
    const dre = dreRes.data as DreResult;
    const kpis = kpiRes.data as DashboardKpis;
    const rows = this.soldRows(vehicles);
    return {
      title: 'Relatório mensal consolidado', subtitle: period, filename: `consolidado-${f.from}-a-${f.to}`, columns: this.profitColumns, rows,
      summary: [['Faturamento', brl(dre.revenue)], ['Lucro bruto', brl(dre.gross_profit)], ['Lucro líquido', brl(dre.net_profit)],
        ['Margem líquida', `${dre.margin_pct.toString().replace('.', ',')}%`], ['Veículos vendidos', formatNumber(dre.units)],
        ['Patrimônio em estoque', brl(kpis.stock_equity)]],
      sections: [{ title: 'DRE', rows: dreSectionRows(dre) }],
      chart: { labels: kpis.revenue_by_month.map((m) => formatMonth(m.month)), revenue: kpis.revenue_by_month.map((m) => m.revenue), profit: kpis.revenue_by_month.map((m) => m.profit) },
    };
  }

  private async cashflow(f: ReportFilters, period: string): Promise<ReportData> {
    const { data, error } = await this.sb.rpc('cash_flow', { p_from: f.from, p_to: f.to, p_period: 'month' });
    if (error) throw error;
    const rows: Row[] = (data as { period: string; income: number; expense: number; balance: number }[]).map((r) => ({
      period: formatMonth(r.period.slice(0, 7)), income: r.income, expense: r.expense, balance: r.balance,
    }));
    return {
      title: 'Fluxo de caixa', subtitle: period, filename: `fluxo-de-caixa-${f.from}-a-${f.to}`, rows,
      columns: [col('Mês', 'period'), col('Entradas', 'income', 'currency'), col('Saídas', 'expense', 'currency'), col('Saldo', 'balance', 'currency')],
      summary: [['Entradas', brl(sum(rows, 'income'))], ['Saídas', brl(sum(rows, 'expense'))], ['Resultado', brl(sum(rows, 'balance'))]],
    };
  }

  private async stock(): Promise<ReportData> {
    const { data, error } = await this.sb.from('v_vehicle_financials').select('*').neq('status', 'sold').order('days_in_stock', { ascending: false }).range(0, 4999);
    if (error) throw error;
    const vehicles = data as VehicleFinancials[];
    const rows: Row[] = vehicles.map((v) => ({
      type: VEHICLE_TYPE_LABELS[v.type], vehicle: `${v.brand} ${v.model} ${v.version ?? ''}`.trim(), plate: v.plate, year: v.year_model, status: VEHICLE_STATUS_LABELS[v.status],
      entry: formatDate(v.entry_date), days: v.days_in_stock, invested: v.total_cost, asking: v.asking_price, margin: v.projected_profit,
    }));
    const avgDays = rows.length ? Math.round(sum(rows, 'days') / rows.length) : 0;
    return {
      title: 'Relatório de estoque', subtitle: `Posição em ${formatDate(new Date().toISOString().slice(0, 10))}`, filename: `estoque-${new Date().toISOString().slice(0, 10)}`, rows,
      columns: [col('Tipo', 'type'), col('Veículo', 'vehicle'), col('Placa', 'plate'), col('Ano', 'year'), col('Situação', 'status'), col('Entrada', 'entry'),
        col('Dias', 'days', 'number'), col('Investido', 'invested', 'currency'), col('Anunciado', 'asking', 'currency'), col('Margem proj.', 'margin', 'currency')],
      summary: [['Veículos em estoque', formatNumber(rows.length)], ['Idade média (giro)', `${avgDays} dias`], ['Valor investido', brl(sum(rows, 'invested'))],
        ['Valor anunciado', brl(sum(rows, 'asking'))], ['Parados > 60 dias', formatNumber(rows.filter((r) => Number(r['days']) > 60).length)]],
    };
  }

  private async negotiations(f: ReportFilters, period: string): Promise<ReportData> {
    let q = this.sb.from('negotiations')
      .select('*, customer:customers!negotiations_customer_id_fkey(name), vehicle:vehicles!negotiations_vehicle_id_fkey(brand,model,plate), seller:profiles!negotiations_seller_id_fkey(full_name), trade_ins(assigned_value, difference_direction, difference_amount, vehicle:vehicles(brand,model,plate))')
      .gte('created_at', `${f.from}T00:00:00`).lte('created_at', `${f.to}T23:59:59`).order('created_at');
    if (f.sellerId) q = q.eq('seller_id', f.sellerId);
    const { data, error } = await q.range(0, 4999);
    if (error) throw error;
    type N = Negotiation & { trade_ins: { assigned_value: number; difference_direction: string; difference_amount: number; vehicle: { brand: string; model: string; plate: string | null } | null }[] };
    const list = data as unknown as (N & { customer: { name: string } | null; seller: { full_name: string } | null })[];
    const rows: Row[] = list.map((n) => ({
      number: n.number, date: formatDate(n.created_at), customer: n.customer?.name ?? '', vehicle: `${n.vehicle?.brand ?? ''} ${n.vehicle?.model ?? ''} ${n.vehicle?.plate ?? ''}`.trim(),
      status: NEGOTIATION_STATUS_LABELS[n.status], payment: PAYMENT_LABELS[n.payment_method], seller: n.seller?.full_name ?? '', value: n.sale_price,
      trade: n.trade_ins.map((t) => `${t.vehicle?.brand} ${t.vehicle?.model} (${brl(t.assigned_value)})`).join('; '),
      trade_value: n.trade_ins.reduce((s, t) => s + t.assigned_value, 0),
    }));
    const won = list.filter((n) => n.status === 'won');
    return {
      title: 'Negociações e trocas', subtitle: period, filename: `negociacoes-${f.from}-a-${f.to}`, rows,
      columns: [col('Nº', 'number', 'number'), col('Data', 'date'), col('Cliente', 'customer'), col('Veículo', 'vehicle'), col('Situação', 'status'), col('Pagamento', 'payment'),
        col('Vendedor', 'seller'), col('Valor', 'value', 'currency'), col('Troca', 'trade'), col('Valor da troca', 'trade_value', 'currency')],
      summary: [['Negociações', formatNumber(list.length)], ['Vendidas', formatNumber(won.length)],
        ['Conversão', list.length ? `${Math.round((won.length / list.length) * 100)}%` : '—'], ['Valor vendido', brl(won.reduce((s, n) => s + n.sale_price, 0))],
        ['Valor recebido em trocas', brl(sum(rows.filter((r) => r['status'] === NEGOTIATION_STATUS_LABELS.won), 'trade_value'))]],
    };
  }

  private async accounts(f: ReportFilters, period: string): Promise<ReportData> {
    const { data, error } = await this.sb.from('financial_accounts').select('*, category:categories!financial_accounts_category_id_fkey(name), cost_center:cost_centers!financial_accounts_cost_center_id_fkey(name)')
      .gte('due_date', f.from).lte('due_date', f.to).order('due_date').range(0, 4999);
    if (error) throw error;
    const list = data as unknown as FinancialAccount[];
    const today = new Date().toISOString().slice(0, 10);
    const state = (a: FinancialAccount) => (a.status === 'paid' ? 'Pago' : a.status === 'canceled' ? 'Cancelado' : a.due_date < today ? 'Vencido' : 'Pendente');
    const rows: Row[] = list.map((a) => ({
      due: formatDate(a.due_date), kind: a.kind === 'payable' ? 'Pagar' : 'Receber', description: a.description, category: a.category?.name ?? '',
      center: a.cost_center?.name ?? '', status: state(a), amount: a.amount,
    }));
    const open = (kind: string) => rows.filter((r) => r['kind'] === kind && (r['status'] === 'Pendente' || r['status'] === 'Vencido'));
    return {
      title: 'Contas a pagar e receber', subtitle: period, filename: `contas-${f.from}-a-${f.to}`, rows,
      columns: [col('Vencimento', 'due'), col('Tipo', 'kind'), col('Descrição', 'description'), col('Categoria', 'category'), col('Centro de custo', 'center'), col('Situação', 'status'), col('Valor', 'amount', 'currency')],
      summary: [['A pagar em aberto', brl(sum(open('Pagar'), 'amount'))], ['A receber em aberto', brl(sum(open('Receber'), 'amount'))],
        ['Vencidas', formatNumber(rows.filter((r) => r['status'] === 'Vencido').length)]],
    };
  }

  private async commissions(f: ReportFilters, period: string): Promise<ReportData> {
    let q = this.sb.from('commissions')
      .select('*, seller:profiles(full_name), negotiation:negotiations(number, vehicle:vehicles!negotiations_vehicle_id_fkey(brand,model,plate))')
      .gte('created_at', `${f.from}T00:00:00`).lte('created_at', `${f.to}T23:59:59`).order('created_at');
    if (f.sellerId) q = q.eq('seller_id', f.sellerId);
    const { data, error } = await q.range(0, 4999);
    if (error) throw error;
    const list = data as unknown as { created_at: string; base_amount: number; pct: number; amount: number; status: string; seller: { full_name: string } | null; negotiation: { number: number; vehicle: { brand: string; model: string; plate: string | null } | null } | null }[];
    const rows: Row[] = list.map((c) => ({
      date: formatDate(c.created_at), seller: c.seller?.full_name ?? '', negotiation: `#${c.negotiation?.number ?? ''} ${c.negotiation?.vehicle?.brand ?? ''} ${c.negotiation?.vehicle?.model ?? ''}`.trim(),
      base: c.base_amount, pct: c.pct, amount: c.amount, status: c.status === 'paid' ? 'Paga' : 'Pendente',
    }));
    const bySeller = new Map<string, number>();
    for (const r of rows) bySeller.set(String(r['seller']), (bySeller.get(String(r['seller'])) ?? 0) + Number(r['amount']));
    return {
      title: 'Comissões por vendedor', subtitle: period, filename: `comissoes-${f.from}-a-${f.to}`, rows,
      columns: [col('Data', 'date'), col('Vendedor', 'seller'), col('Negociação', 'negotiation'), col('Base', 'base', 'currency'), col('%', 'pct', 'number'), col('Comissão', 'amount', 'currency'), col('Situação', 'status')],
      summary: [['Total de comissões', brl(sum(rows, 'amount'))], ['Pendentes', brl(sum(rows.filter((r) => r['status'] === 'Pendente'), 'amount'))],
        ...[...bySeller].map(([name, v]): [string, string] => [name, brl(v)])],
    };
  }
}
