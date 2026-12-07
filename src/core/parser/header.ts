import type { ExportPlatform } from '../types.ts';

/*
 * Cabeçalhos de linha (data e hora) das exportações. As linhas chegam aqui já sem caracteres de
 * direção no começo e com U+202F/U+00A0 trocados por espaço.
 *
 * Android: `07/12/2026 14:05 - `, `07/12/26 14:05 - `, `07/12/2026, 2:05 PM - `, `… 2:05 p.m. - `
 * iPhone:  `[07/12/2026, 14:05:33] `, `[07/12/26 14:05] `, `[07/12/2026, 2:05:33 PM] `
 *
 * Os padrões são ancorados e só têm quantificadores limitados ({1,2}, ?), então não há backtracking
 * catastrófico.
 */
const AMPM = '(?: ?([AaPp])\\.? ?[Mm]\\.?)?';
const DATE = '(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2}),? ';
const TIME = '(\\d{1,2}):(\\d{2})(?::(\\d{2}))?';

const ANDROID_HEADER = new RegExp(`^${DATE}${TIME}${AMPM} [-–] `);
const IOS_HEADER = new RegExp(`^\\[${DATE}${TIME}${AMPM}\\] `);

/** Resultado de casar o cabeçalho de uma linha. */
export type HeaderMatch =
  /** Data e hora válidas em dd/mm. */
  | { ok: true; ts: number; rest: string }
  /** Parece cabeçalho, mas o mês passa de 12 com o dia ≤ 12: sinal de exportação mm/dd (inglês). */
  | { ok: false; reason: 'month_first'; rest: string }
  /** Parece cabeçalho, mas a data/hora é impossível: tratada como texto comum. */
  | { ok: false; reason: 'invalid'; rest: string };

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function headerRegex(platform: ExportPlatform): RegExp {
  return platform === 'android' ? ANDROID_HEADER : IOS_HEADER;
}

/** Descobre a plataforma pela primeira linha que parece cabeçalho; `null` se nenhuma. */
export function detectPlatform(line: string): ExportPlatform | null {
  if (line.charCodeAt(0) === 91 /* [ */) return IOS_HEADER.test(line) ? 'ios' : null;
  return ANDROID_HEADER.test(line) ? 'android' : null;
}

/** Casa o cabeçalho da linha no formato da plataforma; `null` se a linha não começa com data/hora. */
export function matchHeader(line: string, platform: ExportPlatform): HeaderMatch | null {
  const m = headerRegex(platform).exec(line);
  if (!m) return null;
  const rest = line.slice(m[0].length);

  const day = Number(m[1]);
  const month = Number(m[2]);
  const yearRaw = m[3] ?? '';
  const year = yearRaw.length === 2 ? 2000 + Number(yearRaw) : Number(yearRaw);
  let hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  const ampm = m[7];

  if (month > 12) {
    return day >= 1 && day <= 12 && month <= 31
      ? { ok: false, reason: 'month_first', rest }
      : { ok: false, reason: 'invalid', rest };
  }
  if (month < 1 || day < 1) return { ok: false, reason: 'invalid', rest };
  const maxDay = month === 2 && !isLeap(year) ? 28 : (DAYS_IN_MONTH[month - 1] ?? 31);
  if (day > maxDay) return { ok: false, reason: 'invalid', rest };

  if (ampm !== undefined) {
    if (hour < 1 || hour > 12) return { ok: false, reason: 'invalid', rest };
    const pm = ampm === 'p' || ampm === 'P';
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  } else if (hour > 23) {
    return { ok: false, reason: 'invalid', rest };
  }
  if (minute > 59 || second > 59) return { ok: false, reason: 'invalid', rest };

  return { ok: true, ts: Date.UTC(year, month - 1, day, hour, minute, second), rest };
}
