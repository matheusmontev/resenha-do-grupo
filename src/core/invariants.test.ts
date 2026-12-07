import { describe, expect, it, vi } from 'vitest';
import { reportDupla, reportGrupo } from '../mocks/index.ts';
import { checkChatStats, checkReport } from './invariants.ts';
import type { ChatStats, PersonStats, Report } from './types.ts';

/**
 * Testes dos invariantes (oráculo das Tarefas 3, 5 e 8).
 * Cada invariante é exercitado dos dois lados: dado válido passa; dado corrompido é rejeitado
 * com a mensagem esperada. Só dados sintéticos. Regras D1–D4: ver o topo de `types.ts`.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;
const clone = <T>(value: T): T => structuredClone(value);
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const joined = (errors: string[]) => errors.join('\n');

// ---------------------------------------------------------------------------
// Mini "motor" de referência para casos de borda: cada mensagem é texto de 1 palavra.
// Não é o motor real: só gera ChatStats coerentes a partir de poucas mensagens sintéticas.
// Segue D3: resposta = autor diferente do anterior E pausa < 6 h; pausa ≥ 6 h = início de conversa.
// ---------------------------------------------------------------------------

/** 'AAAA-MM-DD HH:MM' → horário de parede codificado como UTC. */
function at(text: string): number {
  const [date, time] = text.split(' ') as [string, string];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  return Date.UTC(y, m - 1, d, h, min);
}

const dayOf = (ts: number) => Math.floor(ts / DAY) * DAY;
const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);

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

function fromMessages(list: [author: string, when: string][], isGroup: boolean): ChatStats {
  const msgs = list.map(([author, when]) => ({ author, ts: at(when) })).sort((a, b) => a.ts - b.ts);
  const starts = new Map<string, number>();
  const gaps = new Map<string, number[]>();
  const monologue = new Map<string, number>();
  const pairs = new Map<string, number>();
  let run = 0;
  msgs.forEach((m, i) => {
    const prev = msgs[i - 1];
    if (!prev || m.ts - prev.ts >= 6 * HOUR) starts.set(m.author, (starts.get(m.author) ?? 0) + 1);
    if (prev && prev.author !== m.author && m.ts - prev.ts < 6 * HOUR) {
      gaps.set(m.author, [...(gaps.get(m.author) ?? []), (m.ts - prev.ts) / 60_000]);
      const key = `${m.author}\u0000${prev.author}`;
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
    run = prev && prev.author === m.author ? run + 1 : 1;
    monologue.set(m.author, Math.max(monologue.get(m.author) ?? 0, run));
  });

  const people: PersonStats[] = [...new Set(msgs.map((m) => m.author))]
    .map((name) => {
      const mine = msgs.filter((m) => m.author === name);
      const byHour = Array<number>(24).fill(0);
      const byWeekday = Array<number>(7).fill(0);
      for (const m of mine) {
        byHour[new Date(m.ts).getUTCHours()]! += 1;
        byWeekday[new Date(m.ts).getUTCDay()]! += 1;
      }
      const days = mine.map((m) => dayOf(m.ts));
      const n = mine.length;
      return {
        name,
        messages: n,
        words: n,
        chars: n * 3,
        avgWordsPerMessage: 1,
        media: { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 },
        deleted: 0,
        edited: 0,
        questions: 0,
        laughs: 0,
        laughRate: 0,
        emojis: 0,
        topEmojis: [],
        topWords: [{ key: 'oi', count: n }],
        conversationStarts: starts.get(name) ?? 0,
        medianReplyMinutes: median(gaps.get(name) ?? []),
        byHour,
        byWeekday,
        activeDays: new Set(days).size,
        firstMessageAt: mine[0]!.ts,
        lastMessageAt: mine.at(-1)!.ts,
        longestStreakDays: longestRun(days).days,
        longestMessageWords: 1,
        longestMonologue: monologue.get(name) ?? 0,
        nightMessages: sum(byHour.slice(0, 5)),
        earlyMessages: sum(byHour.slice(5, 9)),
      };
    })
    .sort((a, b) => b.messages - a.messages || a.name.localeCompare(b.name, 'pt-BR'));

  const heatmap = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const m of msgs) heatmap[new Date(m.ts).getUTCDay()]![new Date(m.ts).getUTCHours()]! += 1;

  const start = msgs[0]!.ts;
  const end = msgs.at(-1)!.ts;
  const byMonth: { key: string; count: number }[] = [];
  const first = new Date(start);
  for (let i = 0; ; i++) {
    const d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1));
    if (d.getTime() > end) break;
    const key = isoDay(d.getTime()).slice(0, 7);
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

  const total = (pick: (p: PersonStats) => number) => sum(people.map(pick));
  const stats: ChatStats = {
    schemaVersion: 1,
    isGroup,
    range: { start, end, days: (dayOf(end) - dayOf(start)) / DAY + 1 },
    totals: {
      messages: msgs.length,
      words: total((p) => p.words),
      media: 0,
      audios: 0,
      stickers: 0,
      deleted: 0,
      edited: 0,
      laughs: 0,
      emojis: 0,
      activeDays: perDay.size,
      participants: people.length,
    },
    people,
    byMonth,
    byWeekday: heatmap.map(sum),
    heatmap,
    topWords: [{ key: 'oi', count: msgs.length }],
    topEmojis: [],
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
          b.count - a.count || a.from.localeCompare(b.from, 'pt-BR') || a.to.localeCompare(b.to, 'pt-BR'),
      )
      .slice(0, 20),
    events: { joined: 0, left: 0, added: 0, removed: 0, renamed: 0 },
  };
  if (!isGroup) {
    const zero = people.map((p) => ({ key: p.name, count: 0 }));
    stats.pair = {
      starts: people.map((p) => ({ key: p.name, count: p.conversationStarts })),
      goodMorning: clone(zero),
      goodNight: clone(zero),
      loveWords: clone(zero),
      medianReplyMinutes: people
        .filter((p) => p.medianReplyMinutes !== null)
        .map((p) => ({ key: p.name, count: p.medianReplyMinutes! })),
      longestCallOrSilenceHours: silence.hours,
    };
  }
  return stats;
}

// ---------------------------------------------------------------------------
// Casos de borda válidos (devem passar)
// ---------------------------------------------------------------------------

