/**
 * Ciclo 3 do PR #5: para cada achado consolidado do ciclo 2, um teste do caso corrigido e outro do caso
 * válido vizinho. No fim, as lacunas apontadas pelas mutações do Testador (T2 com `messages` inválido,
 * médias sem mídia, limite por arquétipo, dupla no `buildReport`, `ligeiro` com ruído, desempate).
 */
import { describe, expect, it } from 'vitest';
import type { ChatStats, PersonStats, Report } from '../types.ts';
import { meetsMin } from './archetypes.ts';
import { TROPHIES } from './catalog.ts';
import { buildContext, textMessages } from './context.ts';
import { valid } from './format.ts';
import { buildReport, computeProfiles, computeTrophies } from './index.ts';
import { highlightsOf } from './profiles.ts';
import { msg, mulberry32, statsFromMessages } from './test-helpers.ts';

const T0 = Date.UTC(2024, 2, 4, 10, 0);
const BASE_GROUP = statsFromMessages([msg('Ana', T0), msg('Bia', T0 + 60_000)], { isGroup: true });
const BASE_PAIR = statsFromMessages([msg('Ana', T0), msg('Bia', T0 + 60_000)], { isGroup: false });
const TEMPLATE = BASE_GROUP.people[0]!;

/** Pessoa "neutra": só textos de 1 palavra, nada de mídia, risada, pergunta etc. */
function person(name: string, o: Partial<PersonStats> = {}): PersonStats {
  const messages = o.messages ?? 20;
  const p = structuredClone(TEMPLATE);
  return {
    ...p,
    name,
    messages,
    words: messages,
    avgWordsPerMessage: 1,
    media: { ...p.media, ...Object.fromEntries(Object.keys(p.media).map((k) => [k, 0])) },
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
    byHour: Array.from({ length: 24 }, () => 0),
    byWeekday: Array.from({ length: 7 }, () => 0),
    nightMessages: 0,
    earlyMessages: 0,
    longestMonologue: 1,
    longestMessageWords: 1,
    longestStreakDays: 1,
    ...o,
  };
}

/** Pessoa com mídia; sem `words` explícito, cada mensagem de texto tem 1 palavra. */
const withMedia = (name: string, media: Partial<PersonStats['media']>, o: Partial<PersonStats> = {}) => {
  const p = person(name, o);
  const mediaTotal = Object.values(media).reduce((a, b) => a + b, 0);
  const words = o.words ?? Math.max(0, p.messages - mediaTotal - p.deleted);
  return { ...p, words, media: { ...p.media, ...media } };
};

function chatOf(people: PersonStats[], isGroup = true, replyPairs: ChatStats['replyPairs'] = []): ChatStats {
  const base = structuredClone(isGroup ? BASE_GROUP : BASE_PAIR);
  return { ...base, isGroup, people, replyPairs };
}

const trophy = (stats: ChatStats, id: string) => computeTrophies(stats).find((t) => t.id === id);
const def = (id: string) => TROPHIES.find((t) => t.id === id)!;
const phraseOf = (stats: ChatStats, id: string, level: 0 | 1 | 2) =>
  def(id).phrases[level]({ words: buildContext(stats).words, value: trophy(stats, id)!.value });
const archetypes = (report: Pick<Report, 'profiles'>) =>
  Object.fromEntries(report.profiles.map((p) => [p.name, p.archetype.id]));
const archetypesOf = (stats: ChatStats) => archetypes({ profiles: computeProfiles(stats, []) });

// ---------------------------------------------------------------------------
// Achados do ciclo 2
// ---------------------------------------------------------------------------

describe('item 1 — Ímã: par de respostas inválido tira só aquele destinatário', () => {
  const people = ['Ana', 'Bia', 'Caio'].map((n) => person(n));
  const pairs = (caioToAna: number): ChatStats['replyPairs'] => [
    { from: 'Caio', to: 'Ana', count: caioToAna },
    { from: 'Ana', to: 'Bia', count: 7 },
    { from: 'Ana', to: 'Caio', count: 7 },
    { from: 'Bia', to: 'Ana', count: 2 },
  ];

  it('Caio → Ana NaN: a Ana sai da disputa, Bia e Caio empatam em 7 e o troféu fica de fora', () => {
    expect(trophy(chatOf(people, true, pairs(Number.NaN)), 'ima')).toBeUndefined();
  });

  it('vizinho: com o par válido a Ana recebe 11 e ganha', () => {
    expect(trophy(chatOf(people, true, pairs(9)), 'ima')).toMatchObject({
      winner: 'Ana',
      value: 11,
      coWinners: [],
    });
  });

  const four = ['Ana', 'Bia', 'Caio', 'Duda'].map((n) => person(n));
  const pool = (bToDuda: number): ChatStats['replyPairs'] => [
    { from: 'Bia', to: 'Ana', count: 10 },
    { from: 'Ana', to: 'Bia', count: 8 },
    { from: 'Ana', to: 'Caio', count: 8 },
    { from: 'Bia', to: 'Duda', count: bToDuda },
  ];

  it('a frase só usa os concorrentes válidos (Duda inválida: 10 ÷ 26 × 3 ≈ 1,15 → frase leve)', () => {
    const stats = chatOf(four, true, pool(Number.NaN));
    expect(trophy(stats, 'ima')?.phrase).toBe(phraseOf(stats, 'ima', 0));
  });

  it('vizinho: Duda válida com 1 entra na conta (10 ÷ 27 × 4 ≈ 1,48 → frase do meio)', () => {
    const stats = chatOf(four, true, pool(1));
    expect(trophy(stats, 'ima')?.phrase).toBe(phraseOf(stats, 'ima', 1));
  });
});

