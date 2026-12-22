import moment from 'moment';
import type { ReadStatementPage, StatementHeaderRead } from '@/shared/lib/document-ai/statement-schema';
import type { MergedStatement, MergedStatementHeader, MergedStatementRow, RowProblem } from './types';

const ISO = 'YYYY-MM-DD';

/** Fecha completa (DD/MM/YYYY, DD/MM/YY o YYYY-MM-DD) a ISO; null si no es válida. */
function parseFullDate(text: string | null): string | null {
  if (!text) return null;
  const value = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value);
  const local = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})$/.exec(value);
  let y: number;
  let m: number;
  let d: number;
  if (iso) {
    [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (local) {
    d = Number(local[1]);
    m = Number(local[2]);
    y = local[3].length === 2 ? 2000 + Number(local[3]) : Number(local[3]);
  } else {
    return null;
  }
  const parsed = moment({ year: y, month: m - 1, day: d });
  return parsed.isValid() && parsed.date() === d ? parsed.format(ISO) : null;
}

function parseRowDate(text: string, periodTo: string | null): string | null {
  const full = parseFullDate(text);
  if (full) return full;
  const short = /^(\d{1,2})[/\-.](\d{1,2})$/.exec(text.trim());
  if (!short || !periodTo) return null;
  const end = moment(periodTo, ISO);
  const day = Number(short[1]);
  const month = Number(short[2]);
  const year = month > end.month() + 1 ? end.year() - 1 : end.year();
  const parsed = moment({ year, month: month - 1, day });
  return parsed.isValid() && parsed.date() === day ? parsed.format(ISO) : null;
}

function firstNonNull<K extends keyof StatementHeaderRead>(
  headers: StatementHeaderRead[],
  key: K
): StatementHeaderRead[K] | null {
  for (const h of headers) if (h[key] !== null && h[key] !== undefined) return h[key];
  return null;
}

function lastNonNull<K extends keyof StatementHeaderRead>(
  headers: StatementHeaderRead[],
  key: K
): StatementHeaderRead[K] | null {
  return firstNonNull([...headers].reverse(), key);
}

/** Une las hojas leídas en un solo resumen: encabezado, renglones ordenados y fechas normalizadas. */
export function mergeStatementPages(pages: ReadStatementPage[]): MergedStatement {
  const sorted = [...pages].sort((a, b) => a.page - b.page);
  const headers = sorted.map((p) => p.header);
  const periodTo = parseFullDate(lastNonNull(headers, 'periodTo'));

  const header: MergedStatementHeader = {
    bankName: firstNonNull(headers, 'bankName'),
    accountNumber: firstNonNull(headers, 'accountNumber'),
    cbu: firstNonNull(headers, 'cbu'),
    periodFrom: parseFullDate(firstNonNull(headers, 'periodFrom')) ?? firstNonNull(headers, 'periodFrom'),
    periodTo: periodTo ?? lastNonNull(headers, 'periodTo'),
    openingBalance: firstNonNull(headers, 'openingBalance'),
    closingBalance: lastNonNull(headers, 'closingBalance'),
  };

  const rows: MergedStatementRow[] = sorted
    .flatMap((p) => p.rows)
    .sort((a, b) => a.page - b.page || a.line - b.line)
    .map((r) => {
      const { dateText, ...rest } = r;
      const date = parseRowDate(dateText, periodTo);
      const problems: RowProblem[] = [];
      if (!date) problems.push('DATE');
      if (r.amount === null) problems.push('AMOUNT');
      return { ...rest, key: `p${r.page}-l${r.line}`, date, problems };
    });

  return { header, rows };
}
