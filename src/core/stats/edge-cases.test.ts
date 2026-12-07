/**
 * Testes extras do TESTADOR (PR #4, Tarefa 3). Só dados sintéticos, montados à mão.
 * Valores esperados calculados à mão a partir das regras do contrato (`src/core/types.ts`) e da
 * descrição do PR; nunca copiados da saída do motor.
 */
import { describe, expect, it } from 'vitest';
import { checkChatStats } from '../invariants.ts';
import type { ChatStats, Message, ParsedChat, PersonStats } from '../types.ts';
import { computeStats } from './index.ts';
import { at, chat, event, media, msg, randomChat, seededRandom } from './test-helpers.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const SIX_HOURS = 6 * HOUR;

function stats(...args: Parameters<typeof chat>): ChatStats {
  const result = computeStats(chat(...args));
  expect(checkChatStats(result)).toEqual([]);
  return result;
}
const person = (s: ChatStats, name: string): PersonStats => {
  const p = s.people.find((x) => x.name === name);
  if (!p) throw new Error(`pessoa ${name} não encontrada`);
  return p;
};
const hours = (entries: Record<number, number>): number[] =>
  Array.from({ length: 24 }, (_, h) => entries[h] ?? 0);
const weekdays = (entries: Record<number, number>): number[] =>
  Array.from({ length: 7 }, (_, d) => entries[d] ?? 0);
const raw = (author: string, ts: number, text = 'oi'): Message => ({
  ts,
  author,
  kind: 'text',
  text,
  edited: false,
});

// ---------------------------------------------------------------------------
// 1. Tempo e calendário
// ---------------------------------------------------------------------------

describe('testador: virada de dia, de semana e de ano (23:59 → 00:00)', () => {
  // 2025-12-27 = sábado (6); 2025-12-28 = domingo (0); 2025-12-31 = quarta (3); 2026-01-01 = quinta (4).
  const s = stats([
    msg('Ana', '2025-12-27 23:59', 'oi'),
    msg('Bia', '2025-12-28 00:00', 'oi'), // 1 min: resposta a Ana; vira a semana (sáb → dom)
    msg('Caio', '2025-12-31 23:59', 'feliz'), // 95h59 depois: início
    msg('Ana', '2026-01-01 00:00', 'ano'), // 1 min: resposta a Caio; vira o ano
  ]);

  it('período, dias ativos, meses', () => {
    expect(s.range).toEqual({ start: at('2025-12-27 23:59'), end: at('2026-01-01 00:00'), days: 6 });
    expect(s.totals.activeDays).toBe(4);
    expect(s.byMonth).toEqual([
      { key: '2025-12', count: 3 },
      { key: '2026-01', count: 1 },
    ]);
  });

  it('dia da semana e mapa de calor exatos', () => {
    expect(s.byWeekday).toEqual(weekdays({ 0: 1, 3: 1, 4: 1, 6: 1 }));
    const heat = Array.from({ length: 7 }, () => hours({}));
    heat[6]![23] = 1;
    heat[0]![0] = 1;
    heat[3]![23] = 1;
    heat[4]![0] = 1;
    expect(s.heatmap).toEqual(heat);
  });

  it('sequência (empate → mais antiga), dia mais cheio (empate → mais antigo) e silêncio', () => {
    expect(s.longestStreak).toEqual({ start: '2025-12-27', end: '2025-12-28', days: 2 });
    expect(s.busiestDay).toEqual({ date: '2025-12-27', count: 1 });
    expect(s.longestSilence).toEqual({
      start: at('2025-12-28 00:00'),
      end: at('2025-12-31 23:59'),
      hours: 95 + 59 / 60,
    });
  });

  it('respostas, inícios, madrugada', () => {
    expect(s.replyPairs).toEqual([
      { from: 'Ana', to: 'Caio', count: 1 },
      { from: 'Bia', to: 'Ana', count: 1 },
    ]);
    expect(s.people.map((p) => [p.name, p.conversationStarts, p.medianReplyMinutes])).toEqual([
      ['Ana', 1, 1],
      ['Bia', 0, 1],
      ['Caio', 1, null],
    ]);
    expect(person(s, 'Ana')).toMatchObject({
      byHour: hours({ 0: 1, 23: 1 }),
      byWeekday: weekdays({ 4: 1, 6: 1 }),
      activeDays: 2,
      longestStreakDays: 1,
      nightMessages: 1, // 00:00 é madrugada; 23:59 não
      earlyMessages: 0,
      firstMessageAt: at('2025-12-27 23:59'),
      lastMessageAt: at('2026-01-01 00:00'),
    });
  });
});