describe('checkChatStats aceita casos de borda válidos', () => {
  it('conversa de 1 dia só (grupo de 3)', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Bia', '2026-03-10 09:02'],
        ['Caio', '2026-03-10 22:30'],
        ['Ana', '2026-03-10 23:59'],
      ],
      true,
    );
    expect(s.range.days).toBe(1);
    expect(s.byMonth).toEqual([{ key: '2026-03', count: 4 }]);
    expect(checkChatStats(s)).toEqual([]);
  });

  it('mensagens no mesmo minuto: silêncio de 0 h (D4)', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Bia', '2026-03-10 09:00'],
      ],
      false,
    );
    expect(s.longestSilence).toEqual({ start: s.range.start, end: s.range.start, hours: 0 });
    expect(s.people.find((p) => p.name === 'Bia')?.medianReplyMinutes).toBe(0);
    expect(checkChatStats(s)).toEqual([]);
  });

  it('pausa ≥ 6 h é início de conversa, não resposta (D3)', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Bia', '2026-03-10 15:00'], // 6 h depois: início, não resposta
        ['Ana', '2026-03-10 15:10'],
        ['Bia', '2026-03-10 15:11'],
      ],
      false,
    );
    expect(s.replyPairs).toEqual([
      { from: 'Ana', to: 'Bia', count: 1 },
      { from: 'Bia', to: 'Ana', count: 1 },
    ]);
    expect(s.people.map((p) => [p.name, p.conversationStarts, p.medianReplyMinutes])).toEqual([
      ['Ana', 1, 10],
      ['Bia', 1, 1],
    ]);
    expect(checkChatStats(s)).toEqual([]);
  });

  it('dupla em que uma pessoa nunca respondeu (medianReplyMinutes: null)', () => {
    const s = fromMessages(
      [
        ['Bia', '2026-05-01 10:00'],
        ['Ana', '2026-05-01 10:05'],
        ['Ana', '2026-05-01 10:06'],
      ],
      false,
    );
    expect(s.people.find((p) => p.name === 'Bia')?.medianReplyMinutes).toBeNull();
    expect(s.pair?.medianReplyMinutes).toEqual([{ key: 'Ana', count: 5 }]);
    expect(checkChatStats(s)).toEqual([]);
  });

  it('virada de ano: byMonth atravessa dez → jan e a sequência conta os 2 dias', () => {
    const s = fromMessages(
      [
        ['Ana', '2025-12-31 23:50'],
        ['Bia', '2026-01-01 00:10'],
      ],
      true,
    );
    expect(s.byMonth.map((m) => m.key)).toEqual(['2025-12', '2026-01']);
    expect(s.range.days).toBe(2);
    expect(checkChatStats(s)).toEqual([]);

    const semJaneiro = clone(s);
    semJaneiro.byMonth = [{ key: '2025-12', count: 2 }];
    expect(joined(checkChatStats(semJaneiro))).toMatch(/byMonth deve cobrir 2025-12\.\.2026-01/);
  });

  it('ano bissexto: 28/02 → 01/03 de 2028 tem 3 dias (2027 tem 2)', () => {
    const bissexto = fromMessages(
      [
        ['Ana', '2028-02-28 12:00'],
        ['Bia', '2028-02-29 12:00'],
        ['Ana', '2028-03-01 12:00'],
      ],
      true,
    );
    expect(bissexto.range.days).toBe(3);
    expect(bissexto.longestStreak).toEqual({ start: '2028-02-28', end: '2028-03-01', days: 3 });
    expect(checkChatStats(bissexto)).toEqual([]);

    const comum = fromMessages(
      [
        ['Ana', '2027-02-28 12:00'],
        ['Bia', '2027-03-01 12:00'],
      ],
      true,
    );
    expect(comum.range.days).toBe(2);
    expect(checkChatStats(comum)).toEqual([]);

    const errado = clone(bissexto);
    errado.range.days = 2;
    expect(checkChatStats(errado)).toContain('range.days = 2, esperado 3');

    const dataInexistente = clone(comum);
    dataInexistente.busiestDay.date = '2027-02-29';
    expect(checkChatStats(dataInexistente)).toContainEqual(
      expect.stringMatching(/^busiestDay.date fora do período/),
    );
  });

  it('empate em mensagens: ordem por nome (pt-BR) é aceita', () => {
    const s = fromMessages(
      [
        ['Bia', '2026-04-01 10:00'],
        ['Ana', '2026-04-01 10:01'],
      ],
      true,
    );
    expect(s.people.map((p) => p.name)).toEqual(['Ana', 'Bia']);
    expect(checkChatStats(s)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Cada invariante rejeita a corrupção correspondente (já funcionam)
// ---------------------------------------------------------------------------

type Mutation = [descricao: string, base: Report, mutate: (r: Report) => void, esperado: RegExp];

const P = (r: Report, i = 0) => r.stats.people[i]!;

const statsMutations: Mutation[] = [
  [
    'schemaVersion diferente de 1',
    reportGrupo,
    (r) => ((r.stats as { schemaVersion: number }).schemaVersion = 2),
    /schemaVersion inesperado: 2/,
  ],
  ['nome repetido em people', reportGrupo, (r) => (P(r, 1).name = P(r, 0).name), /nomes repetidos em people/],
  [
    'totals.participants errado',
    reportGrupo,
    (r) => (r.stats.totals.participants -= 1),
    /totals\.participants ≠ people\.length/,
  ],
  [
    'dupla com 3 pessoas',
    reportDupla,
    (r) => r.stats.people.push({ ...clone(P(r, 1)), name: 'Terceira' }),
    /exatamente 2 pessoas/,
  ],
  [
    'grupo com pair',
    reportGrupo,
    (r) => (r.stats.pair = clone(reportDupla.stats.pair)),
    /grupo não deve ter pair/,
  ],
  [
    'range.end < range.start',
    reportGrupo,
    (r) => (r.stats.range.end = r.stats.range.start - 1),
    /range\.end < range\.start/,
  ],
  ['range.days errado', reportGrupo, (r) => (r.stats.range.days += 1), /range\.days = 366, esperado 365/],
  [
    'range.start antes da 1ª mensagem',
    reportGrupo,
    (r) => (r.stats.range.start -= 60_000),
    /range\.start ≠ primeira mensagem/,
  ],
  [
    'range.end depois da última mensagem',
    reportGrupo,
    (r) => (r.stats.range.end += 60_000),
    /range\.end ≠ última mensagem/,
  ],
  [
    'totals.activeDays > range.days',
    reportGrupo,
    (r) => (r.stats.totals.activeDays = 400),
    /totals\.activeDays > range\.days/,
  ],
  ['people fora de ordem', reportGrupo, (r) => r.stats.people.reverse(), /people fora de ordem/],
  ...(['words', 'media', 'audios', 'stickers', 'deleted', 'edited', 'laughs', 'emojis'] as const).map(
    (key): Mutation => [
      `totals.${key} ≠ soma das pessoas`,
      reportGrupo,
      (r) => (r.stats.totals[key] += 1),
      new RegExp(`totals\\.${key} = `),
    ],
  ),
  ['byHour com 23 posições', reportGrupo, (r) => P(r).byHour.pop(), /byHour deve ter 24 posições/],
  [
    'byWeekday que não soma messages',
    reportGrupo,
    (r) => (P(r).byWeekday[0]! += 1),
    /soma de byWeekday ≠ messages/,
  ],
  [
    'nightMessages ≠ byHour[0..4]',
    reportGrupo,
    (r) => (P(r).nightMessages += 1),
    /nightMessages ≠ byHour\[0\.\.4\]/,
  ],
  [
    'earlyMessages ≠ byHour[5..8]',
    reportGrupo,
    (r) => (P(r).earlyMessages += 1),
    /earlyMessages ≠ byHour\[5\.\.8\]/,
  ],
  [
    'mídias + apagadas > messages',
    reportGrupo,
    (r) => (P(r).deleted = P(r).messages),
    /mídias \+ apagadas > messages/,
  ],
  [
    'risadas > mensagens de texto',
    reportGrupo,
    (r) => (P(r).laughs = P(r).messages),
    /laughs > mensagens de texto/,
  ],
  [
    'laughRate ≠ laughs/messages',
    reportGrupo,
    (r) => (P(r).laughRate += 0.01),
    /laughRate ≠ laughs\/messages/,
  ],
  [
    'avgWordsPerMessage incoerente',
    reportGrupo,
    (r) => (P(r).avgWordsPerMessage += 0.5),
    /avgWordsPerMessage incoerente/,
  ],
  [
    'top 5 pessoal com 6 itens',
    reportGrupo,
    (r) => P(r).topWords.push({ key: 'extra', count: 0 }),
    /top 5 com mais de 5 itens/,
  ],
  ['top pessoal fora de ordem', reportGrupo, (r) => P(r).topEmojis.reverse(), /tops fora de ordem/],
  [
    'topEmojis pessoal soma mais que emojis',
    reportGrupo,
    (r) => (P(r).emojis = 1),
    /topEmojis somam mais que emojis/,
  ],
  [
    'firstMessageAt > lastMessageAt',
    reportGrupo,
    (r) => (P(r, 11).firstMessageAt = P(r, 11).lastMessageAt + 1),
    /first\/lastMessageAt fora do período/,
  ],
  [
    'activeDays maior que o período da pessoa',
    reportGrupo,
    (r) => (P(r, 11).activeDays = 300),
    /activeDays impossível/,
  ],
  [
    'longestStreakDays > activeDays',
    reportGrupo,
    (r) => (P(r).longestStreakDays = P(r).activeDays + 1),
    /longestStreakDays > activeDays/,
  ],
  [
    'sequência pessoal > sequência da conversa',
    reportGrupo,
    (r) => (P(r).longestStreakDays = r.stats.longestStreak.days + 1),
    /sequência maior que a da conversa/,
  ],
  [
    'longestMonologue > messages',
    reportGrupo,
    (r) => (P(r, 11).longestMonologue = P(r, 11).messages + 1),
    /longestMonologue > messages/,
  ],
  [
    'medianReplyMinutes negativo',
    reportGrupo,
    (r) => (P(r).medianReplyMinutes = -1),
    /medianReplyMinutes < 0/,
  ],
  [
    'byWeekday da conversa ≠ soma das pessoas',
    reportGrupo,
    (r) => {
      r.stats.byWeekday[0]! += 1;
      r.stats.byWeekday[1]! -= 1;
    },
    /byWeekday\[0\] ≠ soma das pessoas/,
  ],
  [
    'heatmap com célula trocada de hora (linha fecha, coluna não)',
    reportGrupo,
    (r) => {
      r.stats.heatmap[2]![10]! += 1;
      r.stats.heatmap[2]![11]! -= 1;
    },
    /coluna 10h do heatmap ≠ soma de byHour/,
  ],
  [
    'heatmap com célula trocada de dia (coluna fecha, linha não)',
    reportGrupo,
    (r) => {
      r.stats.heatmap[2]![10]! += 1;
      r.stats.heatmap[3]![10]! -= 1;
    },
    /linha 2 do heatmap ≠ byWeekday\[2\]/,
  ],
  [
    'byMonth que não soma totals.messages',
    reportGrupo,
    (r) => (r.stats.byMonth[0]!.count += 1),
    /soma de byMonth ≠ totals\.messages/,
  ],
  [
    'byMonth fora de ordem cronológica',
    reportGrupo,
    (r) => r.stats.byMonth.reverse(),
    /byMonth deve cobrir 2025-12\.\.2026-11 sem buracos/,
  ],
  [
    'byMonth com mês a mais no fim',
    reportGrupo,
    (r) => r.stats.byMonth.push({ key: '2026-12', count: 0 }),
    /byMonth deve cobrir/,
  ],
  [
    'topWords da conversa com 31 itens',
    reportGrupo,
    (r) => r.stats.topWords.push({ key: 'extra', count: 0 }),
    /topWords com mais de 30 itens/,
  ],
  [
    'topEmojis da conversa com 21 itens',
    reportGrupo,
    (r) => r.stats.topEmojis.push({ key: '🫠', count: 0 }),
    /topEmojis com mais de 20 itens/,
  ],
  [
    'tops da conversa fora de ordem',
    reportGrupo,
    (r) => r.stats.topWords.reverse(),
    /tops da conversa fora de ordem/,
  ],
  [
    'topEmojis da conversa somam mais que o total',
    reportGrupo,
    (r) => (r.stats.totals.emojis = 1),
    /topEmojis somam mais que totals\.emojis/,
  ],
  [
    'item do top da conversa menor que a soma das pessoas',
    reportGrupo,
    (r) => {
      const last = r.stats.topWords.at(-1)!;
      last.count = 0;
    },
    /pessoas somam mais que o total da conversa/,
  ],
  [
    'busiestDay antes do início',
    reportGrupo,
    (r) => (r.stats.busiestDay.date = '2025-11-30'),
    /busiestDay.date fora do período/,
  ],
  [
    'busiestDay com data impossível',
    reportGrupo,
    (r) => (r.stats.busiestDay.date = '2026-02-30'),
    /busiestDay.date fora do período/,
  ],
  [
    'busiestDay.count > mensagens do mês',
    reportGrupo,
    (r) => (r.stats.busiestDay.count = 1_000_000),
    /busiestDay\.count > mensagens do mês/,
  ],
  [
    'longestStreak.end inválido',
    reportGrupo,
    (r) => (r.stats.longestStreak.end = '2026-13-01'),
    /longestStreak com data inválida/,
  ],
  [
    'longestStreak.days não bate com start/end',
    reportGrupo,
    (r) => (r.stats.longestStreak.days -= 1),
    /longestStreak\.days não bate com start\/end/,
  ],
  [
    'longestStreak fora do período',
    reportGrupo,
    (r) => {
      r.stats.longestStreak = { start: '2025-11-01', end: '2025-11-30', days: 30 };
    },
    /longestStreak fora do período/,
  ],
  [
    'longestSilence.hours ≠ end - start',
    reportGrupo,
    (r) => (r.stats.longestSilence.hours += 1),
    /longestSilence\.hours ≠ end - start/,
  ],
  [
    'longestSilence fora do período',
    reportGrupo,
    (r) => (r.stats.longestSilence.end = r.stats.range.end + HOUR),
    /longestSilence fora do período/,
  ],
  [
    'replyPairs com pessoa inexistente',
    reportGrupo,
    (r) => (r.stats.replyPairs[0]!.to = 'Fulano'),
    /replyPairs\[0\] com nomes inválidos/,
  ],
  [
    'replyPairs de alguém para si mesmo',
    reportGrupo,
    (r) => (r.stats.replyPairs[0]!.to = r.stats.replyPairs[0]!.from),
    /replyPairs\[0\] com nomes inválidos/,
  ],
  ['replyPairs fora de ordem', reportGrupo, (r) => r.stats.replyPairs.reverse(), /replyPairs fora de ordem/],
  [
    'replyPairs com 21 pares',
    reportGrupo,
    (r) => r.stats.replyPairs.push({ ...r.stats.replyPairs.at(-1)!, count: 0 }),
    /replyPairs com mais de 20 pares/,
  ],
  [
    'pessoa responde mais do que mandou',
    reportGrupo,
    (r) => (r.stats.replyPairs[0]!.count = 1_000_000),
    /responde mais vezes do que mandou/,
  ],
  [
    'pair.starts ≠ conversationStarts',
    reportDupla,
    (r) => (r.stats.pair!.starts[0]!.count += 1),
    /pair\.starts ≠ conversationStarts/,
  ],
  [
    'pair.medianReplyMinutes incoerente',
    reportDupla,
    (r) => (r.stats.pair!.medianReplyMinutes[0]!.count += 1),
    /pair\.medianReplyMinutes incoerente/,
  ],
  [
    'pair.medianReplyMinutes para quem tem null',
    reportDupla,
    (r) => (P(r, 1).medianReplyMinutes = null),
    /pair\.medianReplyMinutes incoerente/,
  ],
  [
    'pair.goodNight com nome desconhecido',
    reportDupla,
    (r) => (r.stats.pair!.goodNight[0]!.key = 'Fulano'),
    /pair\.goodNight com nome desconhecido/,
  ],
  [
    'pair.longestCallOrSilenceHours ≠ silêncio',
    reportDupla,
    (r) => (r.stats.pair!.longestCallOrSilenceHours += 1),
    /pair\.longestCallOrSilenceHours ≠ silêncio/,
  ],
];

const reportMutations: Mutation[] = [
  ['troféu repetido', reportGrupo, (r) => r.trophies.push(clone(r.trophies[0]!)), /troféu repetido: /],
  [
    'coWinner que não existe',
    reportGrupo,
    (r) => r.trophies[0]!.coWinners.push('Fulano'),
    /coWinners inválidos/,
  ],
  [
    'coWinner igual ao vencedor',
    reportGrupo,
    (r) => r.trophies[0]!.coWinners.push(r.trophies[0]!.winner),
    /coWinners inválidos/,
  ],
  ['troféu sem título', reportGrupo, (r) => (r.trophies[0]!.title = '  '), /texto vazio/],
  ['perfil faltando', reportGrupo, (r) => r.profiles.pop(), /um perfil por pessoa/],
  [
    'perfis fora da ordem de people',
    reportGrupo,
    (r) => r.profiles.reverse(),
    /um perfil por pessoa, na ordem/,
  ],
  [
    'perfil com trophyId desconhecido',
    reportGrupo,
    (r) => r.profiles[0]!.trophyIds.push('nao-existe'),
    /trophyId desconhecido: nao-existe/,
  ],
  [
    'perfil listando troféu que não ganhou',
    reportGrupo,
    (r) => {
      const alheio = r.trophies.find(
        (t) => t.winner !== r.profiles[0]!.name && !t.coWinners.includes(r.profiles[0]!.name),
      )!;
      r.profiles[0]!.trophyIds.push(alheio.id);
    },
    /listado em .* sem ter ganhado/,
  ],
  [
    'coWinner cujo perfil não tem o troféu',
    reportGrupo,
    (r) => {
      const editor = r.trophies.find((t) => t.id === 'editor')!;
      const co = r.profiles.find((p) => p.name === editor.coWinners[0])!;
      co.trophyIds = co.trophyIds.filter((id) => id !== 'editor');
    },
    /perfil sem o troféu editor/,
  ],
];

describe('checkChatStats rejeita cada corrupção', () => {
  it.each(statsMutations)('%s', (_, base, mutate, esperado) => {
    const r = clone(base);
    mutate(r);
    expect(joined(checkChatStats(r.stats))).toMatch(esperado);
  });
});

describe('checkReport rejeita cada corrupção', () => {
  it.each(reportMutations)('%s', (_, base, mutate, esperado) => {
    const r = clone(base);
    mutate(r);
    expect(joined(checkReport(r))).toMatch(esperado);
  });
});

// ---------------------------------------------------------------------------
// Lacunas apontadas no ciclo 1 (todas detectadas a partir do ciclo 2)
// ---------------------------------------------------------------------------

describe('lacunas do ciclo 1', () => {
  it('range com NaN/Infinity devolve erro em vez de travar (loop infinito em byMonth)', () => {
    // Um loop síncrono infinito não é interrompido pelo timeout do Vitest: limita as chamadas a Date.UTC.
    const realUTC = Date.UTC;
    let calls = 0;
    const spy = vi.spyOn(Date, 'UTC').mockImplementation((...args) => {
      if (++calls > 10_000) throw new Error('loop infinito em checkChatStats');
      return Reflect.apply(realUTC, Date, args) as number;
    });
    try {
      const base = reportGrupo.stats;
      for (const [start, end] of [
        [Number.NaN, base.range.end],
        [base.range.start, Number.NaN],
        [Infinity, -Infinity], // o que Math.min/Math.max devolvem para uma conversa vazia
      ] as const) {
        calls = 0;
        const errors = checkChatStats({ ...clone(base), range: { ...base.range, start, end } });
        expect(errors).not.toEqual([]);
      }
    } finally {
      spy.mockRestore();
    }
  });

  it('soma do topWords da conversa maior que totals.words', () => {
    const r = clone(reportGrupo);
    r.stats.topWords[0]!.count = r.stats.totals.words + 1;
    expect(joined(checkChatStats(r.stats))).toMatch(/topWords somam mais que totals\.words/);
  });

  it('contagem negativa compensada (byMonth)', () => {
    const r = clone(reportGrupo);
    const delta = r.stats.byMonth[0]!.count + 1;
    r.stats.byMonth[0]!.count -= delta;
    r.stats.byMonth[1]!.count += delta;
    expect(checkChatStats(r.stats)).not.toEqual([]);
  });

  it('contagem negativa em events', () => {
    const r = clone(reportGrupo);
    r.stats.events.left = -3;
    expect(checkChatStats(r.stats)).not.toEqual([]);
  });

  it('pessoa com 0 mensagens em people (contrato: só autores com ≥ 1 mensagem)', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Bia', '2026-03-10 09:05'],
      ],
      true,
    );
    const fantasma = { ...clone(s.people[1]!), name: 'Zé', messages: 0, words: 0, chars: 0, topWords: [] };
    fantasma.byHour = Array<number>(24).fill(0);
    fantasma.byWeekday = Array<number>(7).fill(0);
    Object.assign(fantasma, {
      activeDays: 0,
      longestStreakDays: 0,
      longestMonologue: 0,
      nightMessages: 0,
      earlyMessages: 0,
      conversationStarts: 0,
      avgWordsPerMessage: 0,
    });
    s.people.push(fantasma);
    s.totals.participants = 3;
    expect(checkChatStats(s)).not.toEqual([]);
  });

  it('empate em mensagens com ordem por nome invertida', () => {
    const s = fromMessages(
      [
        ['Bia', '2026-04-01 10:00'],
        ['Ana', '2026-04-01 10:01'],
      ],
      true,
    );
    s.people.reverse(); // Bia antes de Ana com o mesmo número de mensagens
    expect(joined(checkChatStats(s))).toMatch(/people fora de ordem/);
  });

  it('pair.starts / pair.medianReplyMinutes sem uma das pessoas', () => {
    const semStarts = clone(reportDupla);
    semStarts.stats.pair!.starts = [];
    expect(checkChatStats(semStarts.stats)).not.toEqual([]);

    const semReply = clone(reportDupla);
    semReply.stats.pair!.medianReplyMinutes = [];
    expect(checkChatStats(semReply.stats)).not.toEqual([]);
  });

  it('silêncio < 24 h, mas há dias sem mensagem no período (o próprio mock da dupla viola)', () => {
    for (const { stats } of [reportGrupo, reportDupla]) {
      if (stats.totals.activeDays < stats.range.days) {
        // Um dia de calendário inteiro sem mensagens ⇒ intervalo ≥ 24 h entre duas mensagens seguidas.
        expect(stats.longestSilence.hours, stats.title).toBeGreaterThanOrEqual(24);
      }
    }
  });

  it('busiestDay.count menor que a média por dia ativo (pigeonhole)', () => {
    const r = clone(reportGrupo);
    r.stats.busiestDay.count = 1;
    expect(checkChatStats(r.stats)).not.toEqual([]);
  });

  it('chave repetida no top da conversa e troféu repetido no perfil', () => {
    const r = clone(reportGrupo);
    r.stats.topWords[1] = { ...r.stats.topWords[0]! };
    expect(checkChatStats(r.stats)).not.toEqual([]);

    const r2 = clone(reportGrupo);
    r2.profiles[0]!.trophyIds.push(r2.profiles[0]!.trophyIds[0]!);
    expect(checkReport(r2)).not.toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Decisões de contrato do ciclo 1 (D2 e D4)
// ---------------------------------------------------------------------------

describe('D2: menos de 2 pessoas com mensagem é rejeitado', () => {
  it('conversa a dois em que só uma pessoa escreveu', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Ana', '2026-03-11 09:00'],
      ],
      false,
    );
    expect(joined(checkChatStats(s))).toMatch(/people: esperado ≥ 2 pessoas com mensagem \(D2\), obtido 1/);
  });

  it('grupo em que só 1 pessoa escreveu', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Ana', '2026-03-11 09:00'],
      ],
      true,
    );
    expect(joined(checkChatStats(s))).toMatch(/esperado ≥ 2 pessoas/);
  });

  it('conversa com uma mensagem só (D2), com o silêncio no formato de D4', () => {
    const s = fromMessages([['Ana', '2026-03-10 09:00']], true);
    expect(s.longestSilence).toEqual({ start: s.range.start, end: s.range.start, hours: 0 });
    expect(checkChatStats(s)).toEqual(['people: esperado ≥ 2 pessoas com mensagem (D2), obtido 1']);

    const silencioErrado = clone(s);
    silencioErrado.longestSilence = { start: s.range.start, end: s.range.start + HOUR, hours: 1 };
    expect(joined(checkChatStats(silencioErrado))).toMatch(/longestSilence/);
  });

  it('people vazio', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Bia', '2026-03-10 09:05'],
      ],
      true,
    );
    s.people = [];
    s.totals.participants = 0;
    expect(joined(checkChatStats(s))).toMatch(/obtido 0/);
  });

  it('mais de 2 pessoas com isGroup = false', () => {
    const r = clone(reportDupla);
    r.stats.people.push({ ...clone(P(r, 1)), name: 'Terceira' });
    expect(joined(checkChatStats(r.stats))).toMatch(/conversa com 3 pessoas deve ter isGroup = true/);
  });

  it('evento típico de grupo com isGroup = false', () => {
    const r = clone(reportDupla);
    r.stats.events.added = 1;
    expect(joined(checkChatStats(r.stats))).toMatch(/events\.added = 1 indica grupo, mas isGroup = false/);
  });
});

