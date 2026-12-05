import { parseBankStatement, parseCsv, parseMoney, parseStatementDate } from './csv';

describe('bank statement CSV', () => {
  it('parses Brazilian money formats', () => {
    expect(parseMoney('1.234,56')).toBe(1234.56);
    expect(parseMoney('-R$ 10,00')).toBe(-10);
    expect(parseMoney('(100,00)')).toBe(-100);
    expect(parseMoney('1,234.56')).toBe(1234.56);
    expect(parseMoney('abc')).toBeNull();
  });

  it('parses dates in dd/mm/yyyy and ISO', () => {
    expect(parseStatementDate('05/03/2026')).toBe('2026-03-05');
    expect(parseStatementDate('2026-03-05')).toBe('2026-03-05');
    expect(parseStatementDate('x')).toBeNull();
  });

  it('handles quoted fields and semicolon delimiters', () => {
    expect(parseCsv('a;b\n"x;y";2')).toEqual([['a', 'b'], ['x;y', '2']]);
  });

  it('imports a signed-amount statement and deduplicates identical rows with a counter', () => {
    const csv = 'Data;Descrição;Valor\n01/03/2026;PIX recebido;1.500,00\n02/03/2026;Tarifa;-25,90\n02/03/2026;Tarifa;-25,90';
    const lines = parseBankStatement(csv);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatchObject({ line_date: '2026-03-02', amount: -25.9, description: 'Tarifa' });
    expect(new Set(lines.map((l) => l.hash)).size).toBe(3);
  });

  it('supports separate credit and debit columns', () => {
    const csv = 'Data,Histórico,Crédito,Débito\n2026-03-01,Venda,1000.00,\n2026-03-02,Aluguel,,3000.00';
    const lines = parseBankStatement(csv);
    expect(lines.map((l) => l.amount)).toEqual([1000, -3000]);
  });

  it('fails clearly when columns are missing', () => {
    expect(() => parseBankStatement('foo;bar\n1;2')).toThrow(/colunas/);
  });
});
