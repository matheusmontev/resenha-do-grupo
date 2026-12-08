/**
 * Regressões do ciclo 3 do PR #4 (itens 1, 3, 4, 5 e 6 e a decisão E7). Cada item tem o caso corrigido e o
 * caso válido vizinho. O item 2 (autor só com caracteres invisíveis) é do parser (E8).
 */
import { describe, expect, it } from 'vitest';
import { checkChatStats } from '../invariants.ts';
import type { ChatStats, Message } from '../types.ts';
import { extractEmojis, MAX_ZWJ_COMPONENTS } from './emoji.ts';
import { computeStats } from './index.ts';
import { at, chat } from './test-helpers.ts';
import { analyzeText, isQuestion } from './text.ts';
import { edgeConditions, messy, oracle } from './test-oracle.ts';

const ZWJ = '\u{200d}';
const FE0F = '\u{fe0f}';
const base = at('2026-03-01 10:00');
const raw = (author: string, ts: number, text = 'oi'): Message => ({
  ts,
  author,
  kind: 'text',
  text,
  edited: false,
});
function stats(messages: Message[]): ChatStats {
  const result = computeStats(chat(messages));
  expect(checkChatStats(result)).toEqual([]);
  return result;
}

describe('item 1 / E7: sequência ZWJ só vira 1 chave com até 4 componentes', () => {
  const zwjCount = (key: string) => key.split(ZWJ).length - 1;

  it('50 rostos unidos por ZWJ contam como 50 rostos, sem ZWJ na chave', () => {
    const text = Array<string>(50).fill('😀').join(ZWJ);
    const found = extractEmojis(text);
    expect(found).toHaveLength(50);
    expect(new Set(found)).toEqual(new Set(['😀']));
    const s = stats([raw('Ana', base, text), raw('Bia', base + 60_000)]);
    expect(s.topEmojis).toEqual([{ key: '😀', count: 50 }]);
    expect(s.people.find((p) => p.name === 'Ana')!.emojis).toBe(50);
  });

  it('5 componentes já passam do limite: cada um conta, e os que precisam ganham U+FE0F', () => {
    const text = ['👨', '👩', '👧', '👦', '❤'].join(ZWJ);
    expect(extractEmojis(text)).toEqual(['👨', '👩', '👧', '👦', `❤${FE0F}`]);
  });

  it('família de 4 (máximo RGI) continua 1 chave', () => {
    const family = ['👨', '👩', '👧', '👦'].join(ZWJ);
    expect(extractEmojis(family)).toEqual([family]);
    expect(MAX_ZWJ_COMPONENTS).toBe(4);
  });

  it('casal se beijando (4 componentes, com U+FE0F) continua 1 chave', () => {
    const kiss = `👩${ZWJ}❤${FE0F}${ZWJ}💋${ZWJ}👨`;
    expect(extractEmojis(kiss)).toEqual([kiss]);
    expect(extractEmojis(`👩${ZWJ}❤${ZWJ}💋${ZWJ}👨`)).toEqual([kiss]); // sem U+FE0F: mesma chave
  });

  it('nenhuma chave gerada tem mais de 3 ZWJ', () => {
    const text = [
      Array<string>(7).fill('🧑🏽').join(ZWJ),
      ['👨', '👩', '👧'].join(ZWJ),
      Array<string>(12).fill('❤').join(ZWJ),
    ].join(' ');
    const keys = extractEmojis(text);
    for (const key of keys) expect(zwjCount(key)).toBeLessThanOrEqual(3);
    expect(keys).toHaveLength(7 + 1 + 12);
  });
});

describe('item 3: "?" dentro da query é parte do link', () => {
  it.each([
    ['https://exemplo.org/busca?q=?', false],
    ['https://exemplo.org/busca?q=1&r=?', false],
    ['olha www.exemplo.org/?a=??', true], // o 2º "?" já é da frase
    ['https://exemplo.org/busca?q=1?', true], // valor "1" e depois a pergunta
    ['Você viu (https://example.org)?', true],
    ['Você viu https://example.org?', true],
    ['olha https://exemplo.com/busca?q=1', false],
  ] as const)('%j → pergunta = %s', (text, expected) => {
    expect(isQuestion(text)).toBe(expected);
  });

  it('o link com "?" na query continua valendo 1 palavra', () => {
    expect(analyzeText('olha https://exemplo.org/busca?q=? agora')).toMatchObject({ words: 3 });
  });
});

