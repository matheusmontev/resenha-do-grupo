/**
 * Gerador determinístico dos dados de exemplo (mocks).
 *
 * Os mocks são montados a partir de uma "ficha" por pessoa com números absolutos; tudo o que é
 * derivado (horas, dias da semana, mapa de calor, tops, totais) é calculado aqui para que os
 * números sejam coerentes por construção (ver `checkReport` em `src/core/invariants.ts`).
 * Só serve para a UI e para testes antes de o motor real existir: não reaproveite em produção.
 */
import { mediaTotal } from '../core/invariants.ts';
import type {
  Archetype,
  ChatStats,
  Count,
  MediaCounts,
  PairStats,
  PersonStats,
  Profile,
  Report,
  Trophy,
} from '../core/types.ts';

export const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Perfis de horário (pesos por hora, 0h..23h). */
export const HOUR_PROFILES = {
  day: [1, 0.5, 0.3, 0.2, 0.2, 0.4, 1, 2, 3, 4, 4.5, 5, 6, 5.5, 4.5, 4.5, 5, 5.5, 6, 6.5, 6.5, 6, 4, 2],
  evening: [2, 1, 0.5, 0.3, 0.2, 0.3, 0.6, 1, 1.5, 2, 2.5, 3, 3.5, 3, 3, 3, 3.5, 4.5, 6, 7.5, 8.5, 9, 8, 5],
  night: [7, 6.5, 5, 3.5, 2, 0.5, 0.3, 0.3, 0.5, 1, 1.5, 2, 2.5, 2.5, 2.5, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 8],
  morning: [0.3, 0.1, 0.1, 0.1, 0.5, 3, 6, 7, 6.5, 5, 4, 4, 4.5, 3.5, 3, 3, 3, 3, 3.5, 3.5, 3, 2.5, 1.5, 0.8],
} as const satisfies Record<string, readonly number[]>;

/** Pesos por dia da semana (0 = domingo). */
const WEEKDAY_WEIGHTS = [1.15, 0.9, 0.9, 0.95, 1, 1.15, 1.3] as const;

/** Ficha de uma pessoa fictícia. */
export interface PersonSpec {
  name: string;
  messages: number;
  media: MediaCounts;
  deleted: number;
  edited: number;
  questions: number;
  laughs: number;
  emojis: number;
  /** Palavras por mensagem de texto. */
  wordsPerText: number;
  conversationStarts: number;
  medianReplyMinutes: number | null;
  hourProfile: keyof typeof HOUR_PROFILES;
  /** Multiplicador para sábado e domingo. */
  weekendBias: number;
  activeDays: number;
  longestStreakDays: number;
  longestMessageWords: number;
  longestMonologue: number;
  /** Dias depois do início da conversa em que a pessoa mandou a 1ª mensagem. */
  firstOffsetDays: number;
  /** Dias antes do fim da conversa em que a pessoa mandou a última mensagem. */
  lastOffsetDays: number;
  /** 5 palavras favoritas, da mais para a menos usada. */
  topWords: [string, string, string, string, string];
  /** 5 emojis favoritos, do mais para o menos usado. */
  topEmojis: [string, string, string, string, string];
  archetype: Archetype;
}

/** Ficha da conversa fictícia. */
export interface ChatSpec {
  title: string;
  isGroup: boolean;
  seed: number;
  start: number;
  end: number;
  /** Pesos por mês, do mês inicial ao final. */
  monthWeights: number[];
  activeDays: number;
  busiestDay: { date: string; count: number };
  longestStreak: { start: string; days: number };
  longestSilence: { start: number; hours: number };
  events: ChatStats['events'];
  people: PersonSpec[];
  /** Palavras "de fundo" (usadas por todo mundo) e a fração do total de palavras que recebem. */
  backgroundWords: string[];
  backgroundWordShare: number;
  /** Emojis "de fundo" e a fração dos emojis fora dos tops pessoais que recebem. */
  backgroundEmojis: string[];
  backgroundEmojiShare: number;
  /** Afinidades extras em "quem responde quem" (`from` → `to`). */
  affinities: { from: string; to: string; weight: number }[];
  pair?: Pick<PairStats, 'goodMorning' | 'goodNight' | 'loveWords'>;
}

/** Gerador pseudoaleatório determinístico (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Distribui `total` em inteiros proporcionais a `weights` (maiores restos). Soma exata. */
export function distribute(total: number, weights: readonly number[]): number[] {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / weightSum);
  const result = raw.map(Math.floor);
  let rest = total - result.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    result[i]! += 1;
    rest -= 1;
  }
  return result;
}