// ---------------------------------------------------------------------------
// Ciclo 2: D3 (respostas), não finitos, duplicatas, mensagens de erro
// ---------------------------------------------------------------------------

describe('D3: respostas', () => {
  const dupla = () =>
    fromMessages(
      [
        ['Ana', '2026-05-01 10:00'],
        ['Bia', '2026-05-01 10:03'],
        ['Ana', '2026-05-01 10:04'],
        ['Bia', '2026-05-01 10:10'],
      ],
      false,
    );

  it('o mini-motor gera uma dupla coerente', () => {
    expect(checkChatStats(dupla())).toEqual([]);
  });

  it('mediana ≥ 360 min é impossível (resposta tem pausa < 6 h)', () => {
    const s = dupla();
    s.people[0]!.medianReplyMinutes = 360;
    s.pair!.medianReplyMinutes = s.pair!.medianReplyMinutes.map((c) =>
      c.key === s.people[0]!.name ? { ...c, count: 360 } : c,
    );
    expect(joined(checkChatStats(s))).toMatch(/medianReplyMinutes ≥ 360/);
  });

  it('mediana null com respostas em replyPairs', () => {
    const s = dupla();
    const ana = s.people.find((p) => p.name === 'Ana')!;
    ana.medianReplyMinutes = null;
    s.pair!.medianReplyMinutes = s.pair!.medianReplyMinutes.filter((c) => c.key !== 'Ana');
    expect(joined(checkChatStats(s))).toMatch(/\[Ana\] medianReplyMinutes = null, mas tem 1 respostas/);
  });

  it('mediana sem nenhuma resposta quando replyPairs está completa (≤ 5 pessoas)', () => {
    const s = dupla();
    s.replyPairs = s.replyPairs.filter((r) => r.from !== 'Bia');
    expect(joined(checkChatStats(s))).toMatch(
      /\[Bia\] medianReplyMinutes = 4\.5, mas não tem nenhuma resposta/,
    );
  });

  it('respostas + inícios não podem passar das mensagens', () => {
    const s = dupla();
    s.people.find((p) => p.name === 'Bia')!.conversationStarts = 1;
    s.pair!.starts = s.pair!.starts.map((c) => (c.key === 'Bia' ? { ...c, count: 1 } : c));
    expect(joined(checkChatStats(s))).toMatch(
      /\[Bia\] responde mais vezes do que mandou: .*\(2\) \+ .*\(1\) > messages \(2\)/,
    );
  });

  it('pessoa não recebe mais respostas do que mandou mensagens', () => {
    const r = clone(reportGrupo);
    const alvo = P(r, 11);
    r.stats.replyPairs[19] = { from: P(r, 0).name, to: alvo.name, count: alvo.messages + 1 };
    r.stats.replyPairs.sort((a, b) => b.count - a.count);
    expect(joined(checkChatStats(r.stats))).toMatch(/recebe mais respostas do que mandou mensagens/);
  });

  it('dupla: |resp(A→B) − resp(B→A)| ≤ 1 + soma dos inícios', () => {
    const r = clone(reportDupla);
    const [a, b] = r.stats.people as [PersonStats, PersonStats];
    const limit = 1 + a.conversationStarts + b.conversationStarts;
    r.stats.replyPairs = [
      { from: a.name, to: b.name, count: 4000 + limit + 1 },
      { from: b.name, to: a.name, count: 4000 },
    ];
    expect(joined(checkChatStats(r.stats))).toMatch(
      new RegExp(`esperado ≤ 1 \\+ soma dos conversationStarts = ${limit}`),
    );

    const noLimite = clone(reportDupla);
    noLimite.stats.replyPairs = [
      { from: a.name, to: b.name, count: 4000 + limit },
      { from: b.name, to: a.name, count: 4000 },
    ];
    expect(checkChatStats(noLimite.stats)).toEqual([]);
  });

  it('replyPairs: count ≥ 1, par repetido e desempate por from/to', () => {
    const zero = clone(reportGrupo);
    zero.stats.replyPairs.at(-1)!.count = 0;
    expect(joined(checkChatStats(zero.stats))).toMatch(
      /replyPairs\[19\]\.count: esperado inteiro ≥ 1, obtido 0/,
    );

    const repetido = clone(reportGrupo);
    repetido.stats.replyPairs[1] = { ...repetido.stats.replyPairs[0]! };
    expect(joined(checkChatStats(repetido.stats))).toMatch(/replyPairs com par repetido/);

    const s = fromMessages(
      [
        ['Ana', '2026-05-01 10:00'],
        ['Bia', '2026-05-01 10:01'],
        ['Caio', '2026-05-01 10:02'],
      ],
      true,
    );
    expect(s.replyPairs.map((r) => r.from)).toEqual(['Bia', 'Caio']);
    expect(checkChatStats(s)).toEqual([]);
    s.replyPairs.reverse();
    expect(joined(checkChatStats(s))).toMatch(/replyPairs fora de ordem em replyPairs\[1\]/);
  });
});

