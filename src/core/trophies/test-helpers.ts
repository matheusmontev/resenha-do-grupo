/**
 * Só para testes: gera `ChatStats` coerentes (passam em `checkChatStats`) a partir de mensagens
 * sintéticas. Não é o motor real (`src/core/stats`): é um mini-motor de referência, simples e lento,
 * que segue as regras D2–D4 de `types.ts`. Todas as palavras geradas começam com `qzx` para o teste de
 * privacidade conseguir procurá-las nos troféus.
 */
import type { ChatStats, Count, MediaCounts, PersonStats } from '../types.ts';
import { compareCanonical } from './rank.ts';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;

export type FakeKind = 'text' | keyof MediaCounts | 'deleted';

export interface FakeMessage {
  author: string;
  ts: number;
  kind: FakeKind;
  /** Palavras (só em `text`). */
  words: string[];
  emojis: string[];
  laugh: boolean;
  question: boolean;
  edited: boolean;
  goodMorning: boolean;
  goodNight: boolean;
  love: boolean;
}

/** Mensagem com padrões (texto de 1 palavra, sem nada especial). */
export function msg(author: string, ts: number, extra: Partial<Omit<FakeMessage, 'author' | 'ts'>> = {}) {
  const kind = extra.kind ?? 'text';
  const message: FakeMessage = {
    author,
    ts,
    kind,
    words: kind === 'text' ? ['qzxoi'] : [],
    emojis: [],
    laugh: false,
    question: false,
    edited: false,
    goodMorning: false,
    goodNight: false,
    love: false,
    ...extra,
  };
  if (kind !== 'text') {
    Object.assign(message, { words: [], emojis: [], laugh: false, question: false, edited: false });
  }
  return message;
}

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Comparação por unidades de código (desempate total, como em `rank.ts`). */
const codeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const dayOf = (ts: number) => Math.floor(ts / DAY) * DAY;
const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);

function top(counts: Map<string, number>, limit: number): Count[] {
  return [...counts]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'pt-BR') || codeUnits(a.key, b.key))
    .slice(0, limit);
}

