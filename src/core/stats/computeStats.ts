import type {
  ChatStats,
  Count,
  MediaCounts,
  Message,
  PairStats,
  ParsedChat,
  PersonStats,
  SystemEvent,
} from '../types.ts';
import { CONVERSATION_GAP_MS, DAY_MS, HOUR_MS, TOP_LIMITS } from './constants.ts';
import { extractEmojis } from './emoji.ts';
import { pairFlags } from './pair.ts';
import {
  collate,
  compareCodeUnits,
  compareNames,
  increment,
  medianMinutes,
  round,
  topCounts,
} from './rank.ts';
import { analyzeText, countChars, isQuestion } from './text.ts';
import { buildByMonth, busiestDay, dayIndex, isoDate, longestStreak, monthNumber } from './time.ts';
import { MEDIA_FIELD, validateChat } from './validate.ts';

/** Acumuladores de uma pessoa durante a passada pelas mensagens. */
interface PersonAcc {
  name: string;
  messages: number;
  textMessages: number;
  words: number;
  chars: number;
  media: MediaCounts;
  deleted: number;
  edited: number;
  questions: number;
  laughs: number;
  emojis: number;
  emojiCounts: Map<string, number>;
  wordCounts: Map<string, number>;
  starts: number;
  replyGaps: number[];
  byHour: number[];
  byWeekday: number[];
  /** Dias com mensagem, em ordem crescente, sem repetição. */
  days: number[];
  first: number;
  last: number;
  longestMessageWords: number;
  longestMonologue: number;
  goodMorning: number;
  goodNight: number;
  love: number;
}

function newPerson(name: string, ts: number): PersonAcc {
  return {
    name,
    messages: 0,
    textMessages: 0,
    words: 0,
    chars: 0,
    media: { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 },
    deleted: 0,
    edited: 0,
    questions: 0,
    laughs: 0,
    emojis: 0,
    emojiCounts: new Map(),
    wordCounts: new Map(),
    starts: 0,
    replyGaps: [],
    byHour: new Array<number>(24).fill(0),
    byWeekday: new Array<number>(7).fill(0),
    days: [],
    first: ts,
    last: ts,
    longestMessageWords: 0,
    longestMonologue: 0,
    goodMorning: 0,
    goodNight: 0,
    love: 0,
  };
}

/**
 * Mensagens em ordem cronológica. O contrato já pede essa ordem, mas exportações reais às vezes têm
 * horários fora de ordem (mensagem enviada offline). Nesse caso ordenamos uma cópia por `ts` com `sort`
 * estável: timestamps iguais mantêm a ordem do arquivo (D3). A entrada nunca é alterada.
 */
function chronological(messages: readonly Message[]): readonly Message[] {
  for (let i = 1; i < messages.length; i++) {
    if (messages[i]!.ts < messages[i - 1]!.ts) return [...messages].sort((a, b) => a.ts - b.ts);
  }
  return messages;
}

/** Contagem dos eventos de sistema relevantes (outros tipos são ignorados). */
function countEvents(events: readonly SystemEvent[]): ChatStats['events'] {
  const result = { joined: 0, left: 0, added: 0, removed: 0, renamed: 0 };
  for (const event of events) {
    if (Object.hasOwn(result, event.kind)) result[event.kind as keyof typeof result]++;
  }
  return result;
}

/** Respostas por par: `from` → (`to` → quantidade). Mapa aninhado: nenhum separador entre nomes. */
type ReplyMatrix = Map<string, Map<string, number>>;

function addReply(matrix: ReplyMatrix, from: string, to: string): void {
  let row = matrix.get(from);
  if (!row) {
    row = new Map();
    matrix.set(from, row);
  }
  increment(row, to);
}

/** Hora do dia (0–23) de um timestamp de parede. */
const hourOf = (ts: number): number => Math.floor((((ts % DAY_MS) + DAY_MS) % DAY_MS) / HOUR_MS);
/** Dia da semana (0 = domingo) de um índice de dia; 1970-01-01 foi quinta-feira (4). */
const weekdayOf = (day: number): number => (((day + 4) % 7) + 7) % 7;

/**
 * Calcula as estatísticas da conversa. Pura e determinística: a mesma entrada dá sempre a mesma saída,
 * em qualquer fuso horário.
 *
 * Lança `Error` (mensagem em pt-BR, dizendo o que fazer) para entradas fora do contrato — ver
 * `validateChat` — e se menos de 2 pessoas mandaram mensagem (D2). O parser já garante tudo isso; aqui é
 * defesa, para nunca devolver um `ChatStats` incoerente em silêncio.
 *
 * Definições de palavra, emoji, risada, pergunta e caracteres: `text.ts` e `emoji.ts`.
 * `edited` conta só mensagens de texto (o contrato exige `edited ≤ mensagens de texto`).
 */
