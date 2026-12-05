/** Pure financial rules, mirrored by the database view v_vehicle_financials and triggers. */

export interface VehicleProfitInput {
  salePrice: number;
  purchasePrice: number;
  workshop?: number;
  documentation?: number;
  maintenance?: number;
  preparation?: number;
  commission?: number;
  tax?: number;
  other?: number;
}

export interface VehicleProfit {
  totalCost: number;
  grossProfit: number;
  netProfit: number;
  marginPct: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function calcVehicleProfit(i: VehicleProfitInput): VehicleProfit {
  const extra = (i.workshop ?? 0) + (i.documentation ?? 0) + (i.maintenance ?? 0) + (i.preparation ?? 0)
    + (i.commission ?? 0) + (i.tax ?? 0) + (i.other ?? 0);
  const totalCost = round2(i.purchasePrice + extra);
  const netProfit = round2(i.salePrice - totalCost);
  return {
    totalCost,
    grossProfit: round2(i.salePrice - i.purchasePrice),
    netProfit,
    marginPct: i.salePrice > 0 ? round2((netProfit / i.salePrice) * 100) : 0,
  };
}

/** Customer pays the difference when positive; store pays when negative. */
export function calcTradeDifference(salePrice: number, tradeInTotal: number): number {
  return round2(salePrice - tradeInTotal);
}

export function splitInstallments(total: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count));
  const each = round2(total / n);
  const parts = Array<number>(n).fill(each);
  parts[n - 1] = round2(total - each * (n - 1));
  return parts;
}

export function calcCommission(salePrice: number, pct: number): number {
  return round2((salePrice * pct) / 100);
}

export type StockAge = 'ok' | 'warning' | 'critical';

export function stockAgeLevel(days: number, limit = 60): StockAge {
  if (days > limit) return 'critical';
  if (days > limit * 0.75) return 'warning';
  return 'ok';
}
