import { describe, expect, it, vi } from 'vitest';
import { checkChatStats } from '../invariants.ts';
import type { ChatStats, Message, MessageKind, PersonStats } from '../types.ts';
import { computeStats, CONVERSATION_GAP_MS } from './index.ts';
import { at, chat, event, media, msg } from './test-helpers.ts';

const HOUR = 3_600_000;

/** Calcula, confere com o oráculo e devolve. */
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
const noMedia = { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 };

describe('CONVERSATION_GAP_MS', () => {
  it('é 6 h (D3)', () => {
    expect(CONVERSATION_GAP_MS).toBe(6 * HOUR);
  });
});

describe('computeStats: grupo pequeno montado à mão', () => {
  // 2026-03-07 é sábado (6); 2026-03-09 é segunda (1).
  const messages: Message[] = [
    msg('Ana', '2026-03-07 08:00', 'Bom dia gente! Churrasco hoje?'),
    msg('Bruno', '2026-03-07 08:05', 'kkkk bora! 🔥🔥'),
    media('Carla', '2026-03-07 08:05', 'image'),
    msg('Bruno', '2026-03-07 08:10', 'churrasco churrasco churrasco'),
    media('Ana', '2026-03-07 15:00', 'audio'), // 6h50 depois: início de conversa
    msg('Ana', '2026-03-07 15:01', 'Alguém leva carvão?', { edited: true }),
    media('Carla', '2026-03-07 15:30', 'deleted'),
    media('Bruno', '2026-03-09 02:00', 'sticker'), // 34h30 depois: início
    msg('Carla', '2026-03-09 02:00', 'rsrs 😂'), // mesmo horário: resposta de 0 min
  ];
  const events = [
    event('2026-03-01 10:00', 'created'),
    event('2026-03-01 10:00', 'added'),
    event('2026-03-01 10:01', 'joined'),
    event('2026-03-01 10:02', 'renamed'),
    event('2026-03-01 10:03', 'encryption_notice'),
    event('2026-03-10 10:00', 'left'),
  ];
  const s = stats(messages, { title: 'Churrasco', events });

  it('cabeçalho, período e totais', () => {
    expect(s.schemaVersion).toBe(1);
    expect(s.title).toBe('Churrasco');
    expect(s.isGroup).toBe(true);
    expect(s.range).toEqual({ start: at('2026-03-07 08:00'), end: at('2026-03-09 02:00'), days: 3 });
    expect(s.totals).toEqual({
      messages: 9,
      words: 14,
      media: 3,
      audios: 1,
      stickers: 1,
      deleted: 1,
      edited: 1,
      laughs: 2,
      emojis: 3,
      activeDays: 2,
      participants: 3,
    });
    expect(s.pair).toBeUndefined();
  });

  it('pessoas: empate em mensagens → ordem alfabética', () => {
    expect(s.people.map((p) => p.name)).toEqual(['Ana', 'Bruno', 'Carla']);
  });

  it('Ana: inícios de conversa, pergunta, editada, sem resposta', () => {
    expect(person(s, 'Ana')).toEqual({
      name: 'Ana',
      messages: 3,
      words: 8,
      chars: 49,
      avgWordsPerMessage: 4,
      media: { ...noMedia, audio: 1 },
      deleted: 0,
      edited: 1,
      questions: 2,
      laughs: 0,
      laughRate: 0,
      emojis: 0,
      topEmojis: [],
      topWords: [
        { key: 'bom', count: 1 },
        { key: 'dia', count: 1 },
        { key: 'gente', count: 1 },
        { key: 'churrasco', count: 1 },
        { key: 'hoje', count: 1 },
      ],
      conversationStarts: 2,
      medianReplyMinutes: null,
      byHour: hours({ 8: 1, 15: 2 }),
      byWeekday: weekdays({ 6: 3 }),
      activeDays: 1,
      firstMessageAt: at('2026-03-07 08:00'),
      lastMessageAt: at('2026-03-07 15:01'),
      longestStreakDays: 1,
      longestMessageWords: 5,
      longestMonologue: 2,
      nightMessages: 0,
      earlyMessages: 1,
    } satisfies PersonStats);
  });

  it('Bruno: risada, emojis repetidos, respostas de 5 min', () => {
    expect(person(s, 'Bruno')).toEqual({
      name: 'Bruno',
      messages: 3,
      words: 5,
      chars: 42,
      avgWordsPerMessage: 2.5,
      media: { ...noMedia, sticker: 1 },
      deleted: 0,
      edited: 0,
      questions: 0,
      laughs: 1,
      laughRate: 1 / 3,
      emojis: 2,
      topEmojis: [{ key: '🔥', count: 2 }],
      topWords: [
        { key: 'churrasco', count: 3 },
        { key: 'bora', count: 1 },
      ],
      conversationStarts: 1,
      medianReplyMinutes: 5,
      byHour: hours({ 2: 1, 8: 2 }),
      byWeekday: weekdays({ 1: 1, 6: 2 }),
      activeDays: 2,
      firstMessageAt: at('2026-03-07 08:05'),
      lastMessageAt: at('2026-03-09 02:00'),
      longestStreakDays: 1,
      longestMessageWords: 3,
      longestMonologue: 1,
      nightMessages: 1,
      earlyMessages: 2,
    } satisfies PersonStats);
  });

  it('Carla: imagem, apagada, respostas de 0 min (D4)', () => {
    expect(person(s, 'Carla')).toEqual({
      name: 'Carla',
      messages: 3,
      words: 1,
      chars: 6,
      avgWordsPerMessage: 1,
      media: { ...noMedia, image: 1 },
      deleted: 1,
      edited: 0,
      questions: 0,
      laughs: 1,
      laughRate: 1 / 3,
      emojis: 1,
      topEmojis: [{ key: '😂', count: 1 }],
      topWords: [],
      conversationStarts: 0,
      medianReplyMinutes: 0, // respostas: 0, 29 e 0 min
      byHour: hours({ 2: 1, 8: 1, 15: 1 }),
      byWeekday: weekdays({ 1: 1, 6: 2 }),
      activeDays: 2,
      firstMessageAt: at('2026-03-07 08:05'),
      lastMessageAt: at('2026-03-09 02:00'),
      longestStreakDays: 1,
      longestMessageWords: 1,
      longestMonologue: 1,
      nightMessages: 1,
      earlyMessages: 1,
    } satisfies PersonStats);
  });

  it('distribuições: mês, dia da semana e mapa de calor', () => {
    expect(s.byMonth).toEqual([{ key: '2026-03', count: 9 }]);
    expect(s.byWeekday).toEqual(weekdays({ 1: 2, 6: 7 }));
    const expectedHeatmap = Array.from({ length: 7 }, () => hours({}));
    expectedHeatmap[6]![8] = 4;
    expectedHeatmap[6]![15] = 3;
    expectedHeatmap[1]![2] = 2;
    expect(s.heatmap).toEqual(expectedHeatmap);
  });

  it('rankings da conversa: empate → quem apareceu primeiro', () => {
    expect(s.topWords).toEqual([
      { key: 'churrasco', count: 4 },
      { key: 'bom', count: 1 },
      { key: 'dia', count: 1 },
      { key: 'gente', count: 1 },
      { key: 'hoje', count: 1 },
      { key: 'bora', count: 1 },
      { key: 'leva', count: 1 },
      { key: 'carvão', count: 1 },
    ]);
    expect(s.topEmojis).toEqual([
      { key: '🔥', count: 2 },
      { key: '😂', count: 1 },
    ]);
  });

  it('dia mais cheio, sequência e maior silêncio', () => {
    expect(s.busiestDay).toEqual({ date: '2026-03-07', count: 7 });
    expect(s.longestStreak).toEqual({ start: '2026-03-07', end: '2026-03-07', days: 1 });
    expect(s.longestSilence).toEqual({
      start: at('2026-03-07 15:30'),
      end: at('2026-03-09 02:00'),
      hours: 34.5,
    });
  });

  it('quem responde quem: count desc, empate → from, to', () => {
    expect(s.replyPairs).toEqual([
      { from: 'Carla', to: 'Bruno', count: 2 },
      { from: 'Bruno', to: 'Ana', count: 1 },
      { from: 'Bruno', to: 'Carla', count: 1 },
      { from: 'Carla', to: 'Ana', count: 1 },
    ]);
  });

  it('eventos de sistema', () => {
    expect(s.events).toEqual({ joined: 1, left: 1, added: 1, removed: 0, renamed: 1 });
  });
});

