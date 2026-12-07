import type { Count } from '../types.ts';
import { DAY_MS } from './constants.ts';

/**
 * Datas no calendário "de parede" (timestamps codificados como UTC; leia sempre com `getUTC*`).
 * Um dia é representado pelo seu índice: `Math.floor(ts / DAY_MS)` (dias desde 1970-01-01).
 */

/** Índice do dia de um timestamp. */
export const dayIndex = (ts: number): number => Math.floor(ts / DAY_MS);

/** Índice do dia → 'AAAA-MM-DD'. */
export function isoDate(day: number): string {
  const d = new Date(day * DAY_MS);
  return `${yearString(d.getUTCFullYear())}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const yearString = (y: number): string => String(y).padStart(4, '0');

/** Timestamp → 'AAAA-MM'. */
export function monthKeyOf(ts: number): string {
  const d = new Date(ts);
  return `${yearString(d.getUTCFullYear())}-${pad(d.getUTCMonth() + 1)}`;
}

/** Número sequencial do mês (ano × 12 + mês), para indexar `byMonth` sem `Date`. */
export function monthNumber(ts: number): number {
  const d = new Date(ts);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

/** Mensagens por mês, em ordem cronológica, de `start` a `end`, incluindo meses com 0. */
export function buildByMonth(start: number, end: number, perMonth: ReadonlyMap<number, number>): Count[] {
  const first = monthNumber(start);
  const last = monthNumber(end);
  const result: Count[] = [];
  for (let m = first; m <= last; m++) {
    const year = Math.floor(m / 12);
    const month = m - year * 12;
    result.push({ key: monthKeyOf(Date.UTC(year, month, 1)), count: perMonth.get(m) ?? 0 });
  }
  return result;
}

/** Maior sequência de dias seguidos. */
export interface Streak {
  /** Índice do primeiro dia. */
  start: number;
  /** Índice do último dia. */
  end: number;
  /** Duração em dias (inclusivo). */
  days: number;
}

/**
 * Maior sequência de dias seguidos em `days` (índices de dia em ordem crescente, sem repetição).
 * Empate → a sequência mais antiga. Lista vazia → `null`.
 */
export function longestStreak(days: readonly number[]): Streak | null {
  let best: Streak | null = null;
  let runStart = 0;
  for (let i = 0; i < days.length; i++) {
    const day = days[i]!;
    if (i === 0 || day !== days[i - 1]! + 1) runStart = day;
    const length = day - runStart + 1;
    if (!best || length > best.days) best = { start: runStart, end: day, days: length };
  }
  return best;
}

/** Dia com mais mensagens (`perDay`: índice do dia → mensagens). Empate → o dia mais antigo. */
export function busiestDay(perDay: ReadonlyMap<number, number>): { day: number; count: number } | null {
  let best: { day: number; count: number } | null = null;
  for (const [day, count] of perDay) {
    if (!best || count > best.count || (count === best.count && day < best.day)) best = { day, count };
  }
  return best;
}