describe('item 2 — mínimo do arquétipo na precisão original (sem arredondar)', () => {
  // Codex: 998 × 3995 ÷ (1997 × 1331) = 1,49999981… — fica abaixo de 1,5 por 1,9e-7 (> 1e-9).
  it('Ana com 998 áudios em 1997 mensagens e Bia com 333 em 1998 não vira Microfone Aberto', () => {
    const stats = chatOf(
      [
        withMedia('Ana', { audio: 998 }, { messages: 1997 }),
        withMedia('Bia', { audio: 333 }, { messages: 1998 }),
      ],
      false,
    );
    expect(meetsMin((998 * 3995) / (1997 * 1331), 1.5)).toBe(false);
    expect(archetypesOf(stats).Ana).not.toBe('microfone');
  });

  it('vizinho: exatamente 1,5× (6/10 contra 2/10) vira Microfone Aberto', () => {
    const stats = chatOf(
      [withMedia('Ana', { audio: 6 }, { messages: 10 }), withMedia('Bia', { audio: 2 }, { messages: 10 })],
      false,
    );
    expect(archetypesOf(stats).Ana).toBe('microfone');
  });

  it('vizinho: 999 áudios em 1997 (1,5016×) vira Microfone Aberto', () => {
    const stats = chatOf(
      [
        withMedia('Ana', { audio: 999 }, { messages: 1997 }),
        withMedia('Bia', { audio: 333 }, { messages: 1998 }),
      ],
      false,
    );
    expect(archetypesOf(stats).Ana).toBe('microfone');
  });
});

describe('item 3 — mediana de resposta da conversa calculada uma vez', () => {
  it('8.000 pessoas: computeProfiles termina rápido (sem ordenar a lista por pessoa)', () => {
    const rand = mulberry32(42);
    const people = Array.from({ length: 8000 }, (_, i) =>
      person(`P${String(i).padStart(4, '0')}`, {
        messages: 5 + Math.floor(rand() * 200),
        medianReplyMinutes: rand() < 0.1 ? null : Math.round(rand() * 6000) / 100,
      }),
    );
    const stats = chatOf(people);
    const start = performance.now();
    const profiles = computeProfiles(stats, []);
    const ms = performance.now() - start;
    expect(profiles).toHaveLength(8000);
    // Com a mediana recalculada por pessoa (8.000 ordenações de 7.200 valores) passava de vários segundos.
    expect(ms).toBeLessThan(3000);
  });

  it('elegibilidade e piso de 0,5 min mantidos: resposta em 0 min vale 2 ÷ 0,5 = 4×', () => {
    const stats = chatOf([
      person('Ana', { medianReplyMinutes: 0 }),
      person('Bia', { medianReplyMinutes: 2 }),
      person('Caio', { medianReplyMinutes: 2 }),
    ]);
    expect(buildContext(stats).replyMedian).toBe(2);
    expect(archetypesOf(stats).Ana).toBe('ligeiro');
  });

  it('vizinho: com só uma mediana válida não há "Resposta na Ponta da Língua"', () => {
    const stats = chatOf([person('Ana', { medianReplyMinutes: 0 }), person('Bia'), person('Caio')]);
    expect(buildContext(stats).replyMedian).toBeNull();
    expect(archetypesOf(stats).Ana).not.toBe('ligeiro');
  });

  it('vizinho: menos de 5 mensagens não pontua, mas a mediana entra na conta da conversa', () => {
    const stats = chatOf([
      person('Ana', { messages: 4, medianReplyMinutes: 0.1 }),
      person('Bia', { medianReplyMinutes: 3 }),
      person('Caio', { medianReplyMinutes: 3 }),
    ]);
    expect(buildContext(stats).replyMedian).toBe(3);
    expect(archetypesOf(stats).Ana).not.toBe('ligeiro');
  });
});

