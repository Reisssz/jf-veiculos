import { addDays, brDateToIso, formatCurrency, formatDate, maskCnpj, maskCpf, maskDate, maskPhone, normalizePlate, obfuscateDocument } from './format';

const nbsp = /\u00a0/g;

describe('format helpers (pt-BR)', () => {
  it('formats currency as BRL', () => {
    expect(formatCurrency(1234.5).replace(nbsp, ' ')).toBe('R$ 1.234,50');
    expect(formatCurrency(null).replace(nbsp, ' ')).toBe('R$ 0,00');
  });

  it('formats date-only strings without timezone shifts', () => {
    expect(formatDate('2026-03-01')).toBe('01/03/2026');
    expect(formatDate(null)).toBe('—');
  });

  it('parses dd/mm/aaaa and rejects impossible dates', () => {
    expect(brDateToIso('29/02/2024')).toBe('2024-02-29');
    expect(brDateToIso('31/04/2025')).toBeNull();
    expect(brDateToIso('1/1/2025')).toBeNull();
  });

  it('adds days across month boundaries', () => {
    expect(addDays('2026-01-30', 3)).toBe('2026-02-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('masks CPF, CNPJ, phone and date progressively', () => {
    expect(maskCpf('52998224725')).toBe('529.982.247-25');
    expect(maskCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(maskPhone('11988887777')).toBe('(11) 98888-7777');
    expect(maskPhone('1133334444')).toBe('(11) 3333-4444');
    expect(maskDate('01022026')).toBe('01/02/2026');
  });

  it('normalizes plates and hides personal documents in lists', () => {
    expect(normalizePlate('abc-1d23')).toBe('ABC1D23');
    expect(obfuscateDocument('529.982.247-25')).toBe('***.982.***-25');
  });
});