const sumOf = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** 'AAAA-MM-DD' de um timestamp. */
export function isoDay(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function isoDayToTs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function sortCounts(counts: Map<string, number>, limit: number): Count[] {
  return [...counts]
    .map(([key, count]) => ({ key, count }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'pt-BR'))
    .slice(0, limit);
}

const TOP_FACTORS = [0.3, 0.18, 0.12, 0.09, 0.07];
const WORD_FACTORS = [0.012, 0.0095, 0.008, 0.0068, 0.0055];

interface BuiltPerson {
  stats: PersonStats;
  heat: number[][];
}

function buildPerson(spec: PersonSpec, chat: ChatSpec, index: number, rng: () => number): BuiltPerson {
  const textMessages = spec.messages - sumOf(Object.values(spec.media)) - spec.deleted;
  if (textMessages < 0) {
    throw new Error(
      `Ficha de ${spec.name}: mídias (${sumOf(Object.values(spec.media))}) + apagadas (${spec.deleted}) ` +
        `> mensagens (${spec.messages})`,
    );
  }
  const weights = WEEKDAY_WEIGHTS.map((w, d) => (d === 0 || d === 6 ? w * spec.weekendBias : w));
  const hours = HOUR_PROFILES[spec.hourProfile];
  const cellWeights: number[] = [];
  for (const w of weights) for (const h of hours) cellWeights.push(w * h * (0.8 + 0.4 * rng()));
  const cells = distribute(spec.messages, cellWeights);
  const heat = Array.from({ length: 7 }, (_, d) => cells.slice(d * 24, d * 24 + 24));
  const byHour = Array.from({ length: 24 }, (_, h) => sumOf(heat.map((row) => row[h]!)));
  const byWeekday = heat.map(sumOf);

  const words = Math.round(textMessages * spec.wordsPerText);
  // Tops só listam itens que apareceram (count ≥ 1).
  const topWords = spec.topWords
    .map((key, i) => ({ key, count: Math.round(words * WORD_FACTORS[i]!) }))
    .filter((c) => c.count > 0);
  const topEmojis = spec.topEmojis
    .map((key, i) => ({ key, count: Math.round(spec.emojis * TOP_FACTORS[i]!) }))
    .filter((c) => c.count > 0);

  return {
    heat,
    stats: {
      name: spec.name,
      messages: spec.messages,
      words,
      chars: Math.round(words * 5.4),
      avgWordsPerMessage: textMessages ? words / textMessages : 0,
      media: { ...spec.media },
      deleted: spec.deleted,
      edited: spec.edited,
      questions: spec.questions,
      laughs: spec.laughs,
      laughRate: spec.messages ? spec.laughs / spec.messages : 0,
      emojis: spec.emojis,
      topEmojis,
      topWords,
      conversationStarts: spec.conversationStarts,
      medianReplyMinutes: spec.medianReplyMinutes,
      byHour,
      byWeekday,
      activeDays: spec.activeDays,
      // Desloca um pouco cada pessoa para não terem horários idênticos (a 1ª fica exatamente no início/fim).
      firstMessageAt: chat.start + spec.firstOffsetDays * DAY_MS + index * 41 * 60_000,
      lastMessageAt: chat.end - spec.lastOffsetDays * DAY_MS - index * 53 * 60_000,
      longestStreakDays: spec.longestStreakDays,
      longestMessageWords: spec.longestMessageWords,
      longestMonologue: spec.longestMonologue,
      nightMessages: sumOf(byHour.slice(0, 5)),
      earlyMessages: sumOf(byHour.slice(5, 9)),
    },
  };
}

/** Ordem de `replyPairs`: `count` desc; empate → `from`, depois `to` (pt-BR). */
function compareReplyPairs(a: ChatStats['replyPairs'][number], b: ChatStats['replyPairs'][number]): number {
  return b.count - a.count || a.from.localeCompare(b.from, 'pt-BR') || a.to.localeCompare(b.to, 'pt-BR');
}

/**
 * "Quem responde quem" de exemplo, coerente com D3 (`types.ts`): quem tem `medianReplyMinutes: null`
 * nunca respondeu, e numa dupla as duas direções diferem no máximo pelo número de inícios de conversa.
 */
function buildReplyPairs(people: PersonStats[], chat: ChatSpec): ChatStats['replyPairs'] {
  if (!chat.isGroup) {
    const [a, b] = people;
    if (!a || !b || people.length !== 2) throw new Error('Dupla de exemplo precisa de exatamente 2 pessoas');
    // Numa dupla as respostas alternam dentro de cada trecho entre pausas ≥ 6 h; quem puxa menos conversa
    // responde um pouco mais. ~55% das mensagens de quem escreve menos são respostas.
    const base = Math.round(Math.min(a.messages, b.messages) * 0.55);
    const extra = Math.round(Math.abs(a.conversationStarts - b.conversationStarts) / 2);
    const replies = (from: PersonStats, to: PersonStats) =>
      from.medianReplyMinutes === null
        ? 0
        : base + (from.conversationStarts < to.conversationStarts ? extra : 0);
    return [
      { from: a.name, to: b.name, count: replies(a, b) },
      { from: b.name, to: a.name, count: replies(b, a) },
    ]
      .filter((r) => r.count > 0)
      .sort(compareReplyPairs);
  }

  const all: ChatStats['replyPairs'] = [];
  for (const from of people) {
    // Quem tem `medianReplyMinutes: null` nunca respondeu ninguém (mesmo conjunto, D3).
    if (from.medianReplyMinutes === null) continue;
    const others = people.filter((p) => p !== from);
    const weights = others.map((to) => {
      const extra = chat.affinities.find((a) => a.from === from.name && a.to === to.name)?.weight ?? 1;
      return to.messages * extra;
    });
    // ~55% das mensagens de alguém são "respostas" a outra pessoa.
    const counts = distribute(Math.round(from.messages * 0.55), weights);
    others.forEach((to, i) => all.push({ from: from.name, to: to.name, count: counts[i]! }));
  }
  return all
    .filter((r) => r.count > 0)
    .sort(compareReplyPairs)
    .slice(0, 20);
}

/** Monta um `ChatStats` coerente a partir da ficha. */
export function buildStats(chat: ChatSpec): ChatStats {
  const rng = mulberry32(chat.seed);
  const built = chat.people.map((p, i) => buildPerson(p, chat, i, rng));
  const people = built
    .map((b) => b.stats)
    .sort((a, b) => b.messages - a.messages || a.name.localeCompare(b.name, 'pt-BR'));
  const total = (pick: (p: PersonStats) => number) => sumOf(people.map(pick));

  const heatmap = Array.from({ length: 7 }, (_, d) =>
    Array.from({ length: 24 }, (_, h) => sumOf(built.map((b) => b.heat[d]![h]!))),
  );

  const startDate = new Date(chat.start);
  const monthCounts = distribute(
    total((p) => p.messages),
    chat.monthWeights,
  );
  const byMonth = monthCounts.map((count, i) => {
    const d = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + i, 1));
    return { key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, count };
  });

  const totalWords = total((p) => p.words);
  const wordCounts = new Map<string, number>();
  const emojiCounts = new Map<string, number>();
  for (const p of people) {
    for (const c of p.topWords) wordCounts.set(c.key, (wordCounts.get(c.key) ?? 0) + c.count);
    for (const c of p.topEmojis) emojiCounts.set(c.key, (emojiCounts.get(c.key) ?? 0) + c.count);
  }
  const bgWeights = chat.backgroundWords.map((_, i) => 1 / (i + 3));
  distribute(Math.round(totalWords * chat.backgroundWordShare), bgWeights).forEach((n, i) => {
    const key = chat.backgroundWords[i]!;
    wordCounts.set(key, (wordCounts.get(key) ?? 0) + n);
  });
  const looseEmojis = total((p) => p.emojis - sumOf(p.topEmojis.map((c) => c.count)));
  const bgEmojiWeights = chat.backgroundEmojis.map((_, i) => 1 / (i + 2));
  distribute(Math.round(looseEmojis * chat.backgroundEmojiShare), bgEmojiWeights).forEach((n, i) => {
    const key = chat.backgroundEmojis[i]!;
    emojiCounts.set(key, (emojiCounts.get(key) ?? 0) + n);
  });

  const streakStart = isoDayToTs(chat.longestStreak.start);
  const silenceEnd = chat.longestSilence.start + chat.longestSilence.hours * HOUR_MS;
  const dayStart = (ts: number) => Math.floor(ts / DAY_MS) * DAY_MS;

  const stats: ChatStats = {
    schemaVersion: 1,
    title: chat.title,
    isGroup: chat.isGroup,
    range: {
      start: chat.start,
      end: chat.end,
      days: (dayStart(chat.end) - dayStart(chat.start)) / DAY_MS + 1,
    },
    totals: {
      messages: total((p) => p.messages),
      words: totalWords,
      media: total(mediaTotal),
      audios: total((p) => p.media.audio),
      stickers: total((p) => p.media.sticker),
      deleted: total((p) => p.deleted),
      edited: total((p) => p.edited),
      laughs: total((p) => p.laughs),
      emojis: total((p) => p.emojis),
      activeDays: chat.activeDays,
      participants: people.length,
    },
    people,
    byMonth,
    byWeekday: heatmap.map(sumOf),
    heatmap,
    topWords: sortCounts(wordCounts, 30),
    topEmojis: sortCounts(emojiCounts, 20),
    busiestDay: { ...chat.busiestDay },
    longestStreak: {
      start: chat.longestStreak.start,
      end: isoDay(streakStart + (chat.longestStreak.days - 1) * DAY_MS),
      days: chat.longestStreak.days,
    },
    longestSilence: { start: chat.longestSilence.start, end: silenceEnd, hours: chat.longestSilence.hours },
    replyPairs: buildReplyPairs(people, chat),
    events: { ...chat.events },
  };

  if (chat.pair) {
    stats.pair = {
      ...chat.pair,
      starts: people.map((p) => ({ key: p.name, count: p.conversationStarts })),
      medianReplyMinutes: people.flatMap((p) =>
        p.medianReplyMinutes === null ? [] : [{ key: p.name, count: p.medianReplyMinutes }],
      ),
      longestCallOrSilenceHours: chat.longestSilence.hours,
    };
  }
  return stats;
}

