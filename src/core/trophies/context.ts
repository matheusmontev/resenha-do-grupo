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
  /** Soma de `count` (válidos) em `replyPairs`. */
  repliesListed: number;
  /** `true` se `replyPairs` tem menos de 20 pares, isto é, não foi cortada no top 20 (decisão T1). */
  replyPairsComplete: boolean;
}

/** Limite de pares em `ChatStats.replyPairs` (top 20). */
export const REPLY_PAIRS_LIMIT = 20;

/** Soma das mídias válidas, ou `NaN` se alguma for inválida. */
const mediaOf = (p: PersonStats): number => Object.values(p.media).reduce((acc, v) => acc + valid(v), 0);

/** Mensagens de texto (mensagens − mídias − apagadas, nunca negativo); `NaN` se algum valor for inválido. */
export const textMessages = (p: PersonStats): number =>
  Math.max(0, valid(p.messages) - mediaOf(p) - valid(p.deleted));

/** Contagem válida de `pair.<field>` de uma pessoa (0 se não houver entrada; `NaN` se inválida). */
export function pairCount(
  stats: ChatStats,
  field: 'goodMorning' | 'goodNight' | 'loveWords',
  name: string,
): number {
  const entry = stats.pair?.[field].find((c) => c.key === name);
  return entry ? valid(entry.count) : 0;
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
  let repliesListed = 0;
  for (const r of stats.replyPairs) {
    const count = valid(r.count);
    if (!Number.isFinite(count)) continue;
    repliesReceived.set(r.to, (repliesReceived.get(r.to) ?? 0) + count);
    repliesListed += count;
  }

  return {
    stats,
    isGroup: stats.isGroup,
    n: people.length,
    people,
    words: stats.isGroup ? GROUP_WORDS : PAIR_WORDS,
    sums: {
      messages: validMessages.reduce((a, b) => a + b, 0),
      messagesPeople: validMessages.length,
      words: rate((p) => valid(p.words), textMessages),
      audio: rate((p) => valid(p.media.audio), messages),
      stickerAndGif: rate((p) => valid(p.media.sticker) + valid(p.media.gif), messages),
      photoAndVideo: rate((p) => valid(p.media.image) + valid(p.media.video), messages),
      night: rate((p) => valid(p.nightMessages), messages),
      early: rate((p) => valid(p.earlyMessages), messages),
      laughs: rate((p) => valid(p.laughs), messages),
      questions: rate((p) => valid(p.questions), messages),
      emojis: rate((p) => valid(p.emojis), messages),
      starts: rate((p) => valid(p.conversationStarts), messages),
      loveWords: rate((p) => pairCount(stats, 'loveWords', p.name), messages),
    },
    repliesReceived,
    repliesListed,
    replyPairsComplete: stats.replyPairs.length < REPLY_PAIRS_LIMIT,
  };
}