type Corruption = [descricao: string, mutate: (r: Report) => void, esperado: RegExp];

describe('valores não finitos e negativos', () => {
  it.each<Corruption>([
    [
      'laughRate',
      (r: Report) => (P(r).laughRate = Number.NaN),
      /\[Ana Clara Ribeiro\] laughRate: esperado número finito, obtido NaN/,
    ],
    [
      'avgWordsPerMessage',
      (r: Report) => (P(r).avgWordsPerMessage = Infinity),
      /avgWordsPerMessage: esperado número finito, obtido Infinity/,
    ],
    [
      'medianReplyMinutes',
      (r: Report) => (P(r).medianReplyMinutes = Number.NaN),
      /medianReplyMinutes: esperado número finito, obtido NaN/,
    ],
    [
      'questions',
      (r: Report) => (P(r).questions = Number.NaN),
      /questions: esperado inteiro ≥ 0, obtido NaN/,
    ],
    [
      'media.audio fracionário',
      (r: Report) => (P(r).media.audio += 0.5),
      /media\.audio: esperado inteiro ≥ 0, obtido 220\.5/,
    ],
    [
      'byHour negativo compensado',
      (r: Report) => {
        P(r).byHour[0]! -= 1000;
        P(r).byHour[1]! += 1000;
      },
      /byHour\[0\]: esperado inteiro ≥ 0/,
    ],
    [
      'heatmap negativo compensado',
      (r: Report) => {
        r.stats.heatmap[0]![0]! -= 1000;
        r.stats.heatmap[0]![1]! += 1000;
      },
      /heatmap\[0\]\[0\]: esperado inteiro ≥ 0/,
    ],
    [
      'busiestDay.count NaN',
      (r: Report) => (r.stats.busiestDay.count = Number.NaN),
      /busiestDay\.count: esperado inteiro ≥ 1, obtido NaN/,
    ],
    [
      'busiestDay.count > totals.messages',
      (r: Report) => (r.stats.busiestDay.count = r.stats.totals.messages + 1),
      /busiestDay\.count > totals\.messages/,
    ],
    [
      'longestStreak.days NaN',
      (r: Report) => (r.stats.longestStreak.days = Number.NaN),
      /longestStreak\.days: esperado inteiro ≥ 1, obtido NaN/,
    ],
    [
      'longestSilence NaN',
      (r: Report) => (r.stats.longestSilence = { start: Number.NaN, end: Number.NaN, hours: Number.NaN }),
      /longestSilence\.start: esperado número finito, obtido NaN/,
    ],
    [
      'totals.activeDays 0',
      (r: Report) => (r.stats.totals.activeDays = 0),
      /totals\.activeDays: esperado inteiro ≥ 1, obtido 0/,
    ],
    [
      'topWords da conversa com count 0',
      (r: Report) => (r.stats.topWords.at(-1)!.count = 0),
      /topWords\[29\]\.count: esperado inteiro ≥ 1, obtido 0/,
    ],
    [
      'pair.loveWords negativo',
      (r: Report) => (r.stats.pair!.loveWords[0]!.count = -1),
      /pair\.loveWords\[0\] \(.*\)\.count: esperado inteiro ≥ 0, obtido -1/,
    ],
  ])('%s', (_, mutate, esperado) => {
    const base = String(esperado).includes('pair') ? reportDupla : reportGrupo;
    const r = clone(base);
    mutate(r);
    expect(joined(checkChatStats(r.stats))).toMatch(esperado);
  });

  it('range que cobre mais de 100 anos é rejeitado sem laço gigante', () => {
    const r = clone(reportGrupo);
    r.stats.range.start = Date.UTC(1800, 0, 1);
    const errors = checkChatStats(r.stats);
    expect(joined(errors)).toMatch(/range cobre \d+ meses: esperado no máximo 1200/);
  });

  it('range fora do intervalo de Date', () => {
    const r = clone(reportGrupo);
    r.stats.range.end = 9e15;
    expect(checkChatStats(r.stats)).toEqual([
      `range.start/range.end: esperado timestamp finito, obtido start=${r.stats.range.start}, end=9000000000000000`,
    ]);
  });
});