describe('item 4 — Fim do Silêncio: proporção só com concorrentes válidos', () => {
  const starts = (values: number[]) =>
    chatOf(values.map((s, i) => person(`P${i}`, { conversationStarts: s })));

  it('Codex: 6/5/5 e uma 4ª pessoa NaN → 6 ÷ 16 × 3 = 1,125 → frase leve', () => {
    const stats = starts([6, 5, 5, Number.NaN]);
    expect(trophy(stats, 'puxa-assunto')).toMatchObject({ winner: 'P0', value: 6 });
    expect(trophy(stats, 'puxa-assunto')?.phrase).toBe(phraseOf(stats, 'puxa-assunto', 0));
  });

  it('Caçador: 6 e 4 com três NaN → 6 ÷ 10 × 2 = 1,2 → frase leve (não 3× → mais forte)', () => {
    const stats = starts([6, 4, Number.NaN, Number.NaN, Number.NaN]);
    expect(trophy(stats, 'puxa-assunto')?.phrase).toBe(phraseOf(stats, 'puxa-assunto', 0));
  });

  it('vizinho: 6/5/5/0 válidos → 6 ÷ 16 × 4 = 1,5 → frase do meio', () => {
    const stats = starts([6, 5, 5, 0]);
    expect(trophy(stats, 'puxa-assunto')?.phrase).toBe(phraseOf(stats, 'puxa-assunto', 1));
  });

  it('inícios acima de `messages` também saem da proporção (como NaN)', () => {
    const stats = chatOf([
      person('P0', { conversationStarts: 6 }),
      person('P1', { conversationStarts: 5 }),
      person('P2', { conversationStarts: 5 }),
      person('P3', { messages: 3, conversationStarts: 50 }),
    ]);
    expect(trophy(stats, 'puxa-assunto')).toMatchObject({ winner: 'P0', value: 6 });
    expect(trophy(stats, 'puxa-assunto')?.phrase).toBe(phraseOf(stats, 'puxa-assunto', 0));
  });
});

describe('item 5 — mensagens de texto e palavras impossíveis não contaminam a conversa', () => {
  it('mídias + apagadas acima de `messages` dá NaN (não 0)', () => {
    expect(textMessages(withMedia('Ana', { audio: 3 }, { messages: 5, deleted: 3 }))).toBeNaN();
    expect(textMessages(withMedia('Ana', { audio: 3 }, { messages: 5, deleted: 2 }))).toBe(0);
  });

  const filosofia = (caioWords: number) =>
    chatOf([
      person('Ana', { words: 240 }),
      person('Bia', { words: 100 }),
      withMedia('Caio', { audio: 10 }, { messages: 10, words: caioWords }),
    ]);

  it('Caio com 0 textos e 500 palavras: fica fora da taxa e a Ana (12 ÷ 8,5) segue Mente Filosófica', () => {
    const stats = filosofia(500);
    expect(buildContext(stats).sums.words).toEqual({ count: 340, base: 40 });
    expect(archetypesOf(stats).Ana).toBe('filosofia');
  });

  it('vizinho: Caio válido (10 áudios, 0 palavras) dá a mesma taxa e o mesmo arquétipo', () => {
    const stats = filosofia(0);
    expect(buildContext(stats).sums.words).toEqual({ count: 340, base: 40 });
    expect(archetypesOf(stats).Ana).toBe('filosofia');
  });

  it('mídia acima de `messages` tira a pessoa das médias de palavras (Prosa Longa)', () => {
    const stats = chatOf([
      person('Ana', { words: 200 }),
      person('Bia', { words: 160 }),
      withMedia('Caio', { audio: 30 }, { messages: 25, words: 900 }),
    ]);
    expect(trophy(stats, 'prosa')).toMatchObject({ winner: 'Ana', value: 10 });
  });
});

