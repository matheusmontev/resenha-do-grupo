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

/** Fração 0..1 como porcentagem inteira em pt-BR ("35%"). */
export const formatPercent = (fraction: number): string => percentFormat.format(fraction);

/** "1 mensagem" / "2 mensagens" (com separador de milhar). */
export function plural(n: number, singular: string, pluralForm: string): string {
  return `${formatInteger(n)} ${n === 1 ? singular : pluralForm}`;
}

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

/** Data longa em pt-BR a partir de um timestamp UTC de parede ("12 de março de 2024"). */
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