describe('sequência, silêncio e dia mais cheio', () => {
  it('longestStreak invertido', () => {
    const r = clone(reportGrupo);
    r.stats.longestStreak = { start: '2026-01-06', end: '2026-01-05', days: 0 };
    const errors = joined(checkChatStats(r.stats));
    expect(errors).toMatch(/longestStreak\.end < longestStreak\.start/);
    expect(errors).toMatch(/longestStreak\.days: esperado inteiro ≥ 1, obtido 0/);
  });

  it('todos os dias com mensagem ⇒ sequência = período', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Bia', '2026-03-11 09:00'],
        ['Ana', '2026-03-12 09:00'],
      ],
      true,
    );
    expect(checkChatStats(s)).toEqual([]);
    s.longestStreak = { start: '2026-03-10', end: '2026-03-11', days: 2 };
    s.people.forEach((p) => (p.longestStreakDays = Math.min(p.longestStreakDays, 2)));
    expect(joined(checkChatStats(s))).toMatch(/longestStreak\.days: todos os 3 dias têm mensagem, obtido 2/);
  });

  it('dia sem mensagem com silêncio < 24 h', () => {
    const r = clone(reportDupla);
    r.stats.longestSilence = {
      ...r.stats.longestSilence,
      end: r.stats.longestSilence.start + 19.25 * HOUR,
      hours: 19.25,
    };
    r.stats.pair!.longestCallOrSilenceHours = 19.25;
    expect(joined(checkChatStats(r.stats))).toMatch(
      /há 2 dia\(s\) sem mensagem no período, esperado ≥ 24, obtido 19\.25/,
    );
  });

  it('busiestDay.count abaixo da média por dia ativo', () => {
    const r = clone(reportGrupo);
    r.stats.busiestDay.count = 1;
    const min = Math.ceil(r.stats.totals.messages / r.stats.totals.activeDays);
    expect(joined(checkChatStats(r.stats))).toMatch(new RegExp(`esperado ≥ ${min}, obtido 1`));
  });
});