export function computeStats(chat: ParsedChat): ChatStats {
  validateChat(chat);
  const messages = chronological(chat.messages);
  const isPair = !chat.isGroup;

  const people = new Map<string, PersonAcc>();
  const perDay = new Map<number, number>();
  const perMonth = new Map<number, number>();
  const heatmap = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const chatWords = new Map<string, number>();
  const chatEmojis = new Map<string, number>();
  const pairs: ReplyMatrix = new Map();

  let prev: Message | undefined;
  let silence = { start: 0, end: 0, gap: -1 };
  let run = 0;
  let lastDay = Number.NaN;
  let lastMonth = 0;

  for (const msg of messages) {
    const { ts, author, kind } = msg;
    let person = people.get(author);
    if (!person) {
      person = newPerson(author, ts);
      people.set(author, person);
    }

    // Tempo
    const day = dayIndex(ts);
    if (day !== lastDay) {
      lastDay = day;
      lastMonth = monthNumber(ts);
    }
    const hour = hourOf(ts);
    const weekday = weekdayOf(day);
    increment(perDay, day);
    increment(perMonth, lastMonth);
    heatmap[weekday]![hour]!++;
    person.messages++;
    person.byHour[hour]!++;
    person.byWeekday[weekday]!++;
    if (person.days.at(-1) !== day) person.days.push(day);
    person.last = ts;

    // D3/D4: início de conversa, resposta, silêncio e monólogo — numa única passada.
    if (!prev) {
      person.starts++;
    } else {
      const gap = ts - prev.ts;
      if (gap > silence.gap) silence = { start: prev.ts, end: ts, gap };
      if (gap >= CONVERSATION_GAP_MS) person.starts++;
      else if (prev.author !== author) {
        person.replyGaps.push(gap);
        addReply(pairs, author, prev.author);
      }
    }
    run = prev?.author === author ? run + 1 : 1;
    if (run > person.longestMonologue) person.longestMonologue = run;
    prev = msg;

    // Conteúdo
    const mediaField = MEDIA_FIELD[kind];
    if (mediaField) {
      person.media[mediaField]++;
      continue;
    }
    if (kind === 'deleted') {
      person.deleted++;
      continue;
    }
    analyzeTextMessage(msg.text, person, chatWords, chatEmojis, isPair);
    if (msg.edited) person.edited++;
  }

  if (people.size < 2) {
    throw new Error(
      `A conversa precisa de pelo menos 2 pessoas que mandaram mensagem (encontrada${people.size === 1 ? '' : 's'} ` +
        `${people.size}). Exporte uma conversa em que as duas pessoas (ou mais) tenham escrito.`,
    );
  }
  if (isPair && people.size !== 2) {
    throw new Error(
      `Conversa a dois com ${people.size} pessoas mandando mensagem: deveria ser um grupo. ` +
        'Tente exportar a conversa de novo.',
    );
  }

  return assemble(chat, messages, {
    people: [...people.values()],
    perDay,
    perMonth,
    heatmap,
    chatWords,
    chatEmojis,
    pairs,
    silence,
  });
}

/** Conta palavras, caracteres, risada, pergunta, emojis e (dupla) expressões de uma mensagem de texto. */
function analyzeTextMessage(
  text: string,
  person: PersonAcc,
  chatWords: Map<string, number>,
  chatEmojis: Map<string, number>,
  isPair: boolean,
): void {
  person.textMessages++;
  person.chars += countChars(text);
  const { words, keys, laugh } = analyzeText(text);
  person.words += words;
  if (words > person.longestMessageWords) person.longestMessageWords = words;
  for (const key of keys) {
    increment(person.wordCounts, key);
    increment(chatWords, key);
  }
  if (laugh) person.laughs++;
  if (isQuestion(text)) person.questions++;
  const emojis = extractEmojis(text);
  person.emojis += emojis.length;
  for (const emoji of emojis) {
    increment(person.emojiCounts, emoji);
    increment(chatEmojis, emoji);
  }
  if (isPair) {
    const flags = pairFlags(text);
    if (flags.goodMorning) person.goodMorning++;
    if (flags.goodNight) person.goodNight++;
    if (flags.love) person.love++;
  }
}

/** Resultado da passada pelas mensagens. */
interface Accumulated {
  people: PersonAcc[];
  perDay: Map<number, number>;
  perMonth: Map<number, number>;
  heatmap: number[][];
  chatWords: Map<string, number>;
  chatEmojis: Map<string, number>;
  pairs: ReplyMatrix;
  silence: { start: number; end: number; gap: number };
}