function longestRun(days: number[]): { start: number; days: number } {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  let best = { start: sorted[0]!, days: 1 };
  let cur = { start: sorted[0]!, days: 1 };
  for (let i = 1; i < sorted.length; i++) {
    cur =
      sorted[i]! - sorted[i - 1]! === DAY
        ? { start: cur.start, days: cur.days + 1 }
        : { start: sorted[i]!, days: 1 };
    if (cur.days > best.days) best = cur;
  }
  return best;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const bump = (map: Map<string, number>, key: string, by = 1) => map.set(key, (map.get(key) ?? 0) + by);

/** Monta um `ChatStats` coerente a partir das mensagens (ordenadas de forma estável por `ts`). */
export function statsFromMessages(
  input: readonly FakeMessage[],
  options: { isGroup: boolean; title?: string },
): ChatStats {
  const msgs = input
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.ts - b.m.ts || a.i - b.i)
    .map((x) => x.m);
  if (!msgs.length) throw new Error('statsFromMessages: sem mensagens');

  const starts = new Map<string, number>();
  const gaps = new Map<string, number[]>();
  const monologue = new Map<string, number>();
  const pairs = new Map<string, number>();
  let run = 0;
  msgs.forEach((m, i) => {
    const prev = msgs[i - 1];
    if (!prev || m.ts - prev.ts >= 6 * HOUR) bump(starts, m.author);
    else if (prev.author !== m.author) {
      gaps.set(m.author, [...(gaps.get(m.author) ?? []), (m.ts - prev.ts) / MINUTE]);
      bump(pairs, `${m.author}\u0000${prev.author}`);
    }
    run = prev && prev.author === m.author ? run + 1 : 1;
    monologue.set(m.author, Math.max(monologue.get(m.author) ?? 0, run));
  });

  const names = [...new Set(msgs.map((m) => m.author))];
  const people: PersonStats[] = names
    .map((name): PersonStats => {
      const mine = msgs.filter((m) => m.author === name);
      const texts = mine.filter((m) => m.kind === 'text');
      const byHour = Array<number>(24).fill(0);
      const byWeekday = Array<number>(7).fill(0);
      for (const m of mine) {
        byHour[new Date(m.ts).getUTCHours()]! += 1;
        byWeekday[new Date(m.ts).getUTCDay()]! += 1;
      }
      const media: MediaCounts = { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 };
      for (const m of mine) if (m.kind !== 'text' && m.kind !== 'deleted') media[m.kind] += 1;
      const words = sum(texts.map((m) => m.words.length));
      const wordCounts = new Map<string, number>();
      const emojiCounts = new Map<string, number>();
      for (const m of texts) {
        for (const w of m.words) bump(wordCounts, w);
        for (const e of m.emojis) bump(emojiCounts, e);
      }
      const laughs = texts.filter((m) => m.laugh).length;
      const days = mine.map((m) => dayOf(m.ts));
      return {
        name,
        messages: mine.length,
        words,
        chars: sum(texts.map((m) => m.words.join(' ').length)),
        avgWordsPerMessage: texts.length ? words / texts.length : 0,
        media,
        deleted: mine.filter((m) => m.kind === 'deleted').length,
        edited: texts.filter((m) => m.edited).length,
        questions: texts.filter((m) => m.question).length,
        laughs,
        laughRate: laughs / mine.length,
        emojis: sum(texts.map((m) => m.emojis.length)),
        topEmojis: top(emojiCounts, 5),
        topWords: top(wordCounts, 5),
        conversationStarts: starts.get(name) ?? 0,
        medianReplyMinutes: median(gaps.get(name) ?? []),
        byHour,
        byWeekday,
        activeDays: new Set(days).size,
        firstMessageAt: mine[0]!.ts,
        lastMessageAt: mine.at(-1)!.ts,
        longestStreakDays: longestRun(days).days,
        longestMessageWords: Math.max(0, ...texts.map((m) => m.words.length)),
        longestMonologue: monologue.get(name) ?? 1,
        nightMessages: sum(byHour.slice(0, 5)),
        earlyMessages: sum(byHour.slice(5, 9)),
      };
    })
    // Mesma ordem de `compareCanonical`: inclui o desempate por unidades de código (NFC × NFD).
    .sort(compareCanonical);

  const heatmap = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const m of msgs) heatmap[new Date(m.ts).getUTCDay()]![new Date(m.ts).getUTCHours()]! += 1;

  const start = msgs[0]!.ts;
  const end = msgs.at(-1)!.ts;
  const byMonth: Count[] = [];
  const first = new Date(start);
  for (let i = 0; ; i++) {
    const d = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1);
    if (d > end) break;
    const key = isoDay(d).slice(0, 7);
    byMonth.push({ key, count: msgs.filter((m) => isoDay(m.ts).startsWith(key)).length });
  }

  const perDay = new Map<number, number>();
  for (const m of msgs) perDay.set(dayOf(m.ts), (perDay.get(dayOf(m.ts)) ?? 0) + 1);
  const [busyDay, busyCount] = [...perDay].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
  const streak = longestRun(msgs.map((m) => dayOf(m.ts)));

  let silence = { start, end: start, hours: 0 };
  msgs.forEach((m, i) => {
    const prev = msgs[i - 1];
    if (prev && (m.ts - prev.ts) / HOUR > silence.hours) {
      silence = { start: prev.ts, end: m.ts, hours: (m.ts - prev.ts) / HOUR };
    }
  });

  const wordCounts = new Map<string, number>();
  const emojiCounts = new Map<string, number>();
  for (const m of msgs) {
    if (m.kind !== 'text') continue;
    for (const w of m.words) bump(wordCounts, w);
    for (const e of m.emojis) bump(emojiCounts, e);
  }

  const total = (pick: (p: PersonStats) => number) => sum(people.map(pick));
  const stats: ChatStats = {
    schemaVersion: 1,
    ...(options.title === undefined ? {} : { title: options.title }),
    isGroup: options.isGroup,
    range: { start, end, days: (dayOf(end) - dayOf(start)) / DAY + 1 },
    totals: {
      messages: msgs.length,
      words: total((p) => p.words),
      media: total((p) => sum(Object.values(p.media))),
      audios: total((p) => p.media.audio),
      stickers: total((p) => p.media.sticker),
      deleted: total((p) => p.deleted),
      edited: total((p) => p.edited),
      laughs: total((p) => p.laughs),
      emojis: total((p) => p.emojis),
      activeDays: perDay.size,
      participants: people.length,
    },
    people,
    byMonth,
    byWeekday: heatmap.map((row) => sum(row)),
    heatmap,
    topWords: top(wordCounts, 30),
    topEmojis: top(emojiCounts, 20),
    busiestDay: { date: isoDay(busyDay), count: busyCount },
    longestStreak: {
      start: isoDay(streak.start),
      end: isoDay(streak.start + (streak.days - 1) * DAY),
      days: streak.days,
    },
    longestSilence: silence,
    replyPairs: [...pairs]
      .map(([key, count]) => {
        const [from, to] = key.split('\u0000') as [string, string];
        return { from, to, count };
      })
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.from.localeCompare(b.from, 'pt-BR') ||
          a.to.localeCompare(b.to, 'pt-BR') ||
          codeUnits(a.from, b.from) ||
          codeUnits(a.to, b.to),
      )
      .slice(0, 20),
    events: options.isGroup
      ? { joined: 1, left: 0, added: 2, removed: 0, renamed: 1 }
      : { joined: 0, left: 0, added: 0, removed: 0, renamed: 0 },
  };
  if (!options.isGroup) {
    const per = (flag: 'goodMorning' | 'goodNight' | 'love') =>
      people.map((p) => ({ key: p.name, count: msgs.filter((m) => m.author === p.name && m[flag]).length }));
    stats.pair = {
      starts: people.map((p) => ({ key: p.name, count: p.conversationStarts })),
      goodMorning: per('goodMorning'),
      goodNight: per('goodNight'),
      loveWords: per('love'),
      medianReplyMinutes: people.flatMap((p) =>
        p.medianReplyMinutes === null ? [] : [{ key: p.name, count: p.medianReplyMinutes }],
      ),
      longestCallOrSilenceHours: silence.hours,
    };
  }
  return stats;
}