describe('chaves repetidas e pair incompleto', () => {
  it.each<Corruption>([
    [
      'topEmojis da conversa',
      (r: Report) => (r.stats.topEmojis[1] = { ...r.stats.topEmojis[0]! }),
      /topEmojis com chave repetida/,
    ],
    [
      'topWords da pessoa',
      (r: Report) => (P(r).topWords[1] = { ...P(r).topWords[0]! }),
      /\[Ana Clara Ribeiro\] topWords com chave repetida/,
    ],
    [
      'topEmojis da pessoa',
      (r: Report) => (P(r).topEmojis[1] = { ...P(r).topEmojis[0]! }),
      /\[Ana Clara Ribeiro\] topEmojis com chave repetida/,
    ],
  ])('%s', (_, mutate, esperado) => {
    const r = clone(reportGrupo);
    mutate(r);
    expect(joined(checkChatStats(r.stats))).toMatch(esperado);
  });

  it.each(['starts', 'goodMorning', 'goodNight', 'loveWords'] as const)(
    'pair.%s precisa de exatamente 1 entrada por pessoa',
    (field) => {
      const vazio = clone(reportDupla);
      vazio.stats.pair![field] = [];
      expect(joined(checkChatStats(vazio.stats))).toMatch(
        new RegExp(`pair\\.${field} \\[Larissa Prado\\]: esperado exatamente 1 entrada, obtido 0`),
      );

      const duplicado = clone(reportDupla);
      duplicado.stats.pair![field].push({ ...duplicado.stats.pair![field][0]! });
      expect(joined(checkChatStats(duplicado.stats))).toMatch(
        new RegExp(`pair\\.${field} com nome repetido`),
      );
    },
  );

  it('pair.medianReplyMinutes repetido ou faltando', () => {
    const repetido = clone(reportDupla);
    repetido.stats.pair!.medianReplyMinutes.push({ ...repetido.stats.pair!.medianReplyMinutes[0]! });
    expect(joined(checkChatStats(repetido.stats))).toMatch(/pair\.medianReplyMinutes com nome repetido/);

    const faltando = clone(reportDupla);
    faltando.stats.pair!.medianReplyMinutes.pop();
    expect(joined(checkChatStats(faltando.stats))).toMatch(
      /pair\.medianReplyMinutes incoerente \[Gustavo Nery\]: esperado 3\.4, obtido sem entrada/,
    );
  });
});