describe('computeStats: conversa a dois', () => {
  const s = stats(
    [
      msg('Lia', '2025-12-31 07:30', 'Bom dia, amor ❤️'),
      msg('Rui', '2025-12-31 07:45', 'bom diaaa linda'),
      msg('Rui', '2025-12-31 07:46', 'saudade'),
      msg('Lia', '2025-12-31 23:50', 'Boa noite! Feliz ano novo 🎆'), // 16h04 depois: início
      msg('Rui', '2026-01-01 00:10', 'boa noite, te amo'),
    ],
    { isGroup: false },
  );

  it('pair: uma entrada por pessoa, na ordem de people', () => {
    expect(s.people.map((p) => p.name)).toEqual(['Rui', 'Lia']);
    expect(s.pair).toEqual({
      starts: [
        { key: 'Rui', count: 0 },
        { key: 'Lia', count: 2 },
      ],
      goodMorning: [
        { key: 'Rui', count: 1 },
        { key: 'Lia', count: 1 },
      ],
      goodNight: [
        { key: 'Rui', count: 1 },
        { key: 'Lia', count: 1 },
      ],
      loveWords: [
        { key: 'Rui', count: 3 },
        { key: 'Lia', count: 1 },
      ],
      medianReplyMinutes: [{ key: 'Rui', count: 17.5 }], // Lia nunca respondeu
      longestCallOrSilenceHours: 964 / 60,
    });
    expect(person(s, 'Lia').medianReplyMinutes).toBeNull();
  });

  it('virada de ano: meses, sequência de 2 dias e silêncio', () => {
    expect(s.range.days).toBe(2);
    expect(s.byMonth).toEqual([
      { key: '2025-12', count: 4 },
      { key: '2026-01', count: 1 },
    ]);
    expect(s.longestStreak).toEqual({ start: '2025-12-31', end: '2026-01-01', days: 2 });
    expect(s.longestSilence).toEqual({
      start: at('2025-12-31 07:46'),
      end: at('2025-12-31 23:50'),
      hours: 964 / 60,
    });
    expect(s.replyPairs).toEqual([{ from: 'Rui', to: 'Lia', count: 2 }]);
  });

  it('dupla com todas as mensagens no mesmo dia', () => {
    const d = stats(
      [
        msg('Rui', '2026-06-10 09:00', 'oi'),
        msg('Lia', '2026-06-10 09:10', 'oi'),
        msg('Rui', '2026-06-10 21:00', 'boa noite'),
        msg('Lia', '2026-06-10 21:30', 'boa noite'),
      ],
      { isGroup: false },
    );
    expect(d.range.days).toBe(1);
    expect(d.totals.activeDays).toBe(1);
    expect(d.longestStreak).toEqual({ start: '2026-06-10', end: '2026-06-10', days: 1 });
    expect(d.busiestDay).toEqual({ date: '2026-06-10', count: 4 });
    expect(d.longestSilence.hours).toBe(11 + 50 / 60);
    expect(d.pair?.starts).toEqual([
      { key: 'Lia', count: 0 },
      { key: 'Rui', count: 2 },
    ]);
    expect(d.pair?.medianReplyMinutes).toEqual([{ key: 'Lia', count: 20 }]);
  });

  it('dupla marcada como grupo por evento de sistema continua sem pair', () => {
    const g = stats([msg('Rui', '2026-06-10 09:00'), msg('Lia', '2026-06-10 09:01')], {
      isGroup: true,
      events: [event('2026-06-10 08:00', 'created')],
    });
    expect(g.isGroup).toBe(true);
    expect(g.pair).toBeUndefined();
  });
});