describe('testador: limites de madrugada (0h–4h59) e manhã cedo (5h–8h59)', () => {
  it('04:59 é madrugada, 05:00 é cedo, 08:59 é cedo, 09:00 não é nenhum', () => {
    const s = stats([
      msg('Ana', '2026-02-02 04:59'),
      msg('Ana', '2026-02-02 05:00'),
      msg('Ana', '2026-02-02 08:59'),
      msg('Ana', '2026-02-02 09:00'),
      msg('Bia', '2026-02-02 09:01'),
    ]);
    expect(person(s, 'Ana')).toMatchObject({ nightMessages: 1, earlyMessages: 2 });
  });
});

describe('testador: 29/02 por pessoa e meses vazios', () => {
  it('sequência da pessoa atravessa 29/02 e a da conversa também', () => {
    const s = stats([
      msg('Ana', '2028-02-28 10:00'),
      msg('Ana', '2028-02-29 10:00'),
      msg('Ana', '2028-03-01 10:00'),
      msg('Bia', '2028-03-01 10:05'),
      msg('Bia', '2028-06-01 10:00'), // abril e maio vazios
    ]);
    expect(person(s, 'Ana').longestStreakDays).toBe(3);
    expect(person(s, 'Bia').longestStreakDays).toBe(1);
    expect(s.longestStreak).toEqual({ start: '2028-02-28', end: '2028-03-01', days: 3 });
    expect(s.byMonth).toEqual([
      { key: '2028-02', count: 2 },
      { key: '2028-03', count: 2 },
      { key: '2028-04', count: 0 },
      { key: '2028-05', count: 0 },
      { key: '2028-06', count: 1 },
    ]);
    // 01/03 a 01/06 = 92 dias (31 + 30 + 31) sem 5 minutos
    expect(s.longestSilence.hours).toBe(92 * 24 - 5 / 60);
    expect(s.range.days).toBe(95);
  });
});

describe('testador: pausa de 6 h e de 6 h menos 1 s / 1 ms', () => {
  const base = at('2026-01-10 08:00');

  it('6 h − 1 s é resposta e a mediana fica em 359,9 (nunca 360)', () => {
    const s = stats([raw('Ana', base), raw('Bia', base + SIX_HOURS - 1000)]);
    expect(person(s, 'Bia').conversationStarts).toBe(0);
    expect(person(s, 'Bia').medianReplyMinutes).toBe(359.9);
    expect(s.replyPairs).toEqual([{ from: 'Bia', to: 'Ana', count: 1 }]);
  });

  it('6 h − 1 ms é resposta; 6 h exatas é início', () => {
    const s = stats([
      raw('Ana', base),
      raw('Bia', base + SIX_HOURS - 1), // resposta
      raw('Caio', base + 2 * SIX_HOURS - 1), // exatamente 6 h depois de Bia: início
    ]);
    expect(s.people.map((p) => [p.name, p.conversationStarts, p.medianReplyMinutes])).toEqual([
      ['Ana', 1, null],
      ['Bia', 0, 359.9],
      ['Caio', 1, null],
    ]);
    expect(s.replyPairs).toEqual([{ from: 'Bia', to: 'Ana', count: 1 }]);
    // O maior silêncio é o de 6 h exatas (Bia → Caio), não o de 6 h − 1 ms.
    expect(s.longestSilence).toEqual({
      start: base + SIX_HOURS - 1,
      end: base + 2 * SIX_HOURS - 1,
      hours: 6,
    });
  });

  it('o 1º silêncio vence o empate (dois silêncios iguais → o mais antigo)', () => {
    const s = stats([
      msg('Ana', '2026-01-10 08:00'),
      msg('Bia', '2026-01-10 10:00'),
      msg('Ana', '2026-01-10 12:00'),
    ]);
    expect(s.longestSilence).toEqual({
      start: at('2026-01-10 08:00'),
      end: at('2026-01-10 10:00'),
      hours: 2,
    });
  });
});