describe('item 6 — fim de semana exige os 7 dias e proporção entre 0 e 1', () => {
  const week = (sun: number, sat: number) => [sun, 0, 0, 0, 0, 0, sat];

  it('`byWeekday: []` no Caio não desfaz o veto de empate geral entre Ana e Bia', () => {
    const stats = chatOf([
      person('Ana', { byWeekday: week(5, 5) }),
      person('Bia', { byWeekday: week(5, 5) }),
      person('Caio', { byWeekday: [] }),
    ]);
    expect(trophy(stats, 'fim-de-semana')).toBeUndefined();
  });

  it('vizinho: Caio com a semana completa e 0 no fim de semana → Ana e Bia dividem', () => {
    const stats = chatOf([
      person('Ana', { byWeekday: week(5, 5) }),
      person('Bia', { byWeekday: week(5, 5) }),
      person('Caio', { byWeekday: week(0, 0) }),
    ]);
    expect(trophy(stats, 'fim-de-semana')).toMatchObject({ winner: 'Ana', coWinners: ['Bia'] });
  });

  it('`[30,0,0,0,0,0,20]` com 20 mensagens (250%) sai da disputa', () => {
    const stats = chatOf([
      person('Ana', { byWeekday: week(30, 20) }),
      person('Bia', { byWeekday: week(5, 4) }),
      person('Caio', { byWeekday: week(1, 1) }),
    ]);
    expect(trophy(stats, 'fim-de-semana')).toMatchObject({ winner: 'Bia', value: 0.45 });
  });

  it('vizinho: 40% válido ganha', () => {
    const stats = chatOf([
      person('Ana', { byWeekday: week(4, 4) }),
      person('Bia', { byWeekday: week(1, 1) }),
      person('Caio', { byWeekday: week(1, 0) }),
    ]);
    expect(trophy(stats, 'fim-de-semana')).toMatchObject({ winner: 'Ana', value: 0.4 });
  });

  it('`byWeekday` com 8 posições sai da disputa (mesmo com domingo e sábado legíveis)', () => {
    const stats = chatOf([
      person('Ana', { byWeekday: week(5, 5) }),
      person('Bia', { byWeekday: week(4, 4) }),
      person('Caio', { byWeekday: [...week(6, 6), 0] }),
    ]);
    expect(trophy(stats, 'fim-de-semana')).toMatchObject({ winner: 'Ana', value: 0.5 });
  });
});

describe('item 7 — -0 vira 0', () => {
  it('`valid(-0)` é +0', () => {
    expect(Object.is(valid(-0), 0)).toBe(true);
  });

  const telegrama = (anaWords: number) =>
    chatOf([
      person('Ana', { words: anaWords }),
      person('Bia', { words: 60 }),
      person('Caio', { words: 120 }),
    ]);

  it('`words: -0` → "0 palavras por mensagem", sem "-0"', () => {
    const t = trophy(telegrama(-0), 'direto-ao-ponto');
    expect(t).toMatchObject({ winner: 'Ana' });
    expect(Object.is(t?.value, 0)).toBe(true);
    expect(t?.valueLabel).toBe('0 palavras por mensagem (média)');
  });

  it('vizinho: `words: 0` dá o mesmo rótulo', () => {
    expect(trophy(telegrama(0), 'direto-ao-ponto')?.valueLabel).toBe('0 palavras por mensagem (média)');
  });

  it('`messages: -0` no perfil mostra "0", não "-0"', () => {
    const stats = chatOf([person('Ana', { messages: -0 }), person('Bia')]);
    const highlight = highlightsOf(stats.people[0]!, stats).find((h) => h.label === 'Mensagens');
    expect(highlight?.value).toBe('0');
  });
});

describe('item 8 — contagens de no máximo uma por mensagem acima de `messages`', () => {
  const plateia = (caioLaughs: number) =>
    chatOf([
      person('Ana', { laughs: 8, laughRate: 0.4 }),
      person('Bia', { laughs: 2, laughRate: 0.1 }),
      person('Caio', { messages: 5, laughs: caioLaughs, laughRate: Math.min(caioLaughs / 5, 1) }),
    ]);

  it('Caio com 5 mensagens e 100 risadas: fica fora da taxa e a Ana (8/20) segue Plateia Garantida', () => {
    const stats = plateia(100);
    expect(buildContext(stats).sums.laughs).toEqual({ count: 10, base: 40 });
    expect(archetypesOf(stats).Ana).toBe('plateia');
  });

  it('vizinho: Caio válido com 1 risada entra na taxa e a Ana continua Plateia Garantida', () => {
    const stats = plateia(1);
    expect(buildContext(stats).sums.laughs).toEqual({ count: 11, base: 45 });
    expect(archetypesOf(stats).Ana).toBe('plateia');
  });

  it.each([
    ['audio', 'audio', (p: PersonStats): void => void (p.media.audio = 30)],
    ['sticker + gif', 'stickerAndGif', (p: PersonStats): void => void (p.media.sticker = 30)],
    ['image + video', 'photoAndVideo', (p: PersonStats): void => void (p.media.video = 30)],
    ['nightMessages', 'night', (p: PersonStats): void => void (p.nightMessages = 30)],
    ['earlyMessages', 'early', (p: PersonStats): void => void (p.earlyMessages = 30)],
    ['questions', 'questions', (p: PersonStats): void => void (p.questions = 30)],
    ['conversationStarts', 'starts', (p: PersonStats): void => void (p.conversationStarts = 30)],
  ] as const)('%s acima de `messages` sai só da taxa %s', (_field, key, set) => {
    const caio = person('Caio', { messages: 5 });
    set(caio);
    const { sums } = buildContext(chatOf([person('Ana'), person('Bia'), caio]));
    expect(sums[key]).toEqual({ count: 0, base: 40 });
    // Vizinho: as outras taxas continuam com o Caio (base 45).
    expect(sums.laughs).toEqual({ count: 0, base: 45 });
  });
});