describe('computeStats: casos de borda', () => {
  it('só 2 mensagens (mínimo possível)', () => {
    const s = stats([msg('Ana', '2026-01-10 10:00'), msg('Bia', '2026-01-10 10:03')], { isGroup: false });
    expect(s.totals.messages).toBe(2);
    expect(s.longestSilence).toEqual({
      start: at('2026-01-10 10:00'),
      end: at('2026-01-10 10:03'),
      hours: 0.05,
    });
    expect(s.replyPairs).toEqual([{ from: 'Bia', to: 'Ana', count: 1 }]);
    expect(person(s, 'Bia').medianReplyMinutes).toBe(3);
  });

  it('todas as mensagens no mesmo timestamp: silêncio de 0 h (D4) e ordem do arquivo', () => {
    const s = stats([
      msg('Ana', '2026-01-10 10:00'),
      msg('Bia', '2026-01-10 10:00'),
      msg('Caio', '2026-01-10 10:00'),
      msg('Ana', '2026-01-10 10:00'),
    ]);
    expect(s.longestSilence).toEqual({
      start: at('2026-01-10 10:00'),
      end: at('2026-01-10 10:00'),
      hours: 0,
    });
    expect(s.replyPairs).toEqual([
      { from: 'Ana', to: 'Caio', count: 1 },
      { from: 'Bia', to: 'Ana', count: 1 },
      { from: 'Caio', to: 'Bia', count: 1 },
    ]);
    expect(s.people.map((p) => [p.name, p.conversationStarts, p.medianReplyMinutes])).toEqual([
      ['Ana', 1, 0],
      ['Bia', 0, 0],
      ['Caio', 0, 0],
    ]);
  });

  it('pausa de exatamente 6 h é início; 5h59 é resposta', () => {
    const s = stats([
      msg('Ana', '2026-01-10 08:00'),
      msg('Bia', '2026-01-10 14:00'), // exatamente 6 h: início
      msg('Caio', '2026-01-10 19:59'), // 5h59: resposta
    ]);
    expect(person(s, 'Bia').conversationStarts).toBe(1);
    expect(person(s, 'Bia').medianReplyMinutes).toBeNull();
    expect(person(s, 'Caio').medianReplyMinutes).toBe(359);
    expect(s.replyPairs).toEqual([{ from: 'Caio', to: 'Bia', count: 1 }]);
  });

  it('ano bissexto: 28/02, 29/02 e 01/03 formam 3 dias seguidos', () => {
    const s = stats([
      msg('Ana', '2024-02-28 12:00'),
      msg('Bia', '2024-02-29 12:00'),
      msg('Caio', '2024-03-01 12:00'),
    ]);
    expect(s.range.days).toBe(3);
    expect(s.longestStreak).toEqual({ start: '2024-02-28', end: '2024-03-01', days: 3 });
    expect(s.byMonth).toEqual([
      { key: '2024-02', count: 2 },
      { key: '2024-03', count: 1 },
    ]);
    // 2024-02-28 = quarta (3), 29 = quinta (4), 01/03 = sexta (5)
    expect(s.byWeekday).toEqual(weekdays({ 3: 1, 4: 1, 5: 1 }));
  });

  it('meses sem mensagem no meio entram com 0; silêncio ≥ 24 h', () => {
    const s = stats([
      msg('Ana', '2026-01-15 10:00'),
      msg('Bia', '2026-01-15 10:05'),
      msg('Ana', '2026-04-02 09:00'),
    ]);
    expect(s.byMonth).toEqual([
      { key: '2026-01', count: 2 },
      { key: '2026-02', count: 0 },
      { key: '2026-03', count: 0 },
      { key: '2026-04', count: 1 },
    ]);
    expect(s.longestSilence.hours).toBeGreaterThanOrEqual(24);
    expect(s.range.days).toBe(78);
  });

  it('empates: dia mais cheio e maior sequência ficam com a data mais antiga', () => {
    const s = stats([
      msg('Ana', '2026-05-01 10:00'),
      msg('Bia', '2026-05-01 10:01'),
      msg('Ana', '2026-05-02 10:00'),
      msg('Bia', '2026-05-10 10:00'),
      msg('Ana', '2026-05-10 10:01'),
      msg('Bia', '2026-05-11 10:00'),
    ]);
    expect(s.busiestDay).toEqual({ date: '2026-05-01', count: 2 });
    expect(s.longestStreak).toEqual({ start: '2026-05-01', end: '2026-05-02', days: 2 });
  });

  it('empate em mensagens ordena por nome em pt-BR (acentos)', () => {
    const s = stats([
      msg('Íris', '2026-05-01 10:00'),
      msg('Hugo', '2026-05-01 10:01'),
      msg('Álvaro', '2026-05-01 10:02'),
      msg('Hugo', '2026-05-01 10:03'),
    ]);
    expect(s.people.map((p) => p.name)).toEqual(['Hugo', 'Álvaro', 'Íris']);
  });

  it('mídia de todos os tipos; edição em mídia não conta (só texto)', () => {
    const kinds: Exclude<MessageKind, 'text'>[] = [
      'image',
      'video',
      'audio',
      'sticker',
      'gif',
      'document',
      'contact',
      'location',
      'poll',
      'deleted',
      'view_once',
      'media_other',
    ];
    const messages = kinds.map((kind, i) => ({
      ...media('Ana', `2026-02-01 10:${String(i).padStart(2, '0')}`, kind),
      edited: true,
    }));
    const s = stats([...messages, msg('Bia', '2026-02-01 11:00', 'oi', { edited: true })]);
    expect(person(s, 'Ana')).toMatchObject({
      messages: 12,
      media: { image: 1, video: 1, audio: 1, sticker: 1, gif: 1, document: 1, other: 5 },
      deleted: 1,
      edited: 0,
      words: 0,
      chars: 0,
      avgWordsPerMessage: 0,
      longestMessageWords: 0,
      longestMonologue: 12,
    });
    expect(person(s, 'Bia').edited).toBe(1);
    expect(s.totals).toMatchObject({ media: 11, audios: 1, stickers: 1, deleted: 1, edited: 1 });
  });

  it('emojis compostos contam como 1 cada', () => {
    const family = '\u{1f468}\u{200d}\u{1f469}\u{200d}\u{1f467}';
    const s = stats([
      msg('Ana', '2026-02-01 10:00', `${family}${family} 👍🏽 🇧🇷 1\u{fe0f}\u{20e3}`),
      msg('Bia', '2026-02-01 10:01', '❤ ❤️'),
    ]);
    expect(person(s, 'Ana').emojis).toBe(5);
    expect(person(s, 'Ana').topEmojis[0]).toEqual({ key: family, count: 2 });
    expect(person(s, 'Ana').words).toBe(0);
    expect(person(s, 'Bia').topEmojis).toEqual([{ key: '❤️', count: 2 }]);
    expect(s.totals.emojis).toBe(7);
  });

  it('texto com URL: 1 palavra, fora do ranking, ? da URL não é pergunta', () => {
    const s = stats([
      msg('Ana', '2026-02-01 10:00', 'olha https://exemplo.com/busca?q=praia&p=2'),
      msg('Bia', '2026-02-01 10:01', 'boa'),
    ]);
    expect(person(s, 'Ana')).toMatchObject({ words: 2, questions: 0, topWords: [{ key: 'olha', count: 1 }] });
  });

  it('sem título: o campo fica ausente', () => {
    const s = stats([msg('Ana', '2026-02-01 10:00'), msg('Bia', '2026-02-01 10:01')]);
    expect('title' in s).toBe(false);
  });

  it('grupo com mais de 5 pessoas: replyPairs truncado em 20, ordenado', () => {
    const names = ['Ana', 'Bia', 'Caio', 'Davi', 'Edu', 'Fabi', 'Gil'];
    const messages: Message[] = [];
    let minute = 0;
    // Todas as 42 combinações (a → b), algumas repetidas para desempatar.
    for (const from of names) {
      for (const to of names) {
        if (from === to) continue;
        const repeat = from === 'Gil' && to === 'Ana' ? 3 : 1;
        for (let r = 0; r < repeat; r++) {
          messages.push({
            ts: at('2026-07-01 00:00') + minute++ * 60_000,
            author: to,
            kind: 'text',
            text: 'oi',
            edited: false,
          });
          messages.push({
            ts: at('2026-07-01 00:00') + minute++ * 60_000,
            author: from,
            kind: 'text',
            text: 'oi',
            edited: false,
          });
        }
      }
    }
    const s = stats(messages);
    // Referência ingênua: todas as respostas (mensagens a 1 min de distância), ordenadas pelo contrato.
    const naive = new Map<string, number>();
    messages.forEach((m, i) => {
      const prev = messages[i - 1];
      if (prev && prev.author !== m.author) {
        const key = `${m.author}>${prev.author}`;
        naive.set(key, (naive.get(key) ?? 0) + 1);
      }
    });
    const expected = [...naive]
      .map(([key, count]) => {
        const [from = '', to = ''] = key.split('>');
        return { from, to, count };
      })
      .sort(
        (a, b) =>
          b.count - a.count || a.from.localeCompare(b.from, 'pt-BR') || a.to.localeCompare(b.to, 'pt-BR'),
      );
    expect(expected.length).toBeGreaterThan(20);
    expect(s.replyPairs).toHaveLength(20);
    expect(s.replyPairs).toEqual(expected.slice(0, 20));
    expect(s.replyPairs[0]).toMatchObject({ from: 'Gil', to: 'Ana' });
  });

  it('mensagens fora de ordem são ordenadas por horário (empates mantêm a ordem do arquivo)', () => {
    const ordered = [
      msg('Ana', '2026-02-01 10:00', 'um'),
      msg('Bia', '2026-02-01 10:05', 'dois'),
      msg('Caio', '2026-02-01 10:05', 'três'),
      msg('Ana', '2026-02-01 10:09', 'quatro'),
    ];
    const shuffled = [ordered[3]!, ordered[1]!, ordered[0]!, ordered[2]!];
    const a = stats(ordered);
    const b = stats(shuffled);
    expect(b).toEqual(a);
  });

  it('não depende do fuso horário do processo', () => {
    const input = chat([
      msg('Ana', '2026-03-08 23:30'),
      msg('Bia', '2026-03-09 00:30'),
      msg('Ana', '2026-11-01 01:30'),
    ]);
    const probe = at('2026-03-08 23:30');
    try {
      vi.stubEnv('TZ', 'UTC');
      const utc = computeStats(input);
      vi.stubEnv('TZ', 'America/Sao_Paulo');
      const spHour = new Date(probe).getHours();
      const sp = computeStats(input);
      vi.stubEnv('TZ', 'Asia/Tokyo');
      const tokyoHour = new Date(probe).getHours();
      const tokyo = computeStats(input);
      expect(spHour).not.toBe(tokyoHour); // o fuso do processo mudou de verdade
      expect(sp).toEqual(utc);
      expect(tokyo).toEqual(utc);
      expect(utc.people[0]!.byHour[23]).toBe(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('é determinístico e não altera a entrada', () => {
    const input = chat([msg('Bia', '2026-02-01 10:05'), msg('Ana', '2026-02-01 10:00')]);
    const copy = structuredClone(input);
    expect(computeStats(input)).toEqual(computeStats(input));
    expect(input).toEqual(copy);
  });
});

describe('computeStats: erros (D2)', () => {
  it('menos de 2 pessoas: erro claro', () => {
    expect(() =>
      computeStats(chat([msg('Ana', '2026-02-01 10:00'), msg('Ana', '2026-02-01 10:01')])),
    ).toThrow('pelo menos 2 pessoas');
    expect(() => computeStats(chat([]))).toThrow('pelo menos 2 pessoas');
  });

  it('conversa a dois com 3 autores: erro', () => {
    const input = chat(
      [msg('Ana', '2026-02-01 10:00'), msg('Bia', '2026-02-01 10:01'), msg('Caio', '2026-02-01 10:02')],
      {
        isGroup: false,
      },
    );
    expect(() => computeStats(input)).toThrow('Conversa a dois com 3 pessoas');
  });

  it('timestamp inválido: erro', () => {
    const input = chat([
      msg('Ana', '2026-02-01 10:00'),
      { ...msg('Bia', '2026-02-01 10:01'), ts: Number.NaN },
    ]);
    expect(() => computeStats(input)).toThrow('horário inválido');
  });
});