describe('testador: timestamps iguais e início de conversa', () => {
  it('início depois de 7 h e resposta de 0 min no mesmo timestamp', () => {
    const s = stats([
      msg('Ana', '2026-01-10 08:00'),
      msg('Bia', '2026-01-10 15:00'), // 7 h: início
      msg('Caio', '2026-01-10 15:00'), // 0 min: resposta a Bia (D4)
    ]);
    expect(s.people.map((p) => [p.name, p.conversationStarts, p.medianReplyMinutes])).toEqual([
      ['Ana', 1, null],
      ['Bia', 1, null],
      ['Caio', 0, 0],
    ]);
    expect(s.replyPairs).toEqual([{ from: 'Caio', to: 'Bia', count: 1 }]);
  });
});

describe('testador: entrada fora de ordem', () => {
  it('ordena por ts e, no empate, mantém a ordem do ARQUIVO (não a "certa")', () => {
    // Arquivo: Caio 10:05, Ana 10:00, Bia 10:05 → cronológico: Ana, Caio, Bia (Caio antes de Bia).
    const input = chat([
      msg('Caio', '2026-02-01 10:05', 'c'),
      msg('Ana', '2026-02-01 10:00', 'a'),
      msg('Bia', '2026-02-01 10:05', 'b'),
    ]);
    const snapshot = structuredClone(input);
    const s = computeStats(input);
    expect(checkChatStats(s)).toEqual([]);
    expect(s.range).toEqual({ start: at('2026-02-01 10:00'), end: at('2026-02-01 10:05'), days: 1 });
    expect(s.replyPairs).toEqual([
      { from: 'Bia', to: 'Caio', count: 1 },
      { from: 'Caio', to: 'Ana', count: 1 },
    ]);
    expect(s.people.map((p) => [p.name, p.conversationStarts, p.medianReplyMinutes])).toEqual([
      ['Ana', 1, null],
      ['Bia', 0, 0],
      ['Caio', 0, 5],
    ]);
    expect(person(s, 'Ana').firstMessageAt).toBe(at('2026-02-01 10:00'));
    expect(input).toEqual(snapshot); // a entrada não foi alterada
  });

  it('última mensagem do arquivo mais antiga que a primeira: lastMessageAt é o máximo', () => {
    const s = stats([
      msg('Ana', '2026-02-01 12:00'),
      msg('Bia', '2026-02-01 12:01'),
      msg('Ana', '2026-02-01 09:00'), // enviada offline
    ]);
    expect(person(s, 'Ana')).toMatchObject({
      firstMessageAt: at('2026-02-01 09:00'),
      lastMessageAt: at('2026-02-01 12:00'),
      conversationStarts: 1,
      longestMonologue: 2, // 09:00 e 12:00 seguidas, sem ninguém no meio
    });
    expect(s.longestSilence).toEqual({
      start: at('2026-02-01 09:00'),
      end: at('2026-02-01 12:00'),
      hours: 3,
    });
  });
});

