export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\ufeff/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) && firstLine.includes(';') ? ';' : firstLine.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** Accepts "1.234,56", "1,234.56", "-12,5", "(100,00)", "R$ 10,00". */
export function parseMoney(value: string): number | null {
  let s = value.replace(/[R$\s]/g, '');
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { negative = !negative; s = s.slice(1); }
  if (s.endsWith('-')) { negative = !negative; s = s.slice(0, -1); }
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

export function parseStatementDate(value: string): string | null {
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(value);
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

export interface StatementLine {
  line_date: string;
  description: string;
  amount: number;
  hash: string;
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Bank CSV -> signed lines (credits positive, debits negative). Throws when columns can't be identified. */
export function parseBankStatement(text: string): StatementLine[] {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('Arquivo vazio ou sem linhas de dados.');
  const header = rows[0].map(norm);
  const find = (...names: string[]) => header.findIndex((h) => names.some((n) => h.includes(n)));
  const iDate = find('data', 'date');
  const iDesc = find('descri', 'historico', 'memo', 'lancamento');
  const iAmount = find('valor', 'amount');
  const iCredit = find('credito');
  const iDebit = find('debito');
  if (iDate < 0 || (iAmount < 0 && iCredit < 0 && iDebit < 0)) {
    throw new Error('Não encontrei as colunas de data e valor. Use cabeçalhos como "Data", "Descrição" e "Valor".');
  }

  const seen = new Map<string, number>();
  const out: StatementLine[] = [];
  for (const r of rows.slice(1)) {
    const date = parseStatementDate(r[iDate] ?? '');
    let amount: number | null = null;
    if (iAmount >= 0) amount = parseMoney(r[iAmount] ?? '');
    else {
      const credit = parseMoney(r[iCredit] ?? '') ?? 0;
      const debit = parseMoney(r[iDebit] ?? '') ?? 0;
      amount = credit - Math.abs(debit);
    }
    if (!date || amount === null || amount === 0) continue;
    const description = (iDesc >= 0 ? r[iDesc] : '') || 'Sem descrição';
    const base = `${date}|${amount}|${description}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({ line_date: date, description, amount, hash: `${base}|${n}` });
  }
  return out;
}