describe('checkReport: troféus e perfis', () => {
  it.each([Number.NaN, Infinity, -Infinity])('Trophy.value = %s', (value) => {
    const r = clone(reportGrupo);
    r.trophies[0]!.value = value;
    expect(joined(checkReport(r))).toMatch(new RegExp(`value: esperado número finito, obtido ${value}`));
  });

  it('coWinners repetidos', () => {
    const r = clone(reportGrupo);
    const editor = r.trophies.find((t) => t.id === 'editor')!;
    editor.coWinners.push(editor.coWinners[0]!);
    expect(joined(checkReport(r))).toMatch(
      /troféu "editor" \(trophies\[\d+\]\): coWinners inválidos \(repetidos\)/,
    );
  });

  it('trophyIds repetidos no perfil', () => {
    const r = clone(reportGrupo);
    r.profiles[0]!.trophyIds.push(r.profiles[0]!.trophyIds[0]!);
    expect(joined(checkReport(r))).toMatch(/\[Ana Clara Ribeiro\] trophyIds repetidos/);
  });

  it('id de troféu vazio', () => {
    const r = clone(reportGrupo);
    r.trophies[0]!.id = ' ';
    expect(joined(checkReport(r))).toMatch(/trophies\[0\]\.id vazio/);
  });
});