/** `PersonStats` final de uma pessoa. */
function toPersonStats(p: PersonAcc): PersonStats {
  return {
    name: p.name,
    messages: p.messages,
    words: p.words,
    chars: p.chars,
    avgWordsPerMessage: p.textMessages ? round(p.words / p.textMessages, 2) : 0,
    media: p.media,
    deleted: p.deleted,
    edited: p.edited,
    questions: p.questions,
    laughs: p.laughs,
    laughRate: p.messages ? p.laughs / p.messages : 0,
    emojis: p.emojis,
    topEmojis: topCounts(p.emojiCounts, TOP_LIMITS.person),
    topWords: topCounts(p.wordCounts, TOP_LIMITS.person),
    conversationStarts: p.starts,
    medianReplyMinutes: medianMinutes(p.replyGaps),
    byHour: p.byHour,
    byWeekday: p.byWeekday,
    activeDays: p.days.length,
    firstMessageAt: p.first,
    lastMessageAt: p.last,
    longestStreakDays: longestStreak(p.days)?.days ?? 0,
    longestMessageWords: p.longestMessageWords,
    longestMonologue: p.longestMonologue,
    nightMessages: p.byHour.slice(0, 5).reduce((a, b) => a + b, 0),
    earlyMessages: p.byHour.slice(5, 9).reduce((a, b) => a + b, 0),
  };
}

/**
 * Top 20 de quem responde quem: `count` desc; empate → `from`, depois `to` (`localeCompare` pt-BR, como
 * no contrato e no validador). Só se `from` e `to` forem equivalentes no pt-BR (ex.: NFC × NFD) é que o
 * desempate final por code unit decide.
 */
function buildReplyPairs(pairs: ReplyMatrix): ChatStats['replyPairs'] {
  const list: ChatStats['replyPairs'] = [];
  for (const [from, row] of pairs) {
    for (const [to, count] of row) list.push({ from, to, count });
  }
  list.sort(
    (a, b) =>
      b.count - a.count ||
      collate(a.from, b.from) ||
      collate(a.to, b.to) ||
      compareCodeUnits(a.from, b.from) ||
      compareCodeUnits(a.to, b.to),
  );
  return list.slice(0, TOP_LIMITS.replyPairs);
}

/** Métricas de conversa a dois, na ordem de `people`. */
function buildPair(
  accs: readonly PersonAcc[],
  stats: readonly PersonStats[],
  silenceHours: number,
): PairStats {
  const per = (pick: (p: PersonAcc) => number): Count[] => accs.map((p) => ({ key: p.name, count: pick(p) }));
  const medians: Count[] = [];
  for (const p of stats) {
    if (p.medianReplyMinutes !== null) medians.push({ key: p.name, count: p.medianReplyMinutes });
  }
  return {
    starts: per((p) => p.starts),
    goodMorning: per((p) => p.goodMorning),
    goodNight: per((p) => p.goodNight),
    loveWords: per((p) => p.love),
    medianReplyMinutes: medians,
    longestCallOrSilenceHours: silenceHours,
  };
}

const sumOf = <T>(list: readonly T[], pick: (item: T) => number): number =>
  list.reduce((acc, item) => acc + pick(item), 0);

/** Monta o `ChatStats` a partir dos acumuladores. */
function assemble(chat: ParsedChat, messages: readonly Message[], acc: Accumulated): ChatStats {
  const accs = [...acc.people].sort((a, b) => b.messages - a.messages || compareNames(a.name, b.name));
  const people = accs.map(toPersonStats);

  const start = messages[0]!.ts;
  const end = messages.at(-1)!.ts;
  const days = [...acc.perDay.keys()]; // já em ordem crescente (mensagens em ordem cronológica)
  const streak = longestStreak(days)!;
  const busiest = busiestDay(acc.perDay)!;
  const silence =
    acc.silence.gap < 0
      ? { start, end: start, hours: 0 }
      : { start: acc.silence.start, end: acc.silence.end, hours: acc.silence.gap / HOUR_MS };

  const stats: ChatStats = {
    schemaVersion: 1,
    isGroup: chat.isGroup,
    range: { start, end, days: dayIndex(end) - dayIndex(start) + 1 },
    totals: {
      messages: sumOf(people, (p) => p.messages),
      words: sumOf(people, (p) => p.words),
      media: sumOf(people, (p) => sumOf(Object.values(p.media), (n) => n)),
      audios: sumOf(people, (p) => p.media.audio),
      stickers: sumOf(people, (p) => p.media.sticker),
      deleted: sumOf(people, (p) => p.deleted),
      edited: sumOf(people, (p) => p.edited),
      laughs: sumOf(people, (p) => p.laughs),
      emojis: sumOf(people, (p) => p.emojis),
      activeDays: days.length,
      participants: people.length,
    },
    people,
    byMonth: buildByMonth(start, end, acc.perMonth),
    byWeekday: acc.heatmap.map((row) => sumOf(row, (n) => n)),
    heatmap: acc.heatmap,
    topWords: topCounts(acc.chatWords, TOP_LIMITS.chatWords),
    topEmojis: topCounts(acc.chatEmojis, TOP_LIMITS.chatEmojis),
    busiestDay: { date: isoDate(busiest.day), count: busiest.count },
    longestStreak: { start: isoDate(streak.start), end: isoDate(streak.end), days: streak.days },
    longestSilence: silence,
    replyPairs: buildReplyPairs(acc.pairs),
    events: countEvents(chat.events),
  };
  if (chat.title !== undefined) stats.title = chat.title;
  if (!chat.isGroup) stats.pair = buildPair(accs, people, silence.hours);
  return stats;
}
