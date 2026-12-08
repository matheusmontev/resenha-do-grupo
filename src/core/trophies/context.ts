/**
 * Contexto pré-calculado a partir do `ChatStats`, compartilhado por troféus e perfis.
 * Só números e nomes: nada de `topWords` aqui (D1).
 *
 * Entrada fora do contrato (decisão T2): valor não finito ou negativo tira **só aquela pessoa** daquela
 * métrica. As somas abaixo ignoram esses valores, para um dado ruim de uma pessoa nunca mudar o resultado
 * das outras.
 */
import type { ChatStats, PersonStats } from '../types.ts';
import { valid } from './format.ts';
import { canonicalPeople } from './rank.ts';

/** Expressões que mudam entre grupo e conversa a dois ("o grupo" × "a conversa"). */
export interface ChatWords {
  /** "o grupo" / "a conversa" */
  o: string;
  /** "O grupo" / "A conversa" */
  O: string;
  /** "no grupo" / "na conversa" */
  no: string;
  /** "do grupo" / "da conversa" */
  do: string;
}

const GROUP_WORDS: ChatWords = { o: 'o grupo', O: 'O grupo', no: 'no grupo', do: 'do grupo' };
const PAIR_WORDS: ChatWords = { o: 'a conversa', O: 'A conversa', no: 'na conversa', do: 'da conversa' };

/**
 * Taxa da conversa: soma de `count` e da `base` (mensagens, ou mensagens de texto), só com as pessoas
 * que têm os **dois** valores válidos.
 */
export interface ChatRate {
  count: number;
  base: number;
}

export interface ChatSums {
  /** Soma de `messages` válidos. */
  messages: number;
  /** Pessoas com `messages` válido (para a média). */
  messagesPeople: number;
  /** Palavras ÷ mensagens de texto. */
  words: ChatRate;
  audio: ChatRate;
  stickerAndGif: ChatRate;
  photoAndVideo: ChatRate;
  night: ChatRate;
  early: ChatRate;
  laughs: ChatRate;
  questions: ChatRate;
  emojis: ChatRate;
  starts: ChatRate;
  loveWords: ChatRate;
}

export interface ChatContext {
  stats: ChatStats;
  isGroup: boolean;
  /** Número de pessoas. */
  n: number;
  /** Pessoas na ordem canônica (ver `rank.ts`). */
  people: PersonStats[];
  words: ChatWords;
  sums: ChatSums;
  /**
   * Respostas recebidas por pessoa, somadas de `replyPairs`. Só é confiável com a lista completa
   * (`replyPairsComplete`): `replyPairs` guarda no máximo 20 pares.
   */
  repliesReceived: Map<string, number>;
  /** Destinatários com algum par de `replyPairs` inválido: a soma deles estaria incompleta (T1/T2). */
  invalidReplyTargets: Set<string>;
  /** `true` se `replyPairs` tem menos de 20 pares, isto é, não foi cortada no top 20 (decisão T1). */
  replyPairsComplete: boolean;
  /** Mediana das medianas de resposta válidas da conversa (calculada uma vez); `null` se houver < 2. */
  replyMedian: number | null;
}

/** Limite de pares em `ChatStats.replyPairs` (top 20). */
export const REPLY_PAIRS_LIMIT = 20;

/** Soma das mídias válidas, ou `NaN` se alguma for inválida. */
const mediaOf = (p: PersonStats): number => Object.values(p.media).reduce((acc, v) => acc + valid(v), 0);

/**
 * Mensagens de texto (mensagens − mídias − apagadas). `NaN` se algum valor for inválido **ou** se mídias +
 * apagadas passarem de `messages` (dado impossível: não vira 0 em silêncio).
 */
export function textMessages(p: PersonStats): number {
  const texts = valid(p.messages) - mediaOf(p) - valid(p.deleted);
  return texts >= 0 ? texts : Number.NaN;
}