// ---------------------------------------------------------------------------
// Conversas aleatórias (semente fixa)
// ---------------------------------------------------------------------------

/** Nomes difíceis: emoji, NFC × NFD, telefone, nome comprido, acentos. */
export const TRICKY_NAMES = [
  'Ana',
  'José'.normalize('NFC'),
  'José'.normalize('NFD'),
  '+55 11 98765-4321',
  '🔥 Bia do Rolê 🔥',
  'Maria Eduarda Albuquerque de Souza Bragança e Orléans Pereira da Silva Júnior',
  'Zé',
  'Ícaro',
  'ana',
  '👑',
  'Lu',
  'Dona Cida (vizinha)',
];

const WORDS = ['qzxsentinela', 'qzxbora', 'qzxjanta', 'qzxamanha', 'qzxfutebol', 'qzxpraia', 'qzxfilme'];
const EMOJIS = ['😂', '❤️', '🔥', '👍', '🥰', '🙏', '😭', '💛', '🎉'];
const KINDS: FakeKind[] = ['audio', 'sticker', 'image', 'video', 'gif', 'document', 'other', 'deleted'];

export interface RandomChatOptions {
  seed: number;
  people: number;
  /** Mensagens (pelo menos `people`). */
  messages: number;
  isGroup: boolean;
  /** Tipos que ninguém manda (ex.: `['audio']` para todos terem 0 áudios). */
  disabledKinds?: FakeKind[];
  /** Sem palavras (todo texto vira só emoji): `topWords` vazio em todo lugar. */
  noWords?: boolean;
  /** Ninguém responde ninguém (pausas ≥ 6 h): `medianReplyMinutes: null` para todos. */
  noReplies?: boolean;
}

