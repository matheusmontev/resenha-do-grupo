/**
 * Contexto pré-calculado a partir do `ChatStats`, compartilhado por troféus e perfis.
 * Só números e nomes: nada de `topWords` aqui (D1).
 */
import { mediaTotal } from '../invariants.ts';
import type { ChatStats, PersonStats } from '../types.ts';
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

/** Somas inteiras (exatas) usadas para comparar cada pessoa com a média da conversa. */
export interface ChatSums {
  messages: number;
  textMessages: number;
  words: number;
  audio: number;
  stickerAndGif: number;
  photoAndVideo: number;
  night: number;
  early: number;
  laughs: number;
  questions: number;
  emojis: number;
  starts: number;
  loveWords: number;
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
  /** Respostas recebidas por pessoa, somadas de `replyPairs` (top 20 pares: pode estar truncado). */
  repliesReceived: Map<string, number>;
  /** Soma de `count` em `replyPairs`. */
  repliesListed: number;
}

/** Mensagens de texto (o que sobra tirando mídias e apagadas; nunca negativo). */
export const textMessages = (p: PersonStats): number => Math.max(0, p.messages - mediaTotal(p) - p.deleted);

/** Contagem de `pair.<field>` de uma pessoa (0 se não houver). */
export function pairCount(
  stats: ChatStats,
  field: 'goodMorning' | 'goodNight' | 'loveWords',
  name: string,
): number {
  return stats.pair?.[field].find((c) => c.key === name)?.count ?? 0;
}

export function buildContext(stats: ChatStats): ChatContext {
  const people = canonicalPeople(stats.people);
  const sumOf = (pick: (p: PersonStats) => number) => people.reduce((acc, p) => acc + pick(p), 0);
  const repliesReceived = new Map<string, number>();
  for (const r of stats.replyPairs) repliesReceived.set(r.to, (repliesReceived.get(r.to) ?? 0) + r.count);
  return {
    stats,
    isGroup: stats.isGroup,
    n: people.length,
    people,
    words: stats.isGroup ? GROUP_WORDS : PAIR_WORDS,
    sums: {
      messages: sumOf((p) => p.messages),
      textMessages: sumOf(textMessages),
      words: sumOf((p) => p.words),
      audio: sumOf((p) => p.media.audio),
      stickerAndGif: sumOf((p) => p.media.sticker + p.media.gif),
      photoAndVideo: sumOf((p) => p.media.image + p.media.video),
      night: sumOf((p) => p.nightMessages),
      early: sumOf((p) => p.earlyMessages),
      laughs: sumOf((p) => p.laughs),
      questions: sumOf((p) => p.questions),
      emojis: sumOf((p) => p.emojis),
      starts: sumOf((p) => p.conversationStarts),
      loveWords: sumOf((p) => pairCount(stats, 'loveWords', p.name)),
    },
    repliesReceived,
    repliesListed: stats.replyPairs.reduce((acc, r) => acc + r.count, 0),
  };
}
