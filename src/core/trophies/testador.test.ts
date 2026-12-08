/**
 * Testes do TESTADOR (PR #5, ciclo 1): lacunas de cobertura dos troféus e perfis.
 *
 * Complementa `trophies.test.ts` com fronteiras exatas de cada mínimo (troféus e arquétipos), empates
 * de 2/5/6 pessoas, desempate (NFC × NFD, emoji, telefone, nome longo), escopo grupo × dupla, entradas
 * inválidas (NaN, Infinity, negativos), privacidade (D1), textos, determinismo e fuso.
 *
 * Os casos de fronteira montam `PersonStats` diretamente (`person` / `chat`): o objetivo é exercitar a
 * regra de cada troféu/arquétipo, não a coerência do `ChatStats`. Os testes de `checkReport` usam
 * `randomStats` / `statsFromMessages`, que geram estatísticas coerentes.
 */
import { describe, expect, it } from 'vitest';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { checkChatStats, checkReport } from '../invariants.ts';
import type { ChatStats, MediaCounts, PersonStats, Profile, Report, Trophy } from '../types.ts';
import { TROPHIES } from './catalog.ts';
import {
  FAVORITE_WORD_LABEL,
  MAX_SHARED_WINNERS,
  buildReport,
  compareCanonical,
  computeProfiles,
  computeTrophies,
} from './index.ts';
import { TRICKY_NAMES, msg, mulberry32, randomStats, statsFromMessages } from './test-helpers.ts';

// ---------------------------------------------------------------------------
// Construtores diretos de PersonStats / ChatStats
// ---------------------------------------------------------------------------

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2024, 2, 4, 10, 0); // segunda-feira, 10h

const ZERO_MEDIA: MediaCounts = { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 };

type PersonInput = Omit<Partial<PersonStats>, 'media'> & { media?: Partial<MediaCounts> };

/** Pessoa "neutra": 10 mensagens de texto, nada de especial. */
function person(name: string, input: PersonInput = {}): PersonStats {
  const { media, ...rest } = input;
  return {
    name,
    messages: 10,
    words: 0,
    chars: 0,
    avgWordsPerMessage: 0,
    deleted: 0,
    edited: 0,
    questions: 0,
    laughs: 0,
    laughRate: 0,
    emojis: 0,
    topEmojis: [],
    topWords: [],
    conversationStarts: 0,
    medianReplyMinutes: null,
    byHour: Array<number>(24).fill(0),
    byWeekday: Array<number>(7).fill(0),
    activeDays: 1,
    firstMessageAt: T0,
    lastMessageAt: T0,
    longestStreakDays: 1,
    longestMessageWords: 0,
    longestMonologue: 1,
    nightMessages: 0,
    earlyMessages: 0,
    ...rest,
    media: { ...ZERO_MEDIA, ...media },
  };
}

interface ChatInput {
  isGroup?: boolean;
  replyPairs?: ChatStats['replyPairs'];
  /** Contagens de `pair.*` na mesma ordem de `people` (só dupla, ou para forçar fora do contrato). */
  pair?: { goodMorning?: number[]; goodNight?: number[]; loveWords?: number[] };
  /** Força `pair` mesmo em grupo (fora do contrato) para testar escopo. */
  forcePair?: boolean;
  title?: string;
  rangeDays?: number;
}

function chat(people: PersonStats[], opts: ChatInput = {}): ChatStats {
  const isGroup = opts.isGroup ?? true;
  const sum = (pick: (p: PersonStats) => number) => people.reduce((acc, p) => acc + pick(p), 0);
  const days = opts.rangeDays ?? 31;
  const stats: ChatStats = {
    schemaVersion: 1,
    ...(opts.title === undefined ? {} : { title: opts.title }),
    isGroup,
    range: { start: T0, end: T0 + (days - 1) * DAY, days },
    totals: {
      messages: sum((p) => p.messages),
      words: sum((p) => p.words),
      media: sum((p) => Object.values(p.media).reduce((a, b) => a + b, 0)),
      audios: sum((p) => p.media.audio),
      stickers: sum((p) => p.media.sticker),
      deleted: sum((p) => p.deleted),
      edited: sum((p) => p.edited),
      laughs: sum((p) => p.laughs),
      emojis: sum((p) => p.emojis),
      activeDays: 1,
      participants: people.length,
    },
    people,
    byMonth: [],
    byWeekday: Array<number>(7).fill(0),
    heatmap: Array.from({ length: 7 }, () => Array<number>(24).fill(0)),
    topWords: [],
    topEmojis: [],
    busiestDay: { date: '2024-03-04', count: 1 },
    longestStreak: { start: '2024-03-04', end: '2024-03-04', days: 1 },
    longestSilence: { start: T0, end: T0, hours: 0 },
    replyPairs: opts.replyPairs ?? [],
    events: { joined: 0, left: 0, added: 0, removed: 0, renamed: 0 },
  };
  if (!isGroup || opts.forcePair) {
    const per = (field: 'goodMorning' | 'goodNight' | 'loveWords') =>
      people.map((p, i) => ({ key: p.name, count: opts.pair?.[field]?.[i] ?? 0 }));
    stats.pair = {
      starts: people.map((p) => ({ key: p.name, count: p.conversationStarts })),
      goodMorning: per('goodMorning'),
      goodNight: per('goodNight'),
      loveWords: per('loveWords'),
      medianReplyMinutes: people.flatMap((p) =>
        p.medianReplyMinutes === null ? [] : [{ key: p.name, count: p.medianReplyMinutes }],
      ),
      longestCallOrSilenceHours: 0,
    };
  }
  return stats;
}

const trophyOf = (stats: ChatStats, id: string): Trophy | undefined =>
  computeTrophies(stats).find((t) => t.id === id);
const archetypeOf = (stats: ChatStats, name: string): string | undefined =>
  buildReport(stats).profiles.find((p) => p.name === name)?.archetype.id;
const ids = (stats: ChatStats) => computeTrophies(stats).map((t) => t.id);
const groupOnly = TROPHIES.filter((t) => t.scope === 'grupo').map((t) => t.id);
const pairOnly = TROPHIES.filter((t) => t.scope === 'dupla').map((t) => t.id);

/** Todas as permutações (para poucas pessoas). */
function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [[...xs]];
  return xs.flatMap((x, i) =>
    permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]),
  );
}

/** Perfis indexados por nome (para comparar relatórios com `people` em outra ordem). */
const profilesByName = (r: Report) => new Map(r.profiles.map((p) => [p.name, p]));