export function randomMessages(opts: RandomChatOptions): FakeMessage[] {
  const rng = mulberry32(opts.seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const names: string[] = [];
  for (let i = 0; names.length < opts.people; i++) {
    const name = i < TRICKY_NAMES.length && rng() < 0.7 ? TRICKY_NAMES[i]! : `Pessoa ${i + 1}`;
    if (!names.includes(name)) names.push(name);
  }
  const persona = names.map(() => ({
    weight: rng() ** 2 * 10 + 0.05,
    kindRate: KINDS.map((k) => (opts.disabledKinds?.includes(k) || rng() < 0.35 ? 0 : rng() * 0.12)),
    laugh: rng() * 0.5,
    question: rng() * 0.3,
    edited: rng() * 0.05,
    emoji: rng() * 1.5,
    night: rng() < 0.3 ? 0.5 : 0.05,
    love: rng() * 0.2,
  }));
  const totalWeight = sum(persona.map((p) => p.weight));

  const out: FakeMessage[] = [];
  let ts = Date.UTC(2024, 0, 1, 9, 0);
  let prevAuthor = -1;
  for (let i = 0; i < opts.messages; i++) {
    const r = rng();
    const gapMin = opts.noReplies
      ? 6 * 60 + Math.floor(rng() * 48 * 60)
      : r < 0.1
        ? 0
        : r < 0.6
          ? Math.floor(rng() * 10)
          : r < 0.85
            ? 10 + Math.floor(rng() * 110)
            : r < 0.97
              ? 120 + Math.floor(rng() * 600)
              : 720 + Math.floor(rng() * 5000);
    ts += gapMin * MINUTE;
    let author: number;
    if (prevAuthor >= 0 && rng() < 0.3) author = prevAuthor;
    else {
      let x = rng() * totalWeight;
      author = persona.findIndex((p) => (x -= p.weight) < 0);
      if (author < 0) author = persona.length - 1;
    }
    // Madrugada para quem é coruja: empurra o horário para 0h–4h do mesmo dia.
    const p = persona[author]!;
    let when = ts;
    if (rng() < p.night) {
      const d = new Date(ts);
      when = Math.max(
        ts,
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, Math.floor(rng() * 5)),
      );
      ts = when;
    }
    prevAuthor = author;
    let kind: FakeKind = 'text';
    const k = rng();
    let acc = 0;
    for (const [j, rate] of p.kindRate.entries()) {
      acc += rate;
      if (k < acc) {
        kind = KINDS[j]!;
        break;
      }
    }
    const length = 1 + Math.floor(rng() ** 4 * 90);
    const words = opts.noWords ? [] : Array.from({ length }, () => (rng() < 0.3 ? WORDS[0]! : pick(WORDS)));
    const emojiCount = Math.floor(rng() * p.emoji * 2);
    out.push(
      msg(names[author]!, when, {
        kind,
        words,
        emojis: Array.from({ length: opts.noWords ? Math.max(1, emojiCount) : emojiCount }, () =>
          pick(EMOJIS),
        ),
        laugh: rng() < p.laugh,
        question: rng() < p.question,
        edited: rng() < p.edited,
        goodMorning: kind === 'text' && rng() < 0.05,
        goodNight: kind === 'text' && rng() < 0.05,
        love: kind === 'text' && rng() < p.love,
      }),
    );
  }
  // Garante pelo menos 1 mensagem por pessoa (D2): troca o autor de mensagens de quem tem várias.
  for (const name of names) {
    if (out.some((m) => m.author === name)) continue;
    const counts = new Map<string, number>();
    for (const m of out) bump(counts, m.author);
    const index = out.findIndex((m) => (counts.get(m.author) ?? 0) >= 2);
    out[index]!.author = name;
  }
  return out;
}

/** `ChatStats` aleatório e coerente. Dupla (`isGroup: false`) exige `people: 2`. */
export function randomStats(opts: RandomChatOptions): ChatStats {
  return statsFromMessages(randomMessages(opts), { isGroup: opts.isGroup, title: `Conversa ${opts.seed}` });
}
