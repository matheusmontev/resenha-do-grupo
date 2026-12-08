/**
 * Conferência ESTRUTURAL de um `Report` recebido do worker, antes de a UI publicá-lo.
 *
 * Confere tipos e tamanhos de tudo o que a tela usa (números finitos, textos, listas de 24/7 posições,
 * um perfil por pessoa na mesma ordem…). Não confere a coerência entre os números (isso é
 * `checkReport`, usado nos testes): um relatório real nunca deve ser recusado por uma regra estatística,
 * mas um relatório quebrado nunca deve substituir a última resenha válida.
 */
import type { Report } from '../core/types.ts';

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
/** Timestamp que o `Date` aceita (|ts| ≤ 8,64e15 ms): um número finito fora disso quebra a formatação. */
const MAX_DATE_MS = 8.64e15;
const isTs = (v: unknown): v is number => isNum(v) && Math.abs(v) <= MAX_DATE_MS;
const hasTs = (v: unknown, keys: readonly string[]): v is Rec => isRec(v) && keys.every((k) => isTs(v[k]));
/**
 * Lista DENSA: confere cada índice de 0 a `length - 1`, um por um, e recusa posição ausente.
 * `every`, `some`, `forEach` e `filter` pulam buracos de listas esparsas (`[a, , b]`, `new Array(24)`), e o
 * `postMessage` preserva esses buracos; um buraco quebraria a tela. Por isso nenhuma lista é conferida com
 * eles aqui.
 */
export function isDenseList(
  v: unknown,
  ok: (item: unknown, index: number) => boolean,
  length?: number,
): v is unknown[] {
  if (!Array.isArray(v) || (length !== undefined && v.length !== length)) return false;
  for (let i = 0; i < v.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(v, i) || !ok(v[i], i)) return false;
  }
  return true;
}

const isNumList = (v: unknown, length?: number): boolean => isDenseList(v, isNum, length);
const isStrList = (v: unknown): boolean => isDenseList(v, isStr);
const isCountList = (v: unknown): boolean =>
  isDenseList(v, (c) => isRec(c) && isStr(c.key) && isNum(c.count));
const hasNums = (v: unknown, keys: readonly string[]): v is Rec => isRec(v) && keys.every((k) => isNum(v[k]));
const hasStrs = (v: unknown, keys: readonly string[]): v is Rec => isRec(v) && keys.every((k) => isStr(v[k]));

const TOTALS = [
  'messages',
  'words',
  'media',
  'audios',
  'stickers',
  'deleted',
  'edited',
  'laughs',
  'emojis',
  'activeDays',
  'participants',
] as const;

const PERSON_NUMBERS = [
  'messages',
  'words',
  'chars',
  'avgWordsPerMessage',
  'deleted',
  'edited',
  'questions',
  'laughs',
  'laughRate',
  'emojis',
  'conversationStarts',
  'activeDays',
  'firstMessageAt',
  'lastMessageAt',
  'longestStreakDays',
  'longestMessageWords',
  'longestMonologue',
  'nightMessages',
  'earlyMessages',
] as const;

const MEDIA = ['image', 'video', 'audio', 'sticker', 'gif', 'document', 'other'] as const;
const EVENTS = ['joined', 'left', 'added', 'removed', 'renamed'] as const;

function isPerson(p: unknown): boolean {
  return (
    hasNums(p, PERSON_NUMBERS) &&
    hasTs(p, ['firstMessageAt', 'lastMessageAt']) &&
    isStr(p.name) &&
    p.name.length > 0 &&
    hasNums(p.media, MEDIA) &&
    isCountList(p.topEmojis) &&
    isCountList(p.topWords) &&
    (p.medianReplyMinutes === null || isNum(p.medianReplyMinutes)) &&
    isNumList(p.byHour, 24) &&
    isNumList(p.byWeekday, 7)
  );
}

function isPair(v: unknown): boolean {
  return (
    isRec(v) &&
    isCountList(v.starts) &&
    isCountList(v.goodMorning) &&
    isCountList(v.goodNight) &&
    isCountList(v.loveWords) &&
    isCountList(v.medianReplyMinutes) &&
    isNum(v.longestCallOrSilenceHours)
  );
}

function isStats(s: unknown): s is Rec & { people: unknown[] } {
  return (
    isRec(s) &&
    s.schemaVersion === 1 &&
    typeof s.isGroup === 'boolean' &&
    (s.title === undefined || isStr(s.title)) &&
    hasNums(s.range, ['start', 'end', 'days']) &&
    hasTs(s.range, ['start', 'end']) &&
    hasNums(s.totals, TOTALS) &&
    isDenseList(s.people, isPerson) &&
    s.people.length >= 2 &&
    isCountList(s.byMonth) &&
    isNumList(s.byWeekday, 7) &&
    isDenseList(s.heatmap, (row) => isNumList(row, 24), 7) &&
    isCountList(s.topWords) &&
    isCountList(s.topEmojis) &&
    isRec(s.busiestDay) &&
    isStr(s.busiestDay.date) &&
    isNum(s.busiestDay.count) &&
    hasStrs(s.longestStreak, ['start', 'end']) &&
    isNum(s.longestStreak.days) &&
    hasNums(s.longestSilence, ['start', 'end', 'hours']) &&
    hasTs(s.longestSilence, ['start', 'end']) &&
    isDenseList(s.replyPairs, (r) => hasStrs(r, ['from', 'to']) && isNum(r.count)) &&
    hasNums(s.events, EVENTS) &&
    // D2: conversa a dois tem exatamente 2 pessoas e as métricas da dupla (`pair`); grupo não tem `pair`.
    (s.isGroup ? s.pair === undefined : s.people.length === 2 && isPair(s.pair))
  );
}

function isTrophy(t: unknown): boolean {
  return (
    hasStrs(t, ['id', 'emoji', 'title', 'winner', 'valueLabel', 'phrase']) &&
    isStrList(t.coWinners) &&
    isNum(t.value)
  );
}

function isProfile(p: unknown, name: unknown): boolean {
  return (
    isRec(p) &&
    p.name === name &&
    hasStrs(p.archetype, ['id', 'emoji', 'title', 'description']) &&
    isDenseList(p.highlights, (h) => hasStrs(h, ['label', 'value'])) &&
    isStrList(p.trophyIds)
  );
}

/** `true` se `value` tem a forma completa de um `Report` que a UI consegue mostrar. Nunca lança. */
export function isReportShape(value: unknown): value is Report {
  try {
    if (!isRec(value) || !isStats(value.stats)) return false;
    const people = value.stats.people as Rec[];
    return (
      isDenseList(value.trophies, isTrophy) &&
      isDenseList(value.profiles, (p, i) => isProfile(p, people[i]?.name)) &&
      value.profiles.length === people.length
    );
  } catch {
    return false;
  }
}