describe('mensagens de erro dizem campo, pessoa e valores', () => {
  it('pessoa, campo, esperado e obtido', () => {
    const r = clone(reportGrupo);
    P(r).nightMessages += 1;
    const esperado = P(r).nightMessages - 1;
    expect(checkChatStats(r.stats)).toContain(
      `[Ana Clara Ribeiro] nightMessages ≠ byHour[0..4]: esperado ${esperado}, obtido ${esperado + 1}`,
    );
  });

  it('índice, esperado e obtido', () => {
    const r = clone(reportGrupo);
    r.stats.byWeekday[0]! += 1;
    r.stats.byWeekday[1]! -= 1;
    const got = r.stats.byWeekday[0]!;
    expect(checkChatStats(r.stats)).toContain(
      `byWeekday[0] ≠ soma das pessoas: esperado ${got - 1}, obtido ${got}`,
    );
  });
});

describe('ciclo 3: re-checagem', () => {
  const sameTs = () =>
    fromMessages(
      [
        ['Ana', '2026-05-01 10:00'],
        ['Bia', '2026-05-01 10:00'],
      ],
      false,
    );
  const setMedian = (s: ChatStats, name: string, value: number | null) => {
    s.people.find((p) => p.name === name)!.medianReplyMinutes = value;
    const others = s.pair!.medianReplyMinutes.filter((c) => c.key !== name);
    s.pair!.medianReplyMinutes = value === null ? others : [...others, { key: name, count: value }];
  };

  it('dupla com 2 mensagens no mesmo timestamp é válida', () => {
    expect(checkChatStats(sameTs())).toEqual([]);
  });

  it('zerar todos os inícios é rejeitado: a 1ª mensagem da conversa sempre é início (D3)', () => {
    const s = sameTs();
    for (const p of s.people) p.conversationStarts = 0;
    s.pair!.starts = s.pair!.starts.map((c) => ({ ...c, count: 0 }));
    expect(joined(checkChatStats(s))).toMatch(/soma de conversationStarts = 0/);
  });

  it('remover a única resposta é rejeitado: a 1ª mensagem da pessoa é início ou resposta (D3)', () => {
    const s = sameTs();
    s.replyPairs = [];
    setMedian(s, 'Bia', null);
    expect(joined(checkChatStats(s))).toMatch(/\[Bia\] sem início de conversa nem resposta/);
  });

  it('mediana maior que o maior silêncio é rejeitada', () => {
    const s = sameTs();
    setMedian(s, 'Bia', 1);
    expect(joined(checkChatStats(s))).toMatch(/\[Bia\] medianReplyMinutes maior que o maior silêncio/);
  });

  it('pares com "→" no nome não são confundidos com pares repetidos', () => {
    const s = fromMessages(
      [
        ['Nando', '2026-05-01 10:00'],
        ['Ana → Bia', '2026-05-01 10:01'],
        ['Bia → Nando', '2026-05-01 10:02'],
        ['Ana', '2026-05-01 10:03'],
      ],
      true,
    );
    expect(s.replyPairs).toContainEqual({ from: 'Ana → Bia', to: 'Nando', count: 1 });
    expect(s.replyPairs).toContainEqual({ from: 'Ana', to: 'Bia → Nando', count: 1 });
    expect(checkChatStats(s)).toEqual([]);
  });

  it('par realmente repetido continua rejeitado', () => {
    const s = sameTs();
    s.replyPairs = [...s.replyPairs, ...s.replyPairs];
    expect(joined(checkChatStats(s))).toMatch(/replyPairs com par repetido/);
  });

  it('negativos minúsculos não passam pela tolerância', () => {
    const rate = sameTs();
    rate.people[0]!.laughRate = -1e-10;
    expect(joined(checkChatStats(rate))).toMatch(/laughRate fora de \[0, 1\]/);

    const avg = sameTs();
    avg.people[0]!.avgWordsPerMessage = -0.005;
    expect(joined(checkChatStats(avg))).toMatch(/avgWordsPerMessage < 0/);

    const silence = sameTs();
    silence.longestSilence.hours = -1e-7;
    silence.pair!.longestCallOrSilenceHours = -1e-7;
    expect(joined(checkChatStats(silence))).toMatch(/longestSilence.hours < 0/);
  });

  it('byMonth com dois meses fundidos numa chave é rejeitado', () => {
    const r = clone(reportGrupo);
    const [m0, m1, ...rest] = r.stats.byMonth;
    r.stats.byMonth = [{ key: `${m0!.key},${m1!.key}`, count: m0!.count + m1!.count }, ...rest];
    expect(joined(checkChatStats(r.stats))).toMatch(/byMonth deve cobrir/);
  });

  it('busiestDay fora do período diz a data recebida e o intervalo esperado', () => {
    const s = fromMessages(
      [
        ['Ana', '2026-03-10 09:00'],
        ['Bia', '2026-03-10 09:05'],
      ],
      false,
    );
    s.busiestDay.date = '2026-03-11';
    expect(checkChatStats(s)).toContain(
      'busiestDay.date fora do período: obtido "2026-03-11", esperado entre 2026-03-10 e 2026-03-10',
    );
  });

  it('os mocks continuam válidos com as regras novas', () => {
    expect(checkReport(reportGrupo)).toEqual([]);
    expect(checkReport(reportDupla)).toEqual([]);
  });
});