describe('item 4: e-mail e menção são o token inteiro', () => {
  it('e-mail com muitos rótulos é 1 token e nada vaza para o ranking', () => {
    expect(analyzeText('joao@a.b.c.d.e.f.g.h.i.example.com')).toEqual({ words: 1, keys: [], laugh: false });
  });

  it('e-mail comum continua 1 token e a palavra seguinte continua no ranking', () => {
    expect(analyzeText('mande para joao.silva@exemplo.com.br, valeu')).toEqual({
      words: 4,
      keys: ['mande', 'valeu'],
      laugh: false,
    });
  });

  it('menção longa entre isoladores é 1 token, qualquer que seja o tamanho', () => {
    const longName = `${'Ana '.repeat(25)}Silva`;
    expect(analyzeText(`@\u{2068}${longName}\u{2069}`)).toEqual({ words: 1, keys: [], laugh: false });
    expect(analyzeText(`valeu @\u{2068}${longName}\u{2069} galera`)).toEqual({
      words: 3,
      keys: ['valeu', 'galera'],
      laugh: false,
    });
  });

  it('menção curta e menção sem isolador continuam iguais', () => {
    expect(analyzeText('oi @\u{2068}Ana Paula\u{2069} e @Bia')).toEqual({ words: 4, keys: [], laugh: false });
  });

  it('menção sem isolador de fechamento vai até o fim da linha', () => {
    expect(analyzeText('@\u{2068}Ana Paula\nquerida')).toEqual({ words: 2, keys: ['querida'], laugh: false });
  });
});

describe('item 5: ", RS" com qualquer quantidade de espaços', () => {
  it.each(['Porto Alegre,    RS', 'Porto Alegre,\tRS', 'Porto Alegre,\n  RS', 'Porto Alegre,RS'])(
    '%j não é risada',
    (text) => {
      expect(analyzeText(text).laugh).toBe(false);
    },
  );

  it.each(['RS', 'kkk, rs', 'ok,    rs', 'boa RS', 'Porto Alegre RS'])('%j continua risada', (text) => {
    expect(analyzeText(text).laugh).toBe(true);
  });
});

describe('item 6: oráculo sem perda e condições de borda garantidas', () => {
  it('nomes com "|" não são truncados (motor e oráculo concordam)', () => {
    const input = chat([
      raw('Zeca|SP', base),
      raw('Café', base + 60_000),
      raw('Café|Zeca', base + 120_000),
      raw('SP', base + 180_000),
    ]);
    const s = computeStats(input);
    expect(checkChatStats(s)).toEqual([]);
    const o = oracle(input);
    expect(o.pairList).toEqual(s.replyPairs);
    expect(o.pairList).toEqual([
      { from: 'Café', to: 'Zeca|SP', count: 1 },
      { from: 'Café|Zeca', to: 'Café', count: 1 },
      { from: 'SP', to: 'Café|Zeca', count: 1 },
    ]);
  });

  it.each([7, 3, 8, 9, 10, 101])('semente %i: messy() tem 6 h exatas, 6 h − 1 ms e inversão', (seed) => {
    const input = messy(seed, 60, 4);
    const edges = edgeConditions(input);
    expect(edges.sixHours).toBeGreaterThanOrEqual(1);
    expect(edges.sixHoursMinus1ms).toBeGreaterThanOrEqual(1);
    expect(edges.inversions).toBeGreaterThanOrEqual(1);
  });

  it('edgeConditions não inventa condições numa conversa comum', () => {
    const input = chat([raw('Ana', base), raw('Bia', base + 60_000), raw('Ana', base + 120_000)]);
    expect(edgeConditions(input)).toEqual({ sixHours: 0, sixHoursMinus1ms: 0, inversions: 0 });
  });
});

describe('ReDoS (ciclo 3): os padrões novos continuam lineares em 64 KB', () => {
  const N = 65_536;
  it.each([
    ['e-mail com domínio longo', `a@${'b.'.repeat(N / 2)}c`],
    ['a@a@a…', 'a@'.repeat(N / 2)],
    ['menção sem fechamento', `@\u{2068}${'x'.repeat(N)}`],
    ['@ + isolador repetido', '@\u{2068}'.repeat(N / 2)],
    ['query com "=?" repetido', `https://x.org/?${'q=?&'.repeat(N / 4)}`],
    ['vírgula + espaços + RS', `,${' '.repeat(N)}RS`],
    ['RS repetido', ', RS'.repeat(N / 4)],
    [
      'ZWJ longo',
      Array<string>(Math.floor(N / 3))
        .fill('😀')
        .join(ZWJ),
    ],
  ])('%s', (_label, text) => {
    const t0 = performance.now();
    analyzeText(text);
    isQuestion(`${text}?`);
    extractEmojis(text);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