const numberFormat = new Intl.NumberFormat('pt-BR');
/** Formata número em pt-BR ("32.481"). */
export const formatNumber = (n: number) => numberFormat.format(n);

/** Definição de troféu de exemplo: como escolher o vencedor nos números do mock. */
export interface TrophySpec {
  id: string;
  emoji: string;
  title: string;
  phrase: string;
  /** Valor de cada pessoa; `null` = não concorre. */
  metric: (p: PersonStats) => number | null;
  /** `min` = ganha o menor valor (ex.: fantasma). Padrão: `max`. */
  pick?: 'max' | 'min';
  label: (value: number) => string;
}

/**
 * Calcula troféus de exemplo (empate → `coWinners`).
 * Lança erro claro se ninguém concorre, se alguma métrica não for finita ou se não houver vencedor.
 */
export function buildTrophies(stats: ChatStats, specs: TrophySpec[]): Trophy[] {
  return specs.map((spec) => {
    const scored: { name: string; value: number }[] = [];
    for (const p of stats.people) {
      const value = spec.metric(p);
      if (value === null) continue;
      if (!Number.isFinite(value)) {
        throw new Error(`Troféu "${spec.id}": métrica não finita para ${p.name} (${String(value)})`);
      }
      scored.push({ name: p.name, value });
    }
    if (scored.length === 0)
      throw new Error(`Troféu "${spec.id}": ninguém pontua (todas as métricas são null)`);
    const values = scored.map((s) => s.value);
    const best = spec.pick === 'min' ? Math.min(...values) : Math.max(...values);
    const [winner, ...coWinners] = scored.filter((s) => s.value === best).map((s) => s.name);
    if (winner === undefined) throw new Error(`Troféu "${spec.id}": nenhum vencedor com o valor ${best}`);
    return {
      id: spec.id,
      emoji: spec.emoji,
      title: spec.title,
      winner,
      coWinners,
      value: best,
      valueLabel: spec.label(best),
      phrase: spec.phrase,
    };
  });
}

