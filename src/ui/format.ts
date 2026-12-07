/**
 * Formatação em pt-BR para a UI.
 *
 * Regra dos timestamps (topo de `src/core/types.ts`): todo `ts` é o horário de parede codificado como UTC,
 * então TODA formatação de data usa `timeZone: 'UTC'`. Nunca use `getHours()`/`getDay()` locais aqui.
 * Sem DOM: estas funções também podem ser usadas pela Tarefa 7 (cards) e pela Tarefa 8 (link).
 */

const numberFormat = new Intl.NumberFormat('pt-BR');
const decimalFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long' });
const monthShortFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' });
const monthLongFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** Texto para valor ausente ou inválido (`NaN`, `Infinity`). */
export const MISSING = '—';

/** "32.481"; `—` se não for finito. */
export function formatNumber(n: number): string {
  return Number.isFinite(n) ? numberFormat.format(n) : MISSING;
}

/** "2,5" (no máximo 1 casa decimal); `—` se não for finito. */
export function formatDecimal(n: number): string {
  return Number.isFinite(n) ? decimalFormat.format(n) : MISSING;
}

/**
 * "37%" a partir de uma fração (0 a 1). Fatias pequenas, mas não nulas, viram "<1%";
 * quase tudo (mas não 100%) vira ">99%"; valor não finito vira `—`.
 */
export function formatPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return MISSING;
  if (fraction > 0 && fraction < 0.01) return '<1%';
  if (fraction < 1 && fraction >= 0.995) return '>99%';
  return percentFormat.format(fraction);
}

/** Fração segura (0 quando o total é 0; `NaN` se algum valor não for finito, para virar `—`). */
export function share(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total)) return Number.NaN;
  return total > 0 ? part / total : 0;
}

/** "1 mensagem" / "2.400 mensagens". */
export function plural(n: number, singular: string, pluralForm: string): string {
  return `${formatNumber(n)} ${n === 1 ? singular : pluralForm}`;
}

/** Remove o ponto final das abreviações de mês ("dez." → "dez"). */
function stripDot(s: string): string {
  return s.replace(/\.$/, '');
}

/** Data de um timestamp: "1 de dez. de 2025". */
export function formatDate(ts: number): string {
  return Number.isFinite(ts) ? dateFormat.format(new Date(ts)) : MISSING;
}

/** Data e hora de um timestamp: "10 de ago. de 2026, 01:12". */
export function formatDateTime(ts: number): string {
  return Number.isFinite(ts) ? dateTimeFormat.format(new Date(ts)) : MISSING;
}

/** Converte 'AAAA-MM-DD' em timestamp UTC (meia-noite). `NaN` se inválido. */
export function isoDayToTs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** 'AAAA-MM-DD' → "16 de fev. de 2026". Devolve o texto original se não for uma data válida. */
export function formatIsoDay(day: string): string {
  const ts = isoDayToTs(day);
  return Number.isNaN(ts) ? day : formatDate(ts);
}

/** 'AAAA-MM-DD' → "segunda-feira". Vazio se inválido. */
export function weekdayOfIsoDay(day: string): string {
  const ts = isoDayToTs(day);
  return Number.isNaN(ts) ? '' : weekdayFormat.format(new Date(ts));
}

function monthKeyToTs(key: string): number {
  return Date.parse(`${key}-01T00:00:00Z`);
}

/** 'AAAA-MM' → "fev". */
export function formatMonthShort(key: string): string {
  const ts = monthKeyToTs(key);
  return Number.isNaN(ts) ? key : stripDot(monthShortFormat.format(new Date(ts)));
}

/** 'AAAA-MM' → "fevereiro de 2026". */
export function formatMonthLong(key: string): string {
  const ts = monthKeyToTs(key);
  return Number.isNaN(ts) ? key : monthLongFormat.format(new Date(ts));
}

/** Ano de 'AAAA-MM' ("2026"). */
export function monthYear(key: string): string {
  return key.slice(0, 4);
}

/** Dias da semana, 0 = domingo. */
export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
export const WEEKDAYS_LONG = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

/**
 * Duração em minutos: "menos de 1 min", "2,5 min", "1 h 20 min".
 * Arredonda para a unidade exibida ANTES de decompor: 59,96 min → "1 h" (nunca "60 min"),
 * 119,6 min → "2 h" (nunca "1 h 60 min").
 */
export function formatMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return MISSING;
  if (minutes < 1) return 'menos de 1 min';
  const tenths = Math.round(minutes * 10) / 10;
  if (tenths < 60) return `${formatDecimal(tenths)} min`;
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * Duração em horas: "0 h", "2 min" (abaixo de 1 h), "38,5 h", "2 dias e 6 h".
 * Arredonda antes de decompor: 71,6 h → "3 dias" (nunca "2 dias e 24 h").
 */
export function formatHours(hours: number): string {
  if (!Number.isFinite(hours) || hours < 0) return MISSING;
  if (hours === 0) return '0 h';
  if (hours < 1) return formatMinutes(hours * 60);
  const tenths = Math.round(hours * 10) / 10;
  if (tenths < 48) return `${formatDecimal(tenths)} h`;
  const total = Math.round(hours);
  const days = Math.floor(total / 24);
  const rest = total % 24;
  const dayText = plural(days, 'dia', 'dias');
  return rest === 0 ? dayText : `${dayText} e ${rest} h`;
}

/** Hora do dia "23h". */
export function formatHour(h: number): string {
  return `${h}h`;
}

/** Índice do maior valor (o primeiro, em caso de empate); -1 se vazio. */
export function argMax(values: readonly number[]): number {
  let best = -1;
  let bestValue = -Infinity;
  values.forEach((v, i) => {
    if (v > bestValue) {
      best = i;
      bestValue = v;
    }
  });
  return best;
}
