import { COST_CATEGORY_LABELS } from '../../core/models/labels';
import { DreResult, VehicleCostCategory } from '../../core/models/models';
import { formatCurrency, formatPercent } from '../../core/utils/format';

export interface DreLine {
  label: string;
  value: number;
  level: 'total' | 'item' | 'result';
}

const COST_ORDER: VehicleCostCategory[] = ['workshop', 'documentation', 'maintenance', 'preparation', 'commission', 'tax', 'other'];

/** Flattens the DRE RPC result into display lines (shared by the screen and PDF export). */
export function dreLines(d: DreResult): DreLine[] {
  const lines: DreLine[] = [
    { label: `Receita de vendas (${d.units} veículo${d.units === 1 ? '' : 's'})`, value: d.revenue, level: 'total' },
    { label: '(−) Custo de aquisição dos veículos vendidos', value: -d.cogs, level: 'item' },
    { label: '(=) Lucro bruto', value: d.gross_profit, level: 'result' },
  ];
  for (const k of COST_ORDER) {
    if (d.vehicle_costs[k]) lines.push({ label: `(−) ${COST_CATEGORY_LABELS[k]}`, value: -d.vehicle_costs[k], level: 'item' });
  }
  for (const op of d.operating_expenses) lines.push({ label: `(−) Despesa: ${op.name}`, value: -op.amount, level: 'item' });
  lines.push({ label: '(=) Lucro líquido', value: d.net_profit, level: 'result' });
  return lines;
}

export function dreSectionRows(d: DreResult): [string, string][] {
  return [...dreLines(d).map((l): [string, string] => [l.label, formatCurrency(l.value)]), ['Margem líquida', formatPercent(d.margin_pct)]];
}
