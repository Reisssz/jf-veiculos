import { calcCommission, calcTradeDifference, calcVehicleProfit, splitInstallments, stockAgeLevel } from './calc';

describe('vehicle profit rules', () => {
  it('computes gross profit, net profit and margin', () => {
    const p = calcVehicleProfit({ salePrice: 40000, purchasePrice: 30000, workshop: 1000, commission: 800 });
    expect(p.totalCost).toBe(31800);
    expect(p.grossProfit).toBe(10000);
    expect(p.netProfit).toBe(8200);
    expect(p.marginPct).toBe(20.5);
  });

  it('handles loss and zero sale price', () => {
    expect(calcVehicleProfit({ salePrice: 20000, purchasePrice: 25000 }).netProfit).toBe(-5000);
    expect(calcVehicleProfit({ salePrice: 0, purchasePrice: 100 }).marginPct).toBe(0);
  });

  it('calculates commission', () => {
    expect(calcCommission(40000, 2)).toBe(800);
    expect(calcCommission(33333.33, 2.5)).toBe(833.33);
  });
});

describe('trade-in difference', () => {
  it('is positive when the customer pays and negative when the store returns money', () => {
    expect(calcTradeDifference(40000, 12000)).toBe(28000);
    expect(calcTradeDifference(40000, 45000)).toBe(-5000);
    expect(calcTradeDifference(40000, 40000)).toBe(0);
  });
});

describe('installments', () => {
  it('puts rounding remainder on the last installment so the total is exact', () => {
    const parts = splitInstallments(23000, 3);
    expect(parts).toEqual([7666.67, 7666.67, 7666.66]);
    expect(parts.reduce((s, n) => s + n, 0)).toBeCloseTo(23000, 2);
  });

  it('never returns fewer than one installment', () => {
    expect(splitInstallments(100, 0)).toEqual([100]);
  });
});

describe('stock age', () => {
  it('flags vehicles above the limit', () => {
    expect(stockAgeLevel(10)).toBe('ok');
    expect(stockAgeLevel(50)).toBe('warning');
    expect(stockAgeLevel(61)).toBe('critical');
    expect(stockAgeLevel(31, 30)).toBe('critical');
  });
});