describe('item 9 — perfis: só 24 horas e emoji com contagem positiva', () => {
  const hours = (extra: Record<number, number>) =>
    Array.from({ length: 25 }, (_, h) => extra[h] ?? 0).slice(0, 25);

  it('`byHour` com 25 posições: a 25ª não vira "24h"', () => {
    const stats = chatOf([person('Ana', { byHour: hours({ 24: 50 }) }), person('Bia')]);
    const labels = highlightsOf(stats.people[0]!, stats).map((h) => `${h.label}: ${h.value}`);
    expect(labels.join('\n')).not.toContain('24h');
    expect(labels.some((l) => l.startsWith('Horário nobre'))).toBe(false);
  });

  it('vizinho: pico às 23h aparece', () => {
    const stats = chatOf([person('Ana', { byHour: hours({ 23: 50, 24: 90 }) }), person('Bia')]);
    expect(highlightsOf(stats.people[0]!, stats)).toContainEqual({ label: 'Horário nobre', value: '23h' });
  });

  it.each([0, Number.NaN, -1])('Emoji favorito com contagem %s não aparece', (count) => {
    const stats = chatOf([person('Ana', { topEmojis: [{ key: '😂', count }] }), person('Bia')]);
    expect(highlightsOf(stats.people[0]!, stats).map((h) => h.label)).not.toContain('Emoji favorito');
  });

  it('vizinho: contagem 3 mostra o emoji', () => {
    const stats = chatOf([person('Ana', { topEmojis: [{ key: '😂', count: 3 }] }), person('Bia')]);
    expect(highlightsOf(stats.people[0]!, stats)).toContainEqual({ label: 'Emoji favorito', value: '😂' });
  });
});

// ---------------------------------------------------------------------------
// Lacunas das mutações do Testador (ciclo 2)
// ---------------------------------------------------------------------------

describe('Testador 1 — `messages` inválido de uma pessoa não muda o resultado das outras (T2)', () => {
  const microfone = (biaMessages: number) =>
    chatOf([
      withMedia('Ana', { audio: 30 }, { messages: 40 }),
      withMedia('Bia', { audio: 4 }, { messages: biaMessages }),
      withMedia('Caio', { audio: 4 }, { messages: 40 }),
    ]);
  const reference = archetypesOf(microfone(40));

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, -1e17])('Bia com messages = %s', (bia) => {
    const stats = microfone(bia);
    expect(archetypesOf(stats).Ana).toBe('microfone');
    expect(archetypesOf(stats).Caio).toBe(reference.Caio);
    expect(trophy(stats, 'locutor')).toMatchObject({ winner: 'Ana', value: 30 });
  });

  it('vizinho: Bia válida → Ana Microfone Aberto', () => {
    expect(reference.Ana).toBe('microfone');
  });

  const artista = (biaMessages: number) =>
    chatOf([
      person('Ana', { emojis: 40 }),
      person('Bia', { messages: biaMessages, emojis: 5 }),
      person('Caio', { emojis: 10 }),
    ]);

  it('emojis de quem tem `messages` inválido não entram na taxa (count e base juntos)', () => {
    const stats = artista(Number.NaN);
    expect(buildContext(stats).sums.emojis).toEqual({ count: 50, base: 40 });
    expect(archetypesOf(stats).Ana).toBe('artista');
  });

  it('vizinho: Bia válida entra na taxa e a Ana continua Artista do Emoji', () => {
    const stats = artista(20);
    expect(buildContext(stats).sums.emojis).toEqual({ count: 55, base: 60 });
    expect(archetypesOf(stats).Ana).toBe('artista');
  });
});