/** Textos visíveis de um relatório (troféus, arquétipos, destaques). */
function visibleTexts(report: Report): string[] {
  return [
    ...report.trophies.flatMap((t) => [t.title, t.emoji, t.valueLabel, t.phrase]),
    ...report.profiles.flatMap((p) => [
      p.archetype.title,
      p.archetype.description,
      p.archetype.emoji,
      ...p.highlights.flatMap((h) => [h.label, h.value]),
    ]),
  ];
}

/** Lixo que nunca pode aparecer num texto mostrado ao usuário. */
const GARBAGE = /undefined|NaN|Infinity|∞|null|\{|\}|\[object/;
/** Plural errado com o número 1 ("1 mensagens", "1 dias seguidos", "1 palavras"…). */
const BAD_PLURAL =
  /(?<![\d.,-])1 (mensagens|dias|áudios|figurinhas|fotos|GIFs|conversas|perguntas|palavras|emojis|respostas|bons-dias|boas-noites|pessoas)\b/;

// ---------------------------------------------------------------------------
// 1. Fronteiras dos mínimos — troféus
// ---------------------------------------------------------------------------

describe('fronteiras dos mínimos: troféus de contagem (vencedor exatamente no mínimo × um abaixo)', () => {
  // [id, mínimo, campo da pessoa]
  const rows: [string, number, (v: number) => PersonInput][] = [
    ['locutor', 3, (v) => ({ media: { audio: v } })],
    ['figurinha', 3, (v) => ({ media: { sticker: v } })],
    ['paparazzi', 3, (v) => ({ media: { image: v } })],
    ['gif', 3, (v) => ({ media: { gif: v } })],
    ['coruja', 3, (v) => ({ nightMessages: v })],
    ['galo', 3, (v) => ({ earlyMessages: v })],
    ['puxa-assunto', 2, (v) => ({ conversationStarts: v })],
    ['apagador', 2, (v) => ({ deleted: v })],
    ['editor', 2, (v) => ({ edited: v })],
    ['curioso', 5, (v) => ({ questions: v })],
    ['textao', 50, (v) => ({ longestMessageWords: v })],
    ['monologo', 8, (v) => ({ longestMonologue: v })],
    ['maratona', 5, (v) => ({ longestStreakDays: v })],
    ['emoji', 10, (v) => ({ emojis: v })],
  ];
  const cases = rows.flatMap(([id, min, set]) =>
    [true, false].map((isGroup) => ({ id, min, set, isGroup, where: isGroup ? 'grupo' : 'dupla' })),
  );

  it.each(cases)('$id ($where): vale com $min e some com um a menos', ({ id, min, set, isGroup }) => {
    const make = (v: number) => {
      // Os outros ficam 2 abaixo do mínimo: com o vencedor em `min - 1`, não há empate.
      const others = isGroup
        ? [person('Bia', set(min - 2)), person('Caio', set(min - 2))]
        : [person('Bia', set(min - 2))];
      return chat([person('Ana', set(v)), ...others], { isGroup });
    };
    expect(trophyOf(make(min), id)).toMatchObject({ winner: 'Ana', coWinners: [], value: min });
    expect(trophyOf(make(min - 1), id)).toBeUndefined();
  });

  it('paparazzi soma fotos e vídeos (2 fotos + 1 vídeo = 3)', () => {
    const stats = chat([person('Ana', { media: { image: 2, video: 1 } }), person('Bia'), person('Caio')]);
    expect(trophyOf(stats, 'paparazzi')).toMatchObject({ winner: 'Ana', value: 3 });
  });
});

describe('fronteiras dos mínimos: troféus de taxa e com mínimo de mensagens', () => {
  it('risada: laughRate 5% exato vale; 4,95% não; < 20 msgs ou < 5 risadas não concorre', () => {
    // Bia concorre (≥ 20 msgs e ≥ 5 risadas) com taxa menor, para haver 2 concorrentes.
    const bia = person('Bia', { messages: 200, laughs: 5, laughRate: 5 / 200 });
    const ana = (messages: number, laughs: number) =>
      person('Ana', { messages, laughs, laughRate: laughs / messages });
    expect(trophyOf(chat([ana(100, 5), bia]), 'risada')).toMatchObject({ winner: 'Ana', value: 0.05 });
    expect(trophyOf(chat([ana(101, 5), bia]), 'risada')).toBeUndefined();
    // 19 mensagens com 50% de risada: Ana não concorre; sobra só a Bia (< 2 concorrentes).
    expect(trophyOf(chat([ana(19, 10), bia]), 'risada')).toBeUndefined();
    expect(trophyOf(chat([ana(20, 10), bia]), 'risada')).toMatchObject({ winner: 'Ana' });
    // 4 risadas em 20 (20%): não concorre.
    expect(trophyOf(chat([ana(20, 4), bia]), 'risada')).toBeUndefined();
  });

  it('prosa: média 8 vale, 7,9 não; 19 mensagens não concorre', () => {
    const bia = person('Bia', { messages: 20, words: 60, avgWordsPerMessage: 3 });
    const ana = (messages: number, avg: number) =>
      person('Ana', { messages, words: messages * avg, avgWordsPerMessage: avg });
    expect(trophyOf(chat([ana(20, 8), bia]), 'prosa')).toMatchObject({ winner: 'Ana', value: 8 });
    expect(trophyOf(chat([ana(20, 7.9), bia]), 'prosa')).toBeUndefined();
    expect(trophyOf(chat([ana(19, 30), bia]), 'prosa')).toBeUndefined();
  });

  it('direto-ao-ponto (grupo): média 4 vale, 4,1 não; 19 mensagens não concorre', () => {
    const others = [
      person('Bia', { messages: 20, words: 200, avgWordsPerMessage: 10 }),
      person('Caio', { messages: 20, words: 240, avgWordsPerMessage: 12 }),
    ];
    const ana = (messages: number, avg: number) =>
      person('Ana', { messages, words: messages * avg, avgWordsPerMessage: avg });
    expect(trophyOf(chat([ana(20, 4), ...others]), 'direto-ao-ponto')).toMatchObject({
      winner: 'Ana',
      value: 4,
    });
    expect(trophyOf(chat([ana(20, 4.1), ...others]), 'direto-ao-ponto')).toBeUndefined();
    expect(trophyOf(chat([ana(19, 1), ...others]), 'direto-ao-ponto')).toBeUndefined();
  });

  it('fim-de-semana: 40% exato vale; 8/21 não; 19 mensagens não concorre', () => {
    const weekend = (sat: number, sun: number) => {
      const byWeekday = Array<number>(7).fill(0);
      byWeekday[0] = sun;
      byWeekday[6] = sat;
      return byWeekday;
    };
    const bia = person('Bia', { messages: 20, byWeekday: weekend(1, 1) });
    const ana = (messages: number) => person('Ana', { messages, byWeekday: weekend(4, 4) });
    expect(trophyOf(chat([ana(20), bia]), 'fim-de-semana')).toMatchObject({ winner: 'Ana', value: 0.4 });
    expect(trophyOf(chat([ana(21), bia]), 'fim-de-semana')).toBeUndefined();
    const ana19 = person('Ana', { messages: 19, byWeekday: weekend(10, 9) });
    expect(trophyOf(chat([ana19, bia]), 'fim-de-semana')).toBeUndefined();
  });

  it('relampago: mediana 30 vale, 30,5 não; com 4 mensagens não concorre', () => {
    const others = [person('Bia', { medianReplyMinutes: 100 }), person('Caio', { medianReplyMinutes: 20 })];
    expect(
      trophyOf(
        chat([person('Ana', { medianReplyMinutes: 30 }), person('Bia', { medianReplyMinutes: 100 })]),
        'relampago',
      ),
    ).toMatchObject({ winner: 'Ana', value: 30 });
    expect(
      trophyOf(
        chat([person('Ana', { medianReplyMinutes: 30.5 }), person('Bia', { medianReplyMinutes: 100 })]),
        'relampago',
      ),
    ).toBeUndefined();
    // Ana é a mais rápida, mas com 4 mensagens não concorre: vence a Caio (20 min).
    expect(
      trophyOf(chat([person('Ana', { messages: 4, medianReplyMinutes: 1 }), ...others]), 'relampago'),
    ).toMatchObject({ winner: 'Caio' });
    expect(
      trophyOf(chat([person('Ana', { messages: 5, medianReplyMinutes: 1 }), ...others]), 'relampago'),
    ).toMatchObject({ winner: 'Ana' });
  });

  it('sem-pressa: mediana 15 vale, 14,9 não; com 4 mensagens não concorre', () => {
    const bia = person('Bia', { medianReplyMinutes: 5 });
    expect(trophyOf(chat([person('Ana', { medianReplyMinutes: 15 }), bia]), 'sem-pressa')).toMatchObject({
      winner: 'Ana',
      value: 15,
    });
    expect(trophyOf(chat([person('Ana', { medianReplyMinutes: 14.9 }), bia]), 'sem-pressa')).toBeUndefined();
    const caio = person('Caio', { medianReplyMinutes: 60 });
    expect(
      trophyOf(chat([person('Ana', { messages: 4, medianReplyMinutes: 300 }), bia, caio]), 'sem-pressa'),
    ).toMatchObject({ winner: 'Caio' });
  });

  it('fantasma: exatamente 1/3 da média vale; acima não; grupo de 2 nunca', () => {
    // Ana 1, Bia 4, Caio 4 → média 3; 1 × 3 ≤ 3 → vale.
    const make = (others: number) =>
      chat([
        person('Ana', { messages: 1 }),
        person('Bia', { messages: others }),
        person('Caio', { messages: others }),
      ]);
    expect(trophyOf(make(4), 'fantasma')).toMatchObject({ winner: 'Ana', value: 1 });
    // Bia 3, Caio 3 → média 7/3; 3 > 7/3 → não vale.
    expect(trophyOf(make(3), 'fantasma')).toBeUndefined();
    const two = chat([person('Ana', { messages: 1 }), person('Bia', { messages: 100 })]);
    expect(trophyOf(two, 'fantasma')).toBeUndefined();
  });

  it('ima (grupo): 5 respostas recebidas vale, 4 não', () => {
    const make = (count: number) =>
      chat([person('Ana'), person('Bia'), person('Caio')], {
        replyPairs: [
          { from: 'Bia', to: 'Ana', count },
          { from: 'Ana', to: 'Bia', count: 1 },
        ],
      });
    expect(trophyOf(make(5), 'ima')).toMatchObject({ winner: 'Ana', value: 5 });
    expect(trophyOf(make(4), 'ima')).toBeUndefined();
  });

  it('abre-alas (grupo): vence o firstMessageAt mais antigo; todos iguais → some', () => {
    const early = chat([
      person('Ana', { firstMessageAt: T0 + HOUR }),
      person('Bia', { firstMessageAt: T0 }),
      person('Caio', { firstMessageAt: T0 + 2 * HOUR }),
    ]);
    expect(trophyOf(early, 'abre-alas')).toMatchObject({ winner: 'Bia', value: T0 });
    expect(trophyOf(chat([person('Ana'), person('Bia'), person('Caio')]), 'abre-alas')).toBeUndefined();
  });

  it.each([
    ['carinho', 'loveWords'],
    ['bom-dia', 'goodMorning'],
    ['boa-noite', 'goodNight'],
  ] as const)('%s (dupla): 3 vale, 2 não', (id, field) => {
    const make = (v: number) =>
      chat([person('Ana'), person('Bia')], { isGroup: false, pair: { [field]: [v, 0] } });
    expect(trophyOf(make(3), id)).toMatchObject({ winner: 'Ana', value: 3 });
    expect(trophyOf(make(2), id)).toBeUndefined();
  });

  // Ciclo 2 (decisão T1): "Carinho em Emoji" saiu do catálogo — usava `topEmojis` (só o top 5 por pessoa),
  // que não é dado completo. Corações fora do top 5 não podem mudar nenhum troféu.
  it('emoji-carinho saiu do catálogo (T1): corações em topEmojis não geram troféu', () => {
    expect(TROPHIES.map((t) => t.id)).not.toContain('emoji-carinho');
    const stats = chat(
      [
        person('Ana', { topEmojis: [{ key: '❤️', count: 30 }] }),
        person('Bia', { topEmojis: [{ key: '😂', count: 50 }] }),
      ],
      { isGroup: false },
    );
    expect(ids(stats)).not.toContain('emoji-carinho');
  });
});

// ---------------------------------------------------------------------------
// 2. Fronteiras dos mínimos — arquétipos
// ---------------------------------------------------------------------------

describe('fronteiras dos mínimos: arquétipos', () => {
  it('motor: (parte × n) exatamente 1,5 vale; 1,495 não', () => {
    const dupla = (a: number, b: number) =>
      chat([person('Ana', { messages: a }), person('Bia', { messages: b })], { isGroup: false });
    expect(archetypeOf(dupla(3, 1), 'Ana')).toBe('motor');
    expect(archetypeOf(dupla(299, 101), 'Ana')).toBe('equilibrio');
    const grupo = chat([
      person('Ana', { messages: 6 }),
      person('Bia', { messages: 3 }),
      person('Caio', { messages: 3 }),
    ]);
    expect(archetypeOf(grupo, 'Ana')).toBe('motor');
  });

  // Taxas com razão EXATA de 1,5 (6/10 contra 8/20 da conversa). Em ponto flutuante,
  // 0,6 / 0,4 = 1,4999999999999998: se a regra comparar a divisão direto com 1,5, a fronteira falha.
  const ratioRows: [string, (v: number) => PersonInput, number][] = [
    ['microfone', (v) => ({ media: { audio: v } }), 1],
    ['figurinhas', (v) => ({ media: { sticker: v } }), 1],
    ['paparazzi', (v) => ({ media: { image: v } }), 1],
    ['coruja', (v) => ({ nightMessages: v }), 1],
    ['despertador', (v) => ({ earlyMessages: v }), 1],
    ['quebra-gelo', (v) => ({ conversationStarts: v }), 1],
    ['artista', (v) => ({ emojis: v }), 2],
  ];

  it.each(ratioRows)(
    '%s: taxa exatamente 1,5× a da conversa vale (documentado como "≥ 1,5×")',
    (id, set, k) => {
      // Ana: 6k em 10k mensagens; Bia: 2k em 10k. Conversa: 8k em 20k. Razão exata = 0,6 / 0,4 = 1,5.
      const stats = chat(
        [
          person('Ana', { messages: 10 * k, ...set(6 * k) }),
          person('Bia', { messages: 10 * k, ...set(2 * k) }),
        ],
        { isGroup: false },
      );
      expect(archetypeOf(stats, 'Ana')).toBe(id);
    },
  );

  it.each(ratioRows)('%s: taxa abaixo de 1,5× não vale', (_id, set, k) => {
    // Ana 6k/10k, Bia 3k/10k → razão 0,6 / 0,45 = 1,33.
    const stats = chat(
      [
        person('Ana', { messages: 10 * k, ...set(6 * k) }),
        person('Bia', { messages: 10 * k, ...set(3 * k) }),
      ],
      { isGroup: false },
    );
    expect(archetypeOf(stats, 'Ana')).toBe('equilibrio');
  });

  it('microfone: mínimo absoluto de 5 áudios (4 não vale mesmo com razão alta)', () => {
    const make = (audio: number) =>
      chat([person('Ana', { media: { audio } }), person('Bia')], { isGroup: false });
    expect(archetypeOf(make(5), 'Ana')).toBe('microfone');
    expect(archetypeOf(make(4), 'Ana')).toBe('equilibrio');
  });

  it('artista: mínimo absoluto de 10 emojis', () => {
    const make = (emojis: number) =>
      chat([person('Ana', { emojis }), person('Bia', { emojis: 1 })], { isGroup: false });
    expect(archetypeOf(make(10), 'Ana')).toBe('artista');
    expect(archetypeOf(make(9), 'Ana')).toBe('equilibrio');
  });

  it('plateia / detetive: razão 1,4× vale, abaixo não', () => {
    // Ana 7/10, Bia 3/10 → 0,7 / 0,5 = 1,4.
    const laughs = (a: number, b: number) =>
      chat(
        [person('Ana', { laughs: a, laughRate: a / 10 }), person('Bia', { laughs: b, laughRate: b / 10 })],
        { isGroup: false },
      );
    expect(archetypeOf(laughs(7, 3), 'Ana')).toBe('plateia');
    expect(archetypeOf(laughs(7, 4), 'Ana')).toBe('equilibrio');
    const questions = (a: number, b: number) =>
      chat([person('Ana', { questions: a }), person('Bia', { questions: b })], { isGroup: false });
    expect(archetypeOf(questions(7, 3), 'Ana')).toBe('detetive');
    expect(archetypeOf(questions(7, 4), 'Ana')).toBe('equilibrio');
  });

  it('filosofia: exige 10 mensagens; 9 não concorre', () => {
    const make = (messages: number) =>
      chat(
        [
          person('Ana', { messages, words: messages * 20, avgWordsPerMessage: 20 }),
          person('Bia', { words: 20, avgWordsPerMessage: 2 }),
        ],
        {
          isGroup: false,
        },
      );
    expect(archetypeOf(make(10), 'Ana')).toBe('filosofia');
    expect(archetypeOf(make(9), 'Ana')).not.toBe('filosofia');
  });

  it('ligeiro: mediana geral ÷ mediana da pessoa = 2 vale, < 2 não; < 5 mensagens não concorre', () => {
    const make = (mine: number, messages = 10) =>
      chat([
        person('Ana', { messages, medianReplyMinutes: mine }),
        person('Bia', { medianReplyMinutes: 10 }),
        person('Caio', { medianReplyMinutes: 20 }),
      ]);
    // medianas [5, 10, 20] → mediana 10; 10 / 5 = 2.
    expect(archetypeOf(make(5), 'Ana')).toBe('ligeiro');
    expect(archetypeOf(make(5.5), 'Ana')).toBe('equilibrio');
    expect(archetypeOf(make(5, 4), 'Ana')).not.toBe('ligeiro');
  });

  it('coracao (dupla): mínimo de 3 loveWords', () => {
    const make = (love: number) =>
      chat([person('Ana'), person('Bia')], { isGroup: false, pair: { loveWords: [love, 0] } });
    expect(archetypeOf(make(3), 'Ana')).toBe('coracao');
    expect(archetypeOf(make(2), 'Ana')).toBe('equilibrio');
  });

  it('invisivel: exatamente 1/4 da média NÃO é invisível ("< 1/4"); abaixo é', () => {
    // Ana 1, outros 5 → média 4 → 1 × 4 < 4 é falso.
    const make = (others: number) =>
      chat([
        person('Ana', { messages: 1 }),
        ...['Bia', 'Caio', 'Duda'].map((n) => person(n, { messages: others })),
      ]);
    expect(archetypeOf(make(5), 'Ana')).not.toBe('invisivel');
    expect(archetypeOf(make(6), 'Ana')).toBe('invisivel');
  });
});

// ---------------------------------------------------------------------------
// 3. Empates
// ---------------------------------------------------------------------------

describe('empates', () => {
  const audios = (names: string[], tied: number, rest: string[]) =>
    chat([...names.map((n) => person(n, { media: { audio: tied } })), ...rest.map((n) => person(n))]);

  it('empate de 2: vencedor + 1 coWinner, e os dois perfis listam o troféu', () => {
    const stats = audios(['Bia', 'Ana'], 4, ['Caio']);
    const report = buildReport(stats);
    expect(report.trophies.find((t) => t.id === 'locutor')).toMatchObject({
      winner: 'Ana',
      coWinners: ['Bia'],
    });
    for (const name of ['Ana', 'Bia']) {
      expect(report.profiles.find((p) => p.name === name)?.trophyIds).toContain('locutor');
    }
    expect(report.profiles.find((p) => p.name === 'Caio')?.trophyIds).not.toContain('locutor');
  });

  it(`empate de exatamente ${MAX_SHARED_WINNERS} pessoas: o troféu sai com ${MAX_SHARED_WINNERS - 1} coWinners`, () => {
    const tied = ['A1', 'A2', 'A3', 'A4', 'A5'];
    const t = trophyOf(audios(tied, 3, ['Zé']), 'locutor');
    expect(t).toMatchObject({ winner: 'A1', coWinners: ['A2', 'A3', 'A4', 'A5'] });
  });

  it(`empate de ${MAX_SHARED_WINNERS + 1} pessoas: o troféu some`, () => {
    expect(trophyOf(audios(['A1', 'A2', 'A3', 'A4', 'A5', 'A6'], 3, ['Zé']), 'locutor')).toBeUndefined();
  });

  it('todo mundo empata (grupo): o troféu some, inclusive troféu "min"', () => {
    expect(trophyOf(audios(['Ana', 'Bia', 'Caio'], 3, []), 'locutor')).toBeUndefined();
    const relampago = chat(['Ana', 'Bia', 'Caio'].map((n) => person(n, { medianReplyMinutes: 2 })));
    expect(trophyOf(relampago, 'relampago')).toBeUndefined();
  });

  it('empate em troféu "min" (relampago) com um terceiro mais lento: sai com coWinner', () => {
    const stats = chat([
      person('Bia', { medianReplyMinutes: 2 }),
      person('Ana', { medianReplyMinutes: 2 }),
      person('Caio', { medianReplyMinutes: 40 }),
    ]);
    expect(trophyOf(stats, 'relampago')).toMatchObject({ winner: 'Ana', coWinners: ['Bia'], value: 2 });
  });

  it('dupla: qualquer empate é "todo mundo empata" (tagarela, locutor, bom-dia, carinho)', () => {
    const stats = chat(
      [
        person('Ana', { media: { audio: 5 }, topEmojis: [{ key: '❤️', count: 4 }] }),
        person('Bia', { media: { audio: 5 }, topEmojis: [{ key: '🥰', count: 4 }] }),
      ],
      { isGroup: false, pair: { goodMorning: [7, 7], loveWords: [3, 3] } },
    );
    const got = ids(stats);
    for (const id of ['tagarela', 'locutor', 'bom-dia', 'carinho']) expect(got).not.toContain(id);
  });

  it('empate com pessoas que não concorrem: só conta quem concorre (2 concorrentes empatados → some)', () => {
    // Só Ana e Bia têm ≥ 20 mensagens e ≥ 5 risadas; empatam. Caio não concorre.
    const stats = chat([
      person('Ana', { messages: 20, laughs: 6, laughRate: 0.3 }),
      person('Bia', { messages: 20, laughs: 6, laughRate: 0.3 }),
      person('Caio', { messages: 5, laughs: 5, laughRate: 1 }),
    ]);
    expect(trophyOf(stats, 'risada')).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 4. Desempate
// ---------------------------------------------------------------------------

describe('desempate (ordem canônica)', () => {
  const nfc = 'José'.normalize('NFC');
  const nfd = 'José'.normalize('NFD');

  it('NFC × NFD com mesmas mensagens: decide por unidades de código (NFD "e"+U+0301 < NFC "é")', () => {
    for (const order of permutations([nfc, nfd, 'Zé'])) {
      const stats = chat(order.map((n) => person(n, { media: { audio: n === 'Zé' ? 0 : 4 } })));
      expect(trophyOf(stats, 'locutor')).toMatchObject({ winner: nfd, coWinners: [nfc] });
    }
  });

  it('mais mensagens vence o empate mesmo com nome "maior"', () => {
    const stats = chat([
      person('Ana', { messages: 10, media: { audio: 4 } }),
      person('Zuleica', { messages: 11, media: { audio: 4 } }),
      person('Caio'),
    ]);
    expect(trophyOf(stats, 'locutor')).toMatchObject({ winner: 'Zuleica', coWinners: ['Ana'] });
  });

  const tricky = [
    '👑',
    '🔥 Bia do Rolê 🔥',
    '+55 11 98765-4321',
    'Maria Eduarda Albuquerque de Souza Bragança e Orléans Pereira da Silva Júnior',
    'ana',
  ];

  it('nomes com emoji, só emoji, telefone, nome longo (~75 caracteres) e caixa diferente: ordem independe de people', () => {
    const longName = tricky[3]!;
    expect(longName.length).toBeGreaterThanOrEqual(70);
    const expected = [...tricky].sort((a, b) => a.localeCompare(b, 'pt-BR') || (a < b ? -1 : a > b ? 1 : 0));
    let first: Report | undefined;
    for (const order of permutations([...tricky, 'Ana'])) {
      const stats = chat(order.map((n) => person(n, { media: { audio: n === 'Ana' ? 0 : 4 } })));
      const report = buildReport(stats);
      const t = report.trophies.find((x) => x.id === 'locutor');
      expect(t && [t.winner, ...t.coWinners]).toEqual(expected);
      // Nome comprido e emoji chegam inteiros ao perfil, na ordem de stats.people.
      expect(report.profiles.map((p) => p.name)).toEqual(order);
      if (!first) first = report;
      else {
        expect(report.trophies).toEqual(first.trophies);
        expect(profilesByName(report)).toEqual(profilesByName(first));
      }
    }
  });

  it('compareCanonical é uma ordem total (antissimétrica e transitiva) nos nomes difíceis', () => {
    const people = TRICKY_NAMES.map((n, i) => person(n, { messages: 10 + (i % 3) }));
    for (const a of people) {
      expect(compareCanonical(a, a)).toBe(0);
      for (const b of people) {
        if (a === b) continue;
        const ab = compareCanonical(a, b);
        expect(ab).not.toBe(0);
        expect(Math.sign(ab)).toBe(-Math.sign(compareCanonical(b, a)));
        for (const c of people) {
          if (ab < 0 && compareCanonical(b, c) < 0) expect(compareCanonical(a, c)).toBeLessThan(0);
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 5. Escopo grupo × dupla
// ---------------------------------------------------------------------------

describe('escopo grupo × dupla', () => {
  it('grupo com emojis de carinho e até `pair` preenchido (fora do contrato): nenhum troféu/arquétipo de dupla', () => {
    const stats = chat(
      [
        person('Ana', {
          topEmojis: [
            { key: '❤️', count: 40 },
            { key: '🥰', count: 30 },
          ],
        }),
        person('Bia', { topEmojis: [{ key: '😂', count: 5 }] }),
        person('Caio'),
      ],
      {
        isGroup: true,
        forcePair: true,
        pair: { goodMorning: [9, 0, 0], goodNight: [9, 0, 0], loveWords: [9, 0, 0] },
      },
    );
    const report = buildReport(stats);
    for (const id of pairOnly)
      expect(
        report.trophies.map((t) => t.id),
        id,
      ).not.toContain(id);
    expect(report.profiles.map((p) => p.archetype.id)).not.toContain('coracao');
  });

  it('dupla onde direto-ao-ponto, abre-alas, ima e fantasma "valeriam": nenhum troféu de grupo; ninguém invisível', () => {
    const stats = chat(
      [
        person('Ana', { messages: 300, words: 300, avgWordsPerMessage: 1, firstMessageAt: T0 - DAY }),
        person('Bia', { messages: 20, words: 400, avgWordsPerMessage: 20 }),
      ],
      { isGroup: false, replyPairs: [{ from: 'Bia', to: 'Ana', count: 50 }] },
    );
    const got = ids(stats);
    for (const id of groupOnly) expect(got, id).not.toContain(id);
    expect(buildReport(stats).profiles.map((p) => p.archetype.id)).not.toContain('invisivel');
  });

  it('o mesmo cenário como grupo de 3 recebe os troféus de grupo (controle positivo)', () => {
    const stats = chat(
      [
        person('Ana', { messages: 300, words: 300, avgWordsPerMessage: 1, firstMessageAt: T0 - DAY }),
        person('Bia', { messages: 20, words: 400, avgWordsPerMessage: 20 }),
        person('Caio', { messages: 1 }),
      ],
      { replyPairs: [{ from: 'Bia', to: 'Ana', count: 50 }] },
    );
    expect(ids(stats)).toEqual(expect.arrayContaining(['direto-ao-ponto', 'abre-alas', 'ima', 'fantasma']));
  });
});

// ---------------------------------------------------------------------------
// 6. Valores inválidos (fora do contrato, mas a saída precisa continuar limpa)
// ---------------------------------------------------------------------------

describe('valores inválidos (NaN, Infinity, negativos)', () => {
  const BAD = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, -1e17] as const;

  /** Caminhos numéricos de PersonStats que dá para estragar. */
  const PERSON_FIELDS: [string, (p: PersonStats, v: number) => void][] = [
    ...(
      [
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
        'medianReplyMinutes',
        'activeDays',
        'firstMessageAt',
        'lastMessageAt',
        'longestStreakDays',
        'longestMessageWords',
        'longestMonologue',
        'nightMessages',
        'earlyMessages',
      ] as const
    ).map((k): [string, (p: PersonStats, v: number) => void] => [
      k,
      (p, v) => void Object.assign(p, { [k]: v }),
    ]),
    ...(Object.keys(ZERO_MEDIA) as (keyof MediaCounts)[]).map(
      (k): [string, (p: PersonStats, v: number) => void] => [`media.${k}`, (p, v) => void (p.media[k] = v)],
    ),
    ['byHour[23]', (p, v) => void (p.byHour[23] = v)],
    ['byWeekday[0]', (p, v) => void (p.byWeekday[0] = v)],
    ['byWeekday[6]', (p, v) => void (p.byWeekday[6] = v)],
    ['topEmojis[0].count', (p, v) => void (p.topEmojis = [{ key: '❤️', count: v }])],
  ];

  const bases: [string, ChatStats][] = [
    ['grupo', randomStats({ seed: 77, people: 6, messages: 400, isGroup: true })],
    ['dupla', randomStats({ seed: 78, people: 2, messages: 300, isGroup: false })],
  ];

  function expectClean(report: Report) {
    for (const t of report.trophies) {
      expect(Number.isFinite(t.value), `${t.id}.value = ${t.value}`).toBe(true);
      expect(t.winner).toBeTruthy();
    }
    for (const text of visibleTexts(report)) expect(text, text).not.toMatch(GARBAGE);
  }

  const cases = bases.flatMap(([where, base]) =>
    PERSON_FIELDS.flatMap(([field, set]) =>
      BAD.flatMap((value) => [0, 1].map((who) => ({ where, base, field, set, value, who }))),
    ),
  );

  it.each(cases)(
    '$where: people[$who].$field = $value não quebra nem vaza lixo',
    ({ base, set, value, who }) => {
      const stats = structuredClone(base);
      set(stats.people[who]!, value);
      let report: Report | undefined;
      expect(() => (report = buildReport(stats))).not.toThrow();
      if (report) expectClean(report);
    },
  );

  it.each(
    BAD.flatMap((value) => [
      {
        what: 'replyPairs[0].count',
        value,
        mutate: (s: ChatStats): void => void (s.replyPairs[0]!.count = value),
      },
      { what: 'range.days', value, mutate: (s: ChatStats): void => void (s.range.days = value) },
      { what: 'totals.messages', value, mutate: (s: ChatStats): void => void (s.totals.messages = value) },
    ]),
  )('grupo: $what = $value não quebra nem vaza lixo', ({ mutate }) => {
    const stats = structuredClone(bases[0]![1]);
    mutate(stats);
    let report: Report | undefined;
    expect(() => (report = buildReport(stats))).not.toThrow();
    if (report) expectClean(report);
  });

  it.each(BAD.map((value) => ({ value })))(
    'dupla: pair.loveWords/goodMorning = $value não quebra nem vaza lixo',
    ({ value }) => {
      const stats = structuredClone(bases[1]![1]);
      stats.pair!.loveWords[0]!.count = value;
      stats.pair!.goodMorning[1]!.count = value;
      stats.pair!.goodNight[0]!.count = value;
      let report: Report | undefined;
      expect(() => (report = buildReport(stats))).not.toThrow();
      if (report) expectClean(report);
    },
  );

  it('abre-alas com firstMessageAt negativo fora do intervalo do Date (-1e17) não lança RangeError', () => {
    const stats = chat([person('Ana', { firstMessageAt: -1e17 }), person('Bia'), person('Caio')]);
    expect(() => buildReport(stats)).not.toThrow();
  });

  it('messages = NaN numa pessoa: resultado não depende da ordem de people', () => {
    const base = structuredClone(bases[0]![1]);
    base.people[2]!.messages = Number.NaN;
    const reference = buildReport(base);
    for (let seed = 1; seed <= 20; seed++) {
      const rng = mulberry32(seed);
      const people = [...base.people].sort(() => rng() - 0.5);
      const other = buildReport({ ...base, people });
      expect(other.trophies).toEqual(reference.trophies);
      expect(profilesByName(other)).toEqual(profilesByName(reference));
    }
  });
});

// ---------------------------------------------------------------------------
// 7. Privacidade (D1)
// ---------------------------------------------------------------------------

describe('privacidade (D1): palavra-sentinela em topWords e no título', () => {
  const SENTINEL = 'qzxsentinela';
  const TITLE_SENTINEL = 'qzxtitulo';

  /** Coloca a sentinela em TODOS os topWords (conversa e pessoas) e no título. */
  function poisoned(stats: ChatStats): ChatStats {
    return {
      ...stats,
      title: `${TITLE_SENTINEL} ${SENTINEL}`,
      topWords: [{ key: SENTINEL, count: 999 }, ...stats.topWords],
      people: stats.people.map((p) => ({ ...p, topWords: [{ key: SENTINEL, count: 99 }, ...p.topWords] })),
    };
  }
  const scrub = (stats: ChatStats): ChatStats => ({
    ...stats,
    topWords: [],
    people: stats.people.map((p) => ({ ...p, topWords: [] })),
  });
  const withoutWord = (profiles: Profile[]) =>
    profiles.map((p) => ({ ...p, highlights: p.highlights.filter((h) => h.label !== FAVORITE_WORD_LABEL) }));

  const seeds = Array.from({ length: 16 }, (_, i) => 300 + i).map((seed) => {
    const isGroup = seed % 4 !== 0;
    return { seed, isGroup, people: isGroup ? 3 + (seed % 9) : 2 };
  });

  it.each(seeds)(
    'seed $seed (grupo=$isGroup): sentinela só aparece em "Palavra favorita"',
    ({ seed, isGroup, people }) => {
      const stats = poisoned(randomStats({ seed, people, messages: 300, isGroup }));
      const report = buildReport(stats);
      expect(JSON.stringify(report.trophies)).not.toMatch(/qzx/);
      expect(JSON.stringify(report.profiles.map((p) => p.archetype))).not.toMatch(/qzx/);
      let favorites = 0;
      for (const p of report.profiles) {
        for (const h of p.highlights) {
          expect(h.label).not.toMatch(/qzx/);
          if (h.label === FAVORITE_WORD_LABEL) {
            favorites += 1;
            expect(h.value).toBe(SENTINEL);
          } else expect(h.value, h.label).not.toMatch(/qzx/);
        }
      }
      // Controle positivo: o destaque existe (senão o teste acima seria vazio).
      expect(favorites).toBe(report.profiles.length);
    },
  );

  it.each(seeds)(
    'seed $seed (grupo=$isGroup): com topWords [] os troféus e arquétipos são idênticos e só some "Palavra favorita"',
    ({ seed, isGroup, people }) => {
      const stats = poisoned(randomStats({ seed, people, messages: 300, isGroup }));
      const full = buildReport(stats);
      const clean = scrub(stats);
      const trophies = computeTrophies(clean);
      expect(trophies).toEqual(full.trophies);
      const profiles = computeProfiles(clean, trophies);
      expect(profiles).toEqual(withoutWord(full.profiles));
      for (const p of profiles) expect(p.highlights.map((h) => h.label)).not.toContain(FAVORITE_WORD_LABEL);
      // Sem palavras, só o título ainda carrega a sentinela do título (título é permitido no link, D1).
      expect(JSON.stringify({ trophies, profiles })).not.toMatch(/qzx/);
    },
  );
});

// ---------------------------------------------------------------------------
// 8. Textos
// ---------------------------------------------------------------------------

describe('textos (plural, lixo, vazios)', () => {
  function allReports(): Report[] {
    const reports = [buildReport(reportGrupo.stats), buildReport(reportDupla.stats)];
    for (let seed = 400; seed < 440; seed++) {
      const isGroup = seed % 3 !== 0;
      reports.push(
        buildReport(
          randomStats({
            seed,
            people: isGroup ? 2 + (seed % 15) : 2,
            messages: 50 + (seed % 7) * 60,
            isGroup,
          }),
        ),
      );
    }
    return reports;
  }

  it('nenhum texto com undefined/NaN/{ ou vazio; nenhum "1 mensagens" nos relatórios gerados', () => {
    for (const report of allReports()) {
      for (const text of visibleTexts(report)) {
        expect(text.trim(), JSON.stringify(text)).not.toBe('');
        expect(text).not.toMatch(GARBAGE);
        expect(text).not.toMatch(BAD_PLURAL);
      }
    }
  });

  it('todas as frases do catálogo, nos 3 níveis, em grupo e dupla: não vazias e sem placeholder', () => {
    const words = [
      { o: 'o grupo', O: 'O grupo', no: 'no grupo', do: 'do grupo' },
      { o: 'a conversa', O: 'A conversa', no: 'na conversa', do: 'da conversa' },
    ];
    for (const def of TROPHIES) {
      for (const phrase of def.phrases) {
        for (const w of words) {
          const text = phrase({ words: w, value: 150 });
          expect(text.trim(), def.id).not.toBe('');
          expect(text, def.id).not.toMatch(GARBAGE);
        }
      }
    }
  });

  it('fantasma com 1 mensagem: "só 1 mensagem" (singular)', () => {
    const stats = chat([
      person('Ana', { messages: 1 }),
      person('Bia', { messages: 9 }),
      person('Caio', { messages: 9 }),
    ]);
    expect(trophyOf(stats, 'fantasma')?.valueLabel).toBe('só 1 mensagem');
  });

  it('direto-ao-ponto com média de exatamente 1 palavra: rótulo e frase no singular', () => {
    // Caso real: alguém que só manda mensagens de 1 palavra ("ok", "bora") — dentro do contrato.
    const stats = chat([
      person('Ana', { messages: 30, words: 30, avgWordsPerMessage: 1 }),
      person('Bia', { messages: 30, words: 300, avgWordsPerMessage: 10 }),
      person('Caio', { messages: 30, words: 240, avgWordsPerMessage: 8 }),
    ]);
    const t = trophyOf(stats, 'direto-ao-ponto');
    expect(t).toBeDefined();
    expect(t?.valueLabel).not.toMatch(BAD_PLURAL);
    expect(t?.phrase).not.toMatch(BAD_PLURAL);
  });

  it('direto-ao-ponto com média 1,04 (arredonda para "1"): também sem "1 palavras"', () => {
    const stats = chat([
      person('Ana', { messages: 25, words: 26, avgWordsPerMessage: 26 / 25 }),
      person('Bia', { messages: 30, words: 300, avgWordsPerMessage: 10 }),
      person('Caio', { messages: 30, words: 240, avgWordsPerMessage: 8 }),
    ]);
    const t = trophyOf(stats, 'direto-ao-ponto');
    expect(t?.valueLabel).not.toMatch(BAD_PLURAL);
    expect(t?.phrase).not.toMatch(BAD_PLURAL);
  });

  it('relampago: 59,6 min vira "1 h" (não "60 min") e 0,4 min vira "menos de 1 min"', () => {
    const make = (m: number) =>
      chat([person('Ana', { medianReplyMinutes: m }), person('Bia', { medianReplyMinutes: 500 })]);
    // relampago exige ≤ 30; uso sem-pressa para conferir o arredondamento de 59,6.
    const slow = chat([
      person('Ana', { medianReplyMinutes: 59.6 }),
      person('Bia', { medianReplyMinutes: 1 }),
    ]);
    expect(trophyOf(slow, 'sem-pressa')?.valueLabel).toBe('1 h para responder (mediana)');
    expect(trophyOf(make(0.4), 'relampago')?.valueLabel).toBe('menos de 1 min para responder (mediana)');
  });
});

// ---------------------------------------------------------------------------
// 9. Determinismo
// ---------------------------------------------------------------------------

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

describe('determinismo', () => {
  it('não muta a entrada (stats congelado em profundidade)', () => {
    const stats = randomStats({ seed: 501, people: 7, messages: 400, isGroup: true });
    const before = JSON.stringify(stats);
    const frozen = deepFreeze(structuredClone(stats));
    expect(() => buildReport(frozen)).not.toThrow();
    expect(JSON.stringify(frozen)).toBe(before);
    expect(buildReport(frozen)).toEqual(buildReport(stats));
  });

  it('todas as permutações de people (5 pessoas, nomes difíceis, empates) dão o mesmo resultado', () => {
    const names = ['José'.normalize('NFC'), 'José'.normalize('NFD'), '👑', 'ana', 'Ana'];
    const base = chat(
      names.map((n, i) =>
        person(n, {
          media: { audio: i < 3 ? 4 : 0, sticker: 3 },
          medianReplyMinutes: i % 2 ? 3 : 7,
          questions: 6,
          emojis: i === 4 ? 20 : 12,
        }),
      ),
    );
    const reference = buildReport(base);
    for (const people of permutations(base.people)) {
      const r = buildReport({ ...base, people });
      expect(r.trophies).toEqual(reference.trophies);
      expect(profilesByName(r)).toEqual(profilesByName(reference));
    }
  });

  it('dupla: inverter people dá o mesmo resultado', () => {
    for (let seed = 600; seed < 610; seed++) {
      const stats = randomStats({ seed, people: 2, messages: 200, isGroup: false });
      const a = buildReport(stats);
      const b = buildReport({ ...stats, people: [...stats.people].reverse() });
      expect(b.trophies).toEqual(a.trophies);
      expect(profilesByName(b)).toEqual(profilesByName(a));
    }
  });
});

// ---------------------------------------------------------------------------
// 10. Fuso
// ---------------------------------------------------------------------------

type Env = { env: Record<string, string | undefined> };
const nodeProcess = (globalThis as { process?: Env }).process;

describe('fuso horário', () => {
  const zones = [
    'UTC',
    'America/Los_Angeles',
    'Pacific/Kiritimati',
    'America/St_Johns',
    'Asia/Kathmandu',
    'Pacific/Pago_Pago',
  ];
  const cases = Array.from({ length: 12 }, (_, i) => {
    const isGroup = i % 3 !== 0;
    return { seed: 700 + i, people: isGroup ? 2 + i * 3 : 2, messages: 300, isGroup };
  });

  it('checkReport passa e o relatório é idêntico em vários fusos (process.env.TZ)', () => {
    if (!nodeProcess) return;
    const original = nodeProcess.env.TZ;
    const midnight = Date.UTC(2023, 0, 1, 0, 30);
    const stamp = () => new Date(midnight).getHours();
    try {
      const baseline = new Map<number, Report>();
      const hoursSeen = new Set<number>();
      for (const zone of zones) {
        nodeProcess.env.TZ = zone;
        hoursSeen.add(stamp());
        for (const opts of cases) {
          const stats = randomStats(opts);
          expect(checkChatStats(stats)).toEqual([]);
          const report = buildReport(stats);
          expect(checkReport(report), `${zone} seed ${opts.seed}`).toEqual([]);
          const ref = baseline.get(opts.seed);
          if (ref) expect(report, `${zone} seed ${opts.seed}`).toEqual(ref);
          else baseline.set(opts.seed, report);
        }
        const abre = trophyOf(
          statsFromMessages(
            [msg('Ana', midnight), msg('Bia', midnight + 10 * MIN), msg('Caio', midnight + 20 * MIN)],
            { isGroup: true },
          ),
          'abre-alas',
        );
        expect(abre?.valueLabel, zone).toBe('desde 1 de janeiro de 2023');
      }
      // Controle: a troca de TZ teve efeito no processo (senão o teste não provaria nada).
      expect(hoursSeen.size).toBeGreaterThan(1);
    } finally {
      if (original === undefined) delete nodeProcess.env.TZ;
      else nodeProcess.env.TZ = original;
    }
  });
});