/** Perfis de exemplo: arquétipo da ficha + destaques derivados dos números. */
export function buildProfiles(stats: ChatStats, specs: PersonSpec[], trophies: Trophy[]): Profile[] {
  return stats.people.map((p) => {
    const spec = specs.find((s) => s.name === p.name);
    if (!spec) throw new Error(`Perfil de exemplo: falta a ficha de "${p.name}"`);
    const peakHour = p.byHour.indexOf(Math.max(...p.byHour));
    return {
      name: p.name,
      archetype: spec.archetype,
      highlights: [
        { label: 'Mensagens', value: formatNumber(p.messages) },
        { label: 'Horário nobre', value: `${peakHour}h` },
        { label: 'Emoji favorito', value: p.topEmojis[0]?.key ?? '—' },
        { label: 'Palavra favorita', value: p.topWords[0]?.key ?? '—' },
        { label: 'Risadas', value: `${Math.round(p.laughRate * 100)}% das mensagens` },
      ],
      trophyIds: trophies.filter((t) => t.winner === p.name || t.coWinners.includes(p.name)).map((t) => t.id),
    };
  });
}

/** Monta o `Report` completo de exemplo. */
export function buildReport(chat: ChatSpec, trophySpecs: TrophySpec[]): Report {
  const stats = buildStats(chat);
  const trophies = buildTrophies(stats, trophySpecs);
  return { stats, trophies, profiles: buildProfiles(stats, chat.people, trophies) };
}