describe('Testador 2 — médias de palavras descontam mídia e apagadas', () => {
  const ana = (o: Partial<PersonStats['media']>, deleted = 0) =>
    withMedia('Ana', o, { messages: 20 + (o.audio ?? 0) + (o.image ?? 0) + deleted, words: 200, deleted });

  it('Prosa Longa: Ana com 20 textos × 10 palavras + 30 áudios → valor 10 (não 4)', () => {
    const stats = chatOf([ana({ audio: 30 }), person('Bia', { words: 160 }), person('Caio', { words: 60 })]);
    expect(trophy(stats, 'prosa')).toMatchObject({ winner: 'Ana', value: 10 });
  });

  it('Prosa Longa: apagadas também saem do divisor', () => {
    const stats = chatOf([ana({}, 30), person('Bia', { words: 160 }), person('Caio', { words: 60 })]);
    expect(trophy(stats, 'prosa')).toMatchObject({ winner: 'Ana', value: 10 });
  });

  it('Modo Telegrama: Ana com 20 textos × 5 palavras + 30 fotos perde para o Caio (3)', () => {
    const stats = chatOf([
      withMedia('Ana', { image: 30 }, { messages: 50, words: 100 }),
      person('Bia', { words: 160 }),
      person('Caio', { words: 60 }),
    ]);
    // Com as fotos no divisor a Ana teria 2 palavras por mensagem e ganharia.
    expect(trophy(stats, 'direto-ao-ponto')).toMatchObject({ winner: 'Caio', value: 3 });
  });

  it('Mente Filosófica: documentos (que não dão outro arquétipo) não entram no divisor', () => {
    // Ana: 20 textos × 12 + 20 documentos. Com os documentos no divisor ela teria 6 e perderia.
    const stats = chatOf([
      withMedia('Ana', { document: 20 }, { messages: 40, words: 240 }),
      person('Bia', { words: 100 }),
      person('Caio', { words: 100 }),
    ]);
    expect(archetypesOf(stats).Ana).toBe('filosofia');
  });
});

describe('Testador 3 — limite de pessoas por arquétipo (ceil(n / aplicáveis))', () => {
  it('grupo de 4: Ana (20/40) e Bia (19/40) qualificam, mas só uma vira Microfone Aberto', () => {
    const stats = chatOf([
      withMedia('Ana', { audio: 20 }, { messages: 40 }),
      withMedia('Bia', { audio: 19 }, { messages: 40 }),
      person('Caio', { messages: 40 }),
      person('Duda', { messages: 40 }),
    ]);
    const result = archetypesOf(stats);
    expect(result.Ana).toBe('microfone');
    expect(result.Bia).not.toBe('microfone');
  });

  it('vizinho: com 13 arquétipos aplicáveis e 14 pessoas, o limite sobe para 2', () => {
    const others = Array.from({ length: 12 }, (_, i) => person(`P${String(i).padStart(2, '0')}`));
    const stats = chatOf([
      withMedia('Ana', { audio: 20 }, { messages: 40 }),
      withMedia('Bia', { audio: 19 }, { messages: 40 }),
      ...others,
    ]);
    const result = archetypesOf(stats);
    expect([result.Ana, result.Bia]).toEqual(['microfone', 'microfone']);
  });
});

describe('Testador 4 — `buildReport` de dupla usa as palavras de dupla', () => {
  it('Ana com 100 fotos e Bia com 10 textos: as frases dizem "da conversa", nunca "grupo"', () => {
    const stats = chatOf(
      [withMedia('Ana', { image: 100 }, { messages: 100, words: 0 }), person('Bia', { messages: 10 })],
      false,
    );
    const json = JSON.stringify(buildReport(stats).trophies);
    expect(json).toContain('paparazzi');
    expect(json).toContain('da conversa');
    expect(json).not.toMatch(/grupo/);
  });

  it('vizinho: o mesmo em grupo fala "do grupo"', () => {
    const stats = chatOf([
      withMedia('Ana', { image: 100 }, { messages: 100, words: 0 }),
      person('Bia', { messages: 10 }),
      person('Caio', { messages: 10 }),
    ]);
    expect(JSON.stringify(buildReport(stats).trophies)).toContain('do grupo');
  });
});

describe('Testador 5 — `ligeiro` com ruído de ponto flutuante', () => {
  it('medianas 0,8 / 0,9 / 2,3 / 50: 1,6 ÷ 0,8 = 1.9999999999999998 conta como 2×', () => {
    expect((0.9 + 2.3) / 2 / 0.8).toBeLessThan(2);
    const stats = chatOf(
      [0.8, 0.9, 2.3, 50].map((m, i) =>
        person(['Ana', 'Bia', 'Caio', 'Duda'][i]!, { medianReplyMinutes: m }),
      ),
    );
    expect(archetypesOf(stats).Ana).toBe('ligeiro');
  });

  it('vizinho: Ana em 0,81 (1,975×) não vira ligeiro', () => {
    const stats = chatOf(
      [0.81, 0.9, 2.3, 50].map((m, i) =>
        person(['Ana', 'Bia', 'Caio', 'Duda'][i]!, { medianReplyMinutes: m }),
      ),
    );
    expect(archetypesOf(stats).Ana).not.toBe('ligeiro');
  });

  it('vizinho do mínimo: razão 1,96 (5,1 contra 2,6) não pontua', () => {
    const stats = chatOf([
      person('Ana', { medianReplyMinutes: 2.6 }),
      person('Bia', { medianReplyMinutes: 5.1 }),
      person('Caio', { medianReplyMinutes: 5.1 }),
    ]);
    expect(archetypesOf(stats).Ana).not.toBe('ligeiro');
  });
});