describe('testador: monólogo atravessa pausas ≥ 6 h', () => {
  it('3 mensagens da mesma pessoa em dias diferentes = monólogo de 3 e 3 inícios', () => {
    const s = stats([
      msg('Ana', '2026-04-01 10:00'),
      msg('Ana', '2026-04-01 20:00'),
      msg('Ana', '2026-04-02 10:00'),
      msg('Bia', '2026-04-02 10:01'),
      msg('Ana', '2026-04-02 10:02'),
    ]);
    expect(person(s, 'Ana')).toMatchObject({
      longestMonologue: 3,
      conversationStarts: 3,
      medianReplyMinutes: 1,
    });
    expect(person(s, 'Bia')).toMatchObject({
      longestMonologue: 1,
      conversationStarts: 0,
      medianReplyMinutes: 1,
    });
    expect(person(s, 'Ana').longestStreakDays).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// 2. Composição da conversa
// ---------------------------------------------------------------------------

describe('testador: pessoa só com mídia / só com apagadas', () => {
  const s = stats([
    media('Ana', '2026-03-01 10:00', 'image'),
    media('Ana', '2026-03-01 10:01', 'audio'),
    media('Caio', '2026-03-01 10:02', 'deleted'),
    media('Caio', '2026-03-01 10:03', 'deleted'),
    msg('Bia', '2026-03-01 10:04', 'kkk 😂'),
  ]);

  it('só mídia: tudo de texto em 0, rankings vazios', () => {
    expect(person(s, 'Ana')).toMatchObject({
      messages: 2,
      words: 0,
      chars: 0,
      avgWordsPerMessage: 0,
      media: { image: 1, video: 0, audio: 1, sticker: 0, gif: 0, document: 0, other: 0 },
      deleted: 0,
      questions: 0,
      laughs: 0,
      laughRate: 0,
      emojis: 0,
      topEmojis: [],
      topWords: [],
      longestMessageWords: 0,
      longestMonologue: 2,
    });
  });

  it('só apagadas: deleted conta, mídia não', () => {
    expect(person(s, 'Caio')).toMatchObject({
      messages: 2,
      deleted: 2,
      media: { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 },
      words: 0,
      avgWordsPerMessage: 0,
      medianReplyMinutes: 1, // a 1ª apagada responde Ana
    });
    expect(s.totals).toMatchObject({ messages: 5, media: 2, audios: 1, deleted: 2, laughs: 1, emojis: 1 });
    expect(person(s, 'Bia').laughRate).toBe(1);
  });
});

describe('testador: grupo com 7 pessoas — desempate de replyPairs com acento', () => {
  it('empate em count → from (pt-BR: Álvaro antes de Ana), depois to', () => {
    // Cada linha gera exatamente 1 resposta from → to. Pausas de 1 min.
    const pairs: [string, string][] = [
      ['Ana', 'Bia'],
      ['Álvaro', 'Bia'],
      ['Ana', 'Álvaro'],
      ['Zeca', 'Bia'],
      ['Bia', 'Ana'],
      ['Íris', 'Davi'],
      ['Edu', 'Íris'],
    ];
    const messages: Message[] = [];
    let t = at('2026-07-01 08:00');
    for (const [from, to] of pairs) {
      // Pausa de 7 h antes de cada par para cada um virar uma conversa isolada.
      messages.push(raw(to, t));
      messages.push(raw(from, t + MIN));
      t += 7 * HOUR;
    }
    const s = stats(messages);
    expect(s.totals.participants).toBe(7);
    // Collator pt-BR: Álvaro < Ana < Bia < Edu < Íris < Zeca
    expect(s.replyPairs).toEqual([
      { from: 'Álvaro', to: 'Bia', count: 1 },
      { from: 'Ana', to: 'Álvaro', count: 1 },
      { from: 'Ana', to: 'Bia', count: 1 },
      { from: 'Bia', to: 'Ana', count: 1 },
      { from: 'Edu', to: 'Íris', count: 1 },
      { from: 'Íris', to: 'Davi', count: 1 },
      { from: 'Zeca', to: 'Bia', count: 1 },
    ]);
  });
});

describe('testador: eventos de sistema', () => {
  it('conta removed e ignora tipos fora da lista', () => {
    const s = stats(
      [msg('Ana', '2026-03-01 10:00'), msg('Bia', '2026-03-01 10:01'), msg('Caio', '2026-03-01 10:02')],
      {
        events: [
          event('2026-03-01 09:00', 'removed'),
          event('2026-03-01 09:01', 'removed'),
          event('2026-03-01 09:02', 'icon_changed'),
          event('2026-03-01 09:03', 'admin_changed'),
          event('2026-03-01 09:04', 'other'),
          event('2026-03-01 09:05', 'joined'),
        ],
      },
    );
    expect(s.events).toEqual({ joined: 1, left: 0, added: 0, removed: 2, renamed: 0 });
  });
});

describe('testador: limites dos rankings', () => {
  it('topWords da conversa ≤ 30, topEmojis ≤ 20, da pessoa ≤ 5; empate → 1ª aparição', () => {
    const words = Array.from({ length: 35 }, (_, i) => `palavra${String.fromCharCode(97 + (i % 26))}${i}`);
    const emojis = [...'😀😁😂🤣😃😄😅😆😉😊😋😎😍😘🥰😗😙😚🙂🤗🤩🤔🤨😐😑'];
    const s = stats([
      msg('Ana', '2026-03-01 10:00', words.join(' ')),
      msg('Bia', '2026-03-01 10:01', emojis.join('')),
    ]);
    expect(s.topWords).toHaveLength(30);
    expect(s.topWords.map((c) => c.key)).toEqual(words.slice(0, 30));
    expect(s.topEmojis).toHaveLength(20);
    expect(s.topEmojis.map((c) => c.key)).toEqual(emojis.slice(0, 20));
    expect(person(s, 'Ana').topWords.map((c) => c.key)).toEqual(words.slice(0, 5));
    expect(person(s, 'Bia').topEmojis.map((c) => c.key)).toEqual(emojis.slice(0, 5));
    expect(person(s, 'Bia').emojis).toBe(25);
    expect(person(s, 'Ana').words).toBe(35);
  });
});

// ---------------------------------------------------------------------------
// 3. Conteúdo do texto (pela API pública computeStats)
// ---------------------------------------------------------------------------

describe('testador: texto vazio entra na média de palavras', () => {
  it('mensagem de texto vazia conta como texto com 0 palavras', () => {
    const s = stats([
      msg('Ana', '2026-03-01 10:00', ''),
      msg('Ana', '2026-03-01 10:01', 'um dois'),
      msg('Bia', '2026-03-01 10:02'),
    ]);
    expect(person(s, 'Ana')).toMatchObject({
      words: 2,
      chars: 7,
      avgWordsPerMessage: 1,
      longestMessageWords: 2,
    });
  });
});

describe('testador: números, hífen, apóstrofo, maiúsculas, acentos', () => {
  const s = stats([
    msg('Ana', '2026-03-01 10:00', 'Paguei R$ 50,00 às 10:30 no guarda-chuva'),
    msg('Ana', '2026-03-01 10:01', "CAFÉ Café café cafe pé-de-moleque d'água"),
    msg('Bia', '2026-03-01 10:02', 'ok'),
  ]);

  it('contagem de palavras com números (vírgula e dois-pontos separam)', () => {
    // Paguei, R, 50, 00, às, 10, 30, no, guarda-chuva = 9; CAFÉ, Café, café, cafe, pé-de-moleque, d'água = 6
    expect(person(s, 'Ana').words).toBe(15);
    expect(person(s, 'Ana').longestMessageWords).toBe(9);
  });

  it('maiúsculas viram a mesma chave; com e sem acento são chaves DIFERENTES', () => {
    expect(person(s, 'Ana').topWords).toEqual([
      { key: 'café', count: 3 },
      { key: 'paguei', count: 1 },
      { key: 'guarda-chuva', count: 1 },
      { key: 'cafe', count: 1 },
      { key: 'pé-de-moleque', count: 1 },
    ]);
  });
});

describe('testador: risadas pela API pública', () => {
  const cases: [string, boolean][] = [
    ['kkk', true],
    ['KKKK', true],
    ['rsrs', true],
    ['hahaha', true],
    ['hehe', true],
    ['Haha!', true],
    ['KKKKKKKK😂', true],
    ['cursos de verão', false],
    ['kkkcasa', false],
    ['kk', false],
    ['aha', false],
    ['pesquisa', false],
  ];
  it.each(cases)('"%s" → risada = %s', (text, laugh) => {
    const s = stats([msg('Ana', '2026-03-01 10:00', text), msg('Bia', '2026-03-01 10:01', 'tá')]);
    expect(person(s, 'Ana').laughs).toBe(laugh ? 1 : 0);
  });

  it('risada não entra no ranking; várias risadas na mesma mensagem contam 1', () => {
    const s = stats([
      msg('Ana', '2026-03-01 10:00', 'kkkk rsrs hahaha piada'),
      msg('Bia', '2026-03-01 10:01', 'tá'),
    ]);
    expect(person(s, 'Ana')).toMatchObject({ laughs: 1, words: 4, topWords: [{ key: 'piada', count: 1 }] });
  });
});

describe('testador: emojis pela API pública', () => {
  const FAMILY = '\u{1f468}\u{200d}\u{1f469}\u{200d}\u{1f467}';
  const s = stats([
    msg('Ana', '2026-03-01 10:00', `${FAMILY} 👍🏽 🇧🇷 1\u{fe0f}\u{20e3} ❤ ❤️`),
    msg('Bia', '2026-03-01 10:01', 'Marca© Registrada® Coisa™'),
  ]);

  it('ZWJ, tom de pele, bandeira e tecla contam 1 cada; ❤ e ❤️ são a mesma chave', () => {
    expect(person(s, 'Ana')).toMatchObject({ emojis: 6, words: 0 });
    expect(person(s, 'Ana').topEmojis).toEqual([
      { key: '❤️', count: 2 },
      { key: FAMILY, count: 1 },
      { key: '👍🏽', count: 1 },
      { key: '🇧🇷', count: 1 },
      { key: '1\u{fe0f}\u{20e3}', count: 1 },
    ]);
  });

  it('©, ® e ™ não são emoji, e não quebram a palavra em duas', () => {
    expect(person(s, 'Bia')).toMatchObject({ emojis: 0, words: 3, topEmojis: [] });
    expect(person(s, 'Bia').topWords.map((c) => c.key)).toEqual(['marca', 'registrada', 'coisa']);
  });

  it('chars conta code points (emoji com tom de pele = 2)', () => {
    // família 5 + espaço + 👍🏽 2 + espaço + 🇧🇷 2 + espaço + 1️⃣ 3 + espaço + ❤ 1 + espaço + ❤️ 2 = 20
    expect(person(s, 'Ana').chars).toBe(20);
  });

  it('bandeira arco-íris com e sem U+FE0F deveria ser a mesma chave', () => {
    const withVs = '\u{1f3f3}\u{fe0f}\u{200d}\u{1f308}';
    const withoutVs = '\u{1f3f3}\u{200d}\u{1f308}';
    const r = stats([
      msg('Ana', '2026-03-01 10:00', `${withVs} ${withoutVs}`),
      msg('Bia', '2026-03-01 10:01'),
    ]);
    expect(person(r, 'Ana').emojis).toBe(2);
    expect(person(r, 'Ana').topEmojis).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// 4. Dupla
// ---------------------------------------------------------------------------

describe('testador: dupla — bom dia, boa noite e carinho', () => {
  const s = stats(
    [
      msg('Lia', '2026-05-01 07:00', 'Bom diaaa ☀️'),
      msg('Rui', '2026-05-01 07:01', 'bomdia! bom dia de novo'), // 1 mensagem = 1
      msg('Lia', '2026-05-01 07:02', 'te amo 😍'), // texto e emoji na mesma: 1
      msg('Rui', '2026-05-01 07:03', 'saudade'),
      msg('Lia', '2026-05-01 22:00', 'boa noite'),
      msg('Rui', '2026-05-01 22:01', 'boa noitinha, meu bem'),
      media('Lia', '2026-05-01 22:02', 'sticker'), // mídia nunca conta
      msg('Rui', '2026-05-01 22:03', 'boa tarde'), // não conta
    ],
    { isGroup: false },
  );

  it('contagens exatas por pessoa, na ordem de people', () => {
    expect(s.people.map((p) => p.name)).toEqual(['Lia', 'Rui']);
    expect(s.pair).toEqual({
      starts: [
        { key: 'Lia', count: 2 },
        { key: 'Rui', count: 0 },
      ],
      goodMorning: [
        { key: 'Lia', count: 1 },
        { key: 'Rui', count: 1 },
      ],
      goodNight: [
        { key: 'Lia', count: 1 },
        { key: 'Rui', count: 1 },
      ],
      loveWords: [
        { key: 'Lia', count: 1 },
        { key: 'Rui', count: 2 },
      ],
      medianReplyMinutes: [
        { key: 'Lia', count: 1 },
        { key: 'Rui', count: 1 },
      ],
      longestCallOrSilenceHours: 14 + 57 / 60,
    });
  });

  it('"bom-dia" com hífen também é bom dia', () => {
    const r = stats([msg('Lia', '2026-05-01 07:00', 'bom-dia'), msg('Rui', '2026-05-01 07:01')], {
      isGroup: false,
    });
    expect(r.pair?.goodMorning).toEqual([
      { key: 'Lia', count: 1 },
      { key: 'Rui', count: 0 },
    ]);
  });

  it('"pelo amor de Deus" não é carinho', () => {
    const r = stats([msg('Lia', '2026-05-01 07:00', 'pelo amor de Deus'), msg('Rui', '2026-05-01 07:01')], {
      isGroup: false,
    });
    expect(r.pair?.loveWords).toEqual([
      { key: 'Lia', count: 0 },
      { key: 'Rui', count: 0 },
    ]);
  });

  it('"bjo", "bjos" e corações coloridos contam como carinho', () => {
    const r = stats(
      [
        msg('Lia', '2026-05-01 07:00', 'bjo'),
        msg('Lia', '2026-05-01 07:01', 'bjos'),
        msg('Lia', '2026-05-01 07:02', '💜'),
        msg('Rui', '2026-05-01 07:03', '🖤'),
      ],
      { isGroup: false },
    );
    expect(r.pair?.loveWords).toEqual([
      { key: 'Lia', count: 3 },
      { key: 'Rui', count: 1 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// 5. Oráculo independente (não repete a lógica do motor) sobre conversas aleatórias
// ---------------------------------------------------------------------------

/**
 * Recalcula vários campos por um caminho diferente do motor:
 * - D3 por SEGMENTAÇÃO (corta a conversa em trechos nas pausas ≥ 6 h e conta trocas de autor
 *   dentro de cada trecho), em vez de olhar só a mensagem anterior;
 * - calendário com `Date#getUTC*` e `toISOString` (o motor usa aritmética de índice de dia);
 * - mediana por ordenação simples em minutos.
 */
function oracle(input: ParsedChat) {
  const msgs = input.messages
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.ts - b.m.ts || a.i - b.i)
    .map((x) => x.m);
  const segments: Message[][] = [];
  for (const m of msgs) {
    const seg = segments.at(-1);
    const last = seg?.at(-1);
    if (!seg || !last || m.ts - last.ts >= SIX_HOURS) segments.push([m]);
    else seg.push(m);
  }
  const starts = new Map<string, number>();
  const gaps = new Map<string, number[]>();
  const pairs = new Map<string, number>();
  for (const seg of segments) {
    starts.set(seg[0]!.author, (starts.get(seg[0]!.author) ?? 0) + 1);
    for (let i = 1; i < seg.length; i++) {
      const a = seg[i - 1]!;
      const b = seg[i]!;
      if (a.author === b.author) continue;
      gaps.set(b.author, [...(gaps.get(b.author) ?? []), (b.ts - a.ts) / MIN]);
      const k = `${b.author}|${a.author}`;
      pairs.set(k, (pairs.get(k) ?? 0) + 1);
    }
  }
  const median = (xs: number[] | undefined): number | null => {
    if (!xs?.length) return null;
    const s = [...xs].sort((x, y) => x - y);
    const n = s.length;
    const v = n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
    return Math.min(Math.round(v * 10) / 10, 359.9);
  };
  const perDate = new Map<string, number>();
  const heat = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const m of msgs) {
    const d = new Date(m.ts);
    const iso = d.toISOString().slice(0, 10);
    perDate.set(iso, (perDate.get(iso) ?? 0) + 1);
    heat[d.getUTCDay()]![d.getUTCHours()]!++;
  }
  let busiest = { date: '', count: -1 };
  for (const [date, count] of [...perDate].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (count > busiest.count) busiest = { date, count };
  }
  let silence = { start: msgs[0]!.ts, end: msgs[0]!.ts, hours: 0 };
  let best = -1;
  for (let i = 1; i < msgs.length; i++) {
    const g = msgs[i]!.ts - msgs[i - 1]!.ts;
    if (g > best) {
      best = g;
      silence = { start: msgs[i - 1]!.ts, end: msgs[i]!.ts, hours: g / HOUR };
    }
  }
  const pairList = [...pairs]
    .map(([k, count]) => {
      const [from = '', to = ''] = k.split('|');
      return { from, to, count };
    })
    .sort(
      (a, b) =>
        b.count - a.count || a.from.localeCompare(b.from, 'pt-BR') || a.to.localeCompare(b.to, 'pt-BR'),
    )
    .slice(0, 20);
  return { starts, gaps, median, pairList, busiest, heat, silence };
}

/** Embaralha um pouco (troca vizinhos) e injeta pausas de exatamente 6 h e 6 h − 1 ms. */
function messy(seed: number, messages: number, people: number): ParsedChat {
  const base = randomChat({ seed, messages, people });
  const rand = seededRandom(seed * 7919);
  const list = base.messages.map((m) => ({ ...m }));
  let shift = 0;
  for (let i = 1; i < list.length; i++) {
    const r = rand();
    if (r < 0.01)
      shift += SIX_HOURS - (list[i]!.ts + shift - list[i - 1]!.ts); // pausa de exatamente 6 h
    else if (r < 0.02) shift += SIX_HOURS - 1 - (list[i]!.ts + shift - list[i - 1]!.ts); // 6 h − 1 ms
    list[i]!.ts += shift;
  }
  for (let i = 1; i < list.length; i++) {
    if (rand() < 0.02) [list[i - 1], list[i]] = [list[i]!, list[i - 1]!]; // fora de ordem
  }
  return { ...base, messages: list };
}

describe('testador: oráculo independente em conversas aleatórias (com bagunça)', () => {
  const cases = [
    { seed: 101, messages: 300, people: 2 },
    { seed: 102, messages: 2_000, people: 2 },
    { seed: 103, messages: 1_500, people: 4 },
    { seed: 104, messages: 4_000, people: 9 },
    { seed: 105, messages: 6_000, people: 12 },
  ];
  it.each(cases)('semente $seed: $messages msgs, $people pessoas', ({ seed, messages, people }) => {
    const input = messy(seed, messages, people);
    const s = computeStats(input);
    expect(checkChatStats(s)).toEqual([]);
    const o = oracle(input);
    for (const p of s.people) {
      expect([p.name, p.conversationStarts]).toEqual([p.name, o.starts.get(p.name) ?? 0]);
      expect([p.name, p.medianReplyMinutes]).toEqual([p.name, o.median(o.gaps.get(p.name))]);
    }
    expect(s.replyPairs).toEqual(o.pairList);
    expect(s.busiestDay).toEqual(o.busiest);
    expect(s.heatmap).toEqual(o.heat);
    expect(s.longestSilence).toEqual(o.silence);
  });
});
