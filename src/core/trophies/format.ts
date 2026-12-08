/**
 * Formatação em pt-BR para troféus e perfis (sempre com `Intl`; datas com `timeZone: 'UTC'`,
 * porque os timestamps são o horário de parede codificado como UTC — ver o topo de `types.ts`).
 *
 * Tudo aqui recebe só números: nenhum texto de mensagem passa por estas funções.
 */

const integerFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const decimalFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Inteiro em pt-BR ("32.481"). */
export const formatInteger = (n: number): string => integerFormat.format(n);

/** Número com até 1 casa decimal em pt-BR ("4,5"). */
export const formatDecimal = (n: number): string => decimalFormat.format(n);

/**
 * Fração 0..1 como porcentagem inteira em pt-BR ("35%"). Uma fração positiva que arredondaria para "0%"
 * vira "menos de 1%" (não esconde que existe).
 */
export function formatPercent(fraction: number): string {
  const shown = percentFormat.format(fraction);
  return fraction > 0 && shown === percentFormat.format(0) ? 'menos de 1%' : shown;
}

/** Escolhe singular só quando o número **exibido** é "1" (depois do arredondamento). */
const pick = (shown: string, singular: string, pluralForm: string) =>
  `${shown} ${shown === '1' ? singular : pluralForm}`;

/** "1 mensagem" / "2 mensagens" (inteiro, com separador de milhar). */
export function plural(n: number, singular: string, pluralForm: string): string {
  return pick(formatInteger(n), singular, pluralForm);
}

/** Como `plural`, com até 1 casa decimal: "1 palavra" (inclusive 1,04), "4,5 palavras". */
export function pluralDecimal(n: number, singular: string, pluralForm: string): string {
  return pick(formatDecimal(n), singular, pluralForm);
}

/** Maior timestamp que `Date` aceita (±8,64e15 ms). */
const MAX_DATE_MS = 8.64e15;

/** Timestamp que `Date`/`Intl` aceitam; fora disso `formatDate` lançaria `RangeError`. */
export const isValidDate = (ts: number): boolean => Number.isFinite(ts) && Math.abs(ts) <= MAX_DATE_MS;

/**
 * Contagem/valor válido (finito e ≥ 0) ou `NaN`. `NaN` se propaga nas contas e tira a pessoa da disputa.
 * `-0` vira `0` (senão o `Intl` escreveria "-0").
 */
export const valid = (n: number): number => (Number.isFinite(n) && n >= 0 ? (n === 0 ? 0 : n) : Number.NaN);

/**
 * Duração em minutos, legível: "menos de 1 min", "4 min", "1 h", "2 h 15 min".
 * Arredonda para o minuto mais próximo (abaixo de 1 min vira "menos de 1 min").
 */
export function formatMinutes(minutes: number): string {
  if (minutes < 1) return 'menos de 1 min';
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${formatInteger(rest)} min`;
  return rest === 0 ? `${formatInteger(hours)} h` : `${formatInteger(hours)} h ${rest} min`;
}

/**
 * Data longa em pt-BR a partir de um timestamp UTC de parede ("12 de março de 2024").
 * Confira `isValidDate` antes: fora da faixa do `Date` o `Intl` lança `RangeError`.
 */
export const formatDate = (ts: number): string => dateFormat.format(ts);

/** Nomes dos dias da semana (0 = domingo), como em `byWeekday`. */
export const WEEKDAY_NAMES = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;