describe('Testador 6 — desempate: `messages` inválido vai para o fim', () => {
  // Ímã não depende de `messages` (o Locutor tiraria a Ana da disputa por `perMessage`).
  const pairs: ChatStats['replyPairs'] = [
    { from: 'Caio', to: 'Ana', count: 5 },
    { from: 'Caio', to: 'Bia', count: 5 },
  ];
  const ima = (anaMessages: number, order: 'ab' | 'ba') => {
    const ana = person('Ana', { messages: anaMessages });
    const bia = person('Bia');
    const caio = person('Caio');
    return chatOf(order === 'ab' ? [ana, bia, caio] : [bia, caio, ana], true, pairs);
  };

  it.each(['ab', 'ba'] as const)('Ana com messages = NaN, ordem %s: Bia vence e a Ana divide', (order) => {
    expect(trophy(ima(Number.NaN, order), 'ima')).toMatchObject({ winner: 'Bia', coWinners: ['Ana'] });
  });

  it.each(['ab', 'ba'] as const)('vizinho: as duas válidas, ordem %s: vale a ordem alfabética', (order) => {
    expect(trophy(ima(20, order), 'ima')).toMatchObject({ winner: 'Ana', coWinners: ['Bia'] });
  });
});

describe('QA dos textos com as entradas do ciclo 3', () => {
  const GARBAGE = /undefined|NaN|Infinity|∞|null|-0\b|\{|\}|\[object|\b24h\b/;
  it.each([
    ['-0 em todo lugar', (p: PersonStats) => Object.assign(p, { words: -0, laughs: -0, emojis: -0 })],
    ['contagens acima de messages', (p: PersonStats) => Object.assign(p, { laughs: 999, questions: 999 })],
    ['arrays truncados', (p: PersonStats) => Object.assign(p, { byHour: [], byWeekday: [1] })],
    ['byHour com 30 posições', (p: PersonStats) => Object.assign(p, { byHour: Array(30).fill(3) })],
    ['emoji com contagem 0', (p: PersonStats) => Object.assign(p, { topEmojis: [{ key: '😂', count: 0 }] })],
  ])('%s: nenhum texto visível tem lixo', (_name, mutate) => {
    for (const isGroup of [true, false]) {
      const people = ['Ana', 'Bia', 'Caio']
        .slice(0, isGroup ? 3 : 2)
        .map((n, i) =>
          withMedia(
            n,
            { audio: 5 * i },
            { laughs: 3 * i, laughRate: (3 * i) / 20, conversationStarts: 4 * i },
          ),
        );
      mutate(people[0]!);
      const report = buildReport(chatOf(people, isGroup));
      const texts = [
        ...report.trophies.flatMap((t) => [t.title, t.valueLabel, t.phrase]),
        ...report.profiles.flatMap((p) => [
          p.archetype.title,
          p.archetype.description,
          ...p.highlights.map((h) => `${h.label}: ${h.value}`),
        ]),
      ];
      for (const text of texts) expect(text).not.toMatch(GARBAGE);
    }
  });
});

// ---------------------------------------------------------------------------
// Ciclo 4 (orquestrador): rechecagem final do Codex e lacunas G1–G3 do Testador.
// ---------------------------------------------------------------------------

describe('ciclo 4 — Ímã de Respostas com par de contagem 0', () => {
  const people = () => [person('Ana'), person('Bia'), person('Caio')];
  const pairs = (caioToAna: number): ChatStats['replyPairs'] => [
    { from: 'Caio', to: 'Ana', count: caioToAna },
    { from: 'Ana', to: 'Bia', count: 7 },
    { from: 'Ana', to: 'Caio', count: 7 },
    { from: 'Bia', to: 'Ana', count: 2 },
  ];

  it('par com count 0 tira o destinatário da disputa (como NaN)', () => {
    // Ana sai (soma incompleta); Bia e Caio empatam em 7 e, sem mais ninguém, todos empatam: sem troféu.
    const t = trophy(chatOf(people(), true, pairs(0)), 'ima');
    expect(t === undefined || (t.winner !== 'Ana' && !t.coWinners.includes('Ana'))).toBe(true);
    expect(t).toBeUndefined();
  });

  it('vizinho: com 9 válido, Ana vence com 11', () => {
    expect(trophy(chatOf(people(), true, pairs(9)), 'ima')).toMatchObject({ winner: 'Ana', value: 11 });
  });
});

describe('ciclo 4 — destaque de risadas com contagem impossível', () => {
  const laughs = (p: PersonStats) =>
    highlightsOf(p, buildContext(chatOf([p, person('Bia')]))).find((h) => h.label === 'Risadas');

  it('100 risadas em 25 mensagens: sem destaque (não "40%")', () => {
    expect(laughs(person('Ana', { messages: 25, laughs: 100, laughRate: 0.4 }))).toBeUndefined();
  });

  it('vizinho: 10 risadas em 25 mensagens mostra 40%', () => {
    expect(laughs(person('Ana', { messages: 25, laughs: 10, laughRate: 0.4 }))?.value).toBe(
      '40% das mensagens',
    );
  });
});

describe('ciclo 4 — proporção exata na faixa da frase (1,3×)', () => {
  const startsOf = (xs: number[]) => chatOf(xs.map((n, i) => person(`P${i}`, { conversationStarts: n })));

  it('[13,10,10,10,10,10,10,9,8]: 13 × 9 / 90 = 1,3 → frase do meio', () => {
    const stats = startsOf([13, 10, 10, 10, 10, 10, 10, 9, 8]);
    expect(trophy(stats, 'puxa-assunto')?.phrase).toBe(phraseOf(stats, 'puxa-assunto', 1));
  });

  it('vizinho: [12,10,10,10,10,10,10,10,8] (1,2×) → frase leve', () => {
    const stats = startsOf([12, 10, 10, 10, 10, 10, 10, 10, 8]);
    expect(trophy(stats, 'puxa-assunto')?.phrase).toBe(phraseOf(stats, 'puxa-assunto', 0));
  });
});

describe('ciclo 4 — G1: contagem acima de `messages` não ganha troféu', () => {
  type Setter = (p: PersonStats, n: number) => void;
  const media =
    (k: keyof PersonStats['media']): Setter =>
    (p, n) => {
      p.media[k] = n;
    };
  const field =
    (
      k: 'nightMessages' | 'earlyMessages' | 'deleted' | 'edited' | 'questions' | 'longestMonologue',
    ): Setter =>
    (p, n) => {
      p[k] = n;
    };
  const cases: [string, Setter][] = [
    ['locutor', media('audio')],
    ['figurinha', media('sticker')],
    ['paparazzi', media('image')],
    ['gif', media('gif')],
    ['coruja', field('nightMessages')],
    ['galo', field('earlyMessages')],
    ['apagador', field('deleted')],
    ['editor', field('edited')],
    ['curioso', field('questions')],
    ['monologo', field('longestMonologue')],
  ];

  it.each(cases)('%s: Caio com 30 em 5 mensagens não vence; Ana (10 de 40) vence', (id, set) => {
    const ana = person('Ana', { messages: 40 });
    const bia = person('Bia', { messages: 40 });
    const caio = person('Caio', { messages: 5 });
    set(ana, 10);
    set(bia, 9);
    set(caio, 30);
    const t = trophy(chatOf([ana, bia, caio]), id);
    expect(t?.winner).toBe('Ana');
    expect(t?.value).toBe(10);
  });

  it('risada: Caio com 999 risadas em 5 mensagens não vence', () => {
    const t = trophy(
      chatOf([
        person('Ana', { messages: 40, laughs: 16, laughRate: 0.4 }),
        person('Bia', { messages: 40, laughs: 8, laughRate: 0.2 }),
        person('Caio', { messages: 5, laughs: 999, laughRate: 0.9 }),
      ]),
      'risada',
    );
    expect(t?.winner).toBe('Ana');
  });
});

describe('ciclo 4 — G2: arquétipo não premia contagem acima de `messages`', () => {
  it('Caio com 30 áudios em 5 mensagens não vira Locutor (microfone)', () => {
    const stats = chatOf([
      withMedia('Ana', { audio: 2 }),
      person('Bia'),
      withMedia('Caio', { audio: 30 }, { messages: 5 }),
    ]);
    expect(archetypesOf(stats)['Caio']).not.toBe('microfone');
  });
});

describe('ciclo 4 — G3: quem só fala no fim de semana (100%)', () => {
  it('Ana com todas as mensagens no sábado/domingo vence com 100%', () => {
    const stats = chatOf([
      person('Ana', { messages: 20, byWeekday: [10, 0, 0, 0, 0, 0, 10] }),
      person('Bia', { messages: 20, byWeekday: [5, 3, 3, 0, 2, 2, 5] }),
      person('Caio', { messages: 20, byWeekday: [1, 4, 4, 4, 4, 2, 1] }),
    ]);
    expect(trophy(stats, 'fim-de-semana')).toMatchObject({ winner: 'Ana', value: 1 });
  });
});