/**
 * Contagem limitada a uma por mensagem (áudios, risadas, perguntas, madrugada…): válida e ≤ `messages`,
 * senão `NaN`. Assim um dado impossível tira só aquela pessoa e não entra nas taxas da conversa.
 */
export function perMessage(p: PersonStats, count: number): number {
  const c = valid(count);
  return c <= valid(p.messages) ? c : Number.NaN;
}

/** Palavras válidas da pessoa; `NaN` se os textos forem inválidos ou se houver palavras sem nenhum texto. */
export function validWords(p: PersonStats): number {
  const words = valid(p.words);
  const texts = textMessages(p);
  if (!Number.isFinite(texts) || (texts === 0 && words > 0)) return Number.NaN;
  return words;
}

/** Contagem válida de `pair.<field>` de uma pessoa (0 se não houver entrada; `NaN` se inválida). */
export function pairCount(
  stats: ChatStats,
  field: 'goodMorning' | 'goodNight' | 'loveWords',
  name: string,
): number {
  const entry = stats.pair?.[field].find((c) => c.key === name);
  return entry ? valid(entry.count) : 0;
}

/** Medianas de resposta válidas (finitas e ≥ 0). */
export function validReplyMedian(p: PersonStats): number {
  return p.medianReplyMinutes === null ? Number.NaN : valid(p.medianReplyMinutes);
}

/** Mediana de uma lista (ordenada aqui); `null` se vazia. */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function buildContext(stats: ChatStats): ChatContext {
  const people = canonicalPeople(stats.people);
  const rate = (count: (p: PersonStats) => number, base: (p: PersonStats) => number): ChatRate => {
    let c = 0;
    let b = 0;
    for (const p of people) {
      const pc = count(p);
      const pb = base(p);
      if (Number.isFinite(pc) && Number.isFinite(pb)) {
        c += pc;
        b += pb;
      }
    }
    return { count: c, base: b };
  };
  const messages = (p: PersonStats) => valid(p.messages);
  const validMessages = people.map(messages).filter(Number.isFinite);

  const repliesReceived = new Map<string, number>();
  const invalidReplyTargets = new Set<string>();
  for (const r of stats.replyPairs) {
    const count = valid(r.count);
    // O contrato exige `count` inteiro ≥ 1 em todo par listado: 0 (ou fração) também deixa a soma incompleta.
    if (!Number.isFinite(count) || count < 1 || !Number.isInteger(count)) {
      invalidReplyTargets.add(r.to);
      continue;
    }
    repliesReceived.set(r.to, (repliesReceived.get(r.to) ?? 0) + count);
  }
  const medians = people.map(validReplyMedian).filter(Number.isFinite);

  return {
    stats,
    isGroup: stats.isGroup,
    n: people.length,
    people,
    words: stats.isGroup ? GROUP_WORDS : PAIR_WORDS,
    sums: {
      messages: validMessages.reduce((a, b) => a + b, 0),
      messagesPeople: validMessages.length,
      words: rate(validWords, textMessages),
      audio: rate((p) => perMessage(p, p.media.audio), messages),
      stickerAndGif: rate((p) => perMessage(p, valid(p.media.sticker) + valid(p.media.gif)), messages),
      photoAndVideo: rate((p) => perMessage(p, valid(p.media.image) + valid(p.media.video)), messages),
      night: rate((p) => perMessage(p, p.nightMessages), messages),
      early: rate((p) => perMessage(p, p.earlyMessages), messages),
      laughs: rate((p) => perMessage(p, p.laughs), messages),
      questions: rate((p) => perMessage(p, p.questions), messages),
      emojis: rate((p) => valid(p.emojis), messages),
      starts: rate((p) => perMessage(p, p.conversationStarts), messages),
      loveWords: rate((p) => perMessage(p, pairCount(stats, 'loveWords', p.name)), messages),
    },
    repliesReceived,
    invalidReplyTargets,
    replyPairsComplete: stats.replyPairs.length < REPLY_PAIRS_LIMIT,
    replyMedian: medians.length >= 2 ? median(medians) : null,
  };
}
