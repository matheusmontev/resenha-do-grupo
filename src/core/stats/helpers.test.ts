import { describe, expect, it } from 'vitest';
import { fold, pairFlags } from './pair.ts';
import { compareNames, medianMinutes, topCounts } from './rank.ts';
import { at } from './test-helpers.ts';
import { buildByMonth, busiestDay, dayIndex, isoDate, longestStreak, monthNumber } from './time.ts';

const flags = (text: string) => pairFlags(fold(text));

describe('pairFlags', () => {
  it.each(['Bom dia!', 'bom diaaa', 'BOMDIA', 'bm dia', 'bom diiia flor', 'bons dias'])(
    '"%s" é bom dia',
    (t) => {
      expect(flags(t).goodMorning).toBe(true);
    },
  );

  it.each(['Boa noite', 'boaa noiteee', 'boanoite', 'boa noitinha', 'boas noites'])(
    '"%s" é boa noite',
    (t) => {
      expect(flags(t).goodNight).toBe(true);
    },
  );

  it.each(['boa tarde', 'bom diabo', 'abom dia', 'noite boa'])('"%s" não é bom dia nem boa noite', (t) => {
    expect(flags(t)).toMatchObject({ goodMorning: false, goodNight: false });
  });

  it.each([
    'Te amo',
    'te amooo',
    'saudades',
    'SAUDADE',
    'meu amor',
    'amorzinho',
    'você é lindo',
    'lindona',
    'paixão',
    'beijos',
    'bjs',
    '❤️',
    '😍',
  ])('"%s" é carinhoso', (t) => {
    expect(flags(t).love).toBe(true);
  });

  it.each(['amorosa', 'lindamente', 'amostra', 'saudável', 'oi'])('"%s" não é carinhoso', (t) => {
    expect(flags(t).love).toBe(false);
  });

  it('fold tira acentos e põe em minúsculas', () => {
    expect(fold('Coração PAIXÃO')).toBe('coracao paixao');
  });
});

describe('rank', () => {
  it('topCounts: count desc; empate → quem apareceu primeiro; só count ≥ 1; limite', () => {
    const counts = new Map([
      ['b', 2],
      ['zero', 0],
      ['a', 3],
      ['c', 2],
      ['d', 1],
    ]);
    expect(topCounts(counts, 3)).toEqual([
      { key: 'a', count: 3 },
      { key: 'b', count: 2 },
      { key: 'c', count: 2 },
    ]);
    expect(topCounts(new Map([['x', 0]]), 5)).toEqual([]);
  });

  it('medianMinutes: ímpar, par, vazio, 0 e teto de 359,9', () => {
    expect(medianMinutes([])).toBeNull();
    expect(medianMinutes([0])).toBe(0);
    expect(medianMinutes([60_000, 180_000, 120_000])).toBe(2);
    expect(medianMinutes([60_000, 120_000])).toBe(1.5);
    expect(medianMinutes([61_000, 62_000])).toBe(1); // 1,025 → 1,0
    expect(medianMinutes([6 * 3_600_000 - 1000])).toBe(359.9); // 359,98 não vira 360
  });

  it('compareNames segue pt-BR e nunca dá 0 para nomes diferentes', () => {
    expect(['Íris', 'Hugo', 'ana', 'Ana', 'Álvaro'].sort(compareNames)).toEqual([
      'Álvaro',
      'ana',
      'Ana',
      'Hugo',
      'Íris',
    ]);
    expect(compareNames('Ana', 'Ana')).toBe(0);
  });
});

describe('time', () => {
  it('dayIndex/isoDate em ano bissexto e virada de ano', () => {
    expect(isoDate(dayIndex(at('2024-02-29 23:59')))).toBe('2024-02-29');
    expect(isoDate(dayIndex(at('2024-03-01 00:00')))).toBe('2024-03-01');
    expect(dayIndex(at('2026-01-01 00:00')) - dayIndex(at('2025-12-31 23:59'))).toBe(1);
  });

  it('datas antes de 1970 também funcionam', () => {
    expect(isoDate(dayIndex(at('1969-12-31 23:00')))).toBe('1969-12-31');
  });

  it('buildByMonth preenche meses vazios e atravessa o ano', () => {
    const perMonth = new Map([
      [monthNumber(at('2025-11-05 10:00')), 3],
      [monthNumber(at('2026-02-01 10:00')), 1],
    ]);
    expect(buildByMonth(at('2025-11-05 10:00'), at('2026-02-01 10:00'), perMonth)).toEqual([
      { key: '2025-11', count: 3 },
      { key: '2025-12', count: 0 },
      { key: '2026-01', count: 0 },
      { key: '2026-02', count: 1 },
    ]);
  });

  it('longestStreak: maior sequência; empate → a mais antiga', () => {
    expect(longestStreak([])).toBeNull();
    expect(longestStreak([10, 11, 13, 14, 20])).toEqual({ start: 10, end: 11, days: 2 });
    expect(longestStreak([1, 3, 4, 5])).toEqual({ start: 3, end: 5, days: 3 });
  });

  it('busiestDay: empate → o dia mais antigo', () => {
    expect(
      busiestDay(
        new Map([
          [5, 2],
          [3, 2],
          [4, 1],
        ]),
      ),
    ).toEqual({ day: 3, count: 2 });
  });
});
