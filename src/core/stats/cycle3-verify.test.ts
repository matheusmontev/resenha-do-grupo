/**
 * Pendências da verificação do ciclo 3 do PR #4 (corrigidas pelo orquestrador): link com `@` entre
 * parênteses, `=?` só dentro da query, domínio de e-mail com marca combinante e inversão garantida no
 * gerador `messy`. Cada caso tem o vizinho válido.
 */
import { describe, expect, it } from 'vitest';
import { edgeConditions, messy } from './test-oracle.ts';
import { analyzeText, isQuestion } from './text.ts';

describe('link com @ no caminho não vira e-mail', () => {
  it('"(https://exemplo.org/@ana/segredo)" é 1 link e não põe "segredo" no ranking', () => {
    const a = analyzeText('(https://exemplo.org/@ana/segredo)');
    expect(a.keys).not.toContain('segredo');
    expect(a.words).toBe(1);
  });

  it('vizinho: "(joao@exemplo.com)" continua sendo 1 e-mail, sem chaves', () => {
    const a = analyzeText('(joao@exemplo.com)');
    expect(a.words).toBe(1);
    expect(a.keys).toEqual([]);
  });

  it('vizinho: palavra antes do link continua no ranking', () => {
    expect(analyzeText('olha (https://exemplo.org/@ana/segredo)').keys).toEqual(['olha']);
  });
});

describe('"=?" só é parte do link dentro da query', () => {
  it('"Viu https://example.org/arquivo=?" é pergunta (o link não tem query)', () => {
    expect(isQuestion('Viu https://example.org/arquivo=?')).toBe(true);
    expect(isQuestion('Viu https://example.org/arquivo&?')).toBe(true);
  });

  it('vizinho: "https://example.org/busca?q=?" não é pergunta (o "?" é valor da query)', () => {
    expect(isQuestion('https://example.org/busca?q=?')).toBe(false);
    expect(isQuestion('https://example.org/busca?a=1&?')).toBe(false);
  });

  it('vizinho: "?" depois do link com query continua sendo pergunta', () => {
    expect(isQuestion('viu https://example.org/busca?q=1 ?')).toBe(true);
  });
});

describe('domínio de e-mail com marca combinante', () => {
  it('"joao@cafe\u0301.segredo.com" é 1 e-mail e não põe "segredo" no ranking', () => {
    const a = analyzeText('joao@café.segredo.com');
    expect(a.words).toBe(1);
    expect(a.keys).toEqual([]);
  });

  it('vizinho: "café" fora do e-mail continua sendo palavra', () => {
    expect(analyzeText('um café joao@café.com').keys).toEqual(['café']);
  });
});

describe('messy() sempre tem inversão', () => {
  it('messy(36, 6, 2) tem pelo menos 1 inversão', () => {
    expect(edgeConditions(messy(36, 6, 2)).inversions).toBeGreaterThanOrEqual(1);
  });

  it('sementes 1–150 com conversas curtas: sempre há inversão', () => {
    for (let seed = 1; seed <= 150; seed++) {
      for (const size of [6, 12, 36]) {
        expect(
          edgeConditions(messy(seed, size, 2)).inversions,
          `seed ${seed}, ${size}`,
        ).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('ReDoS: padrões alterados continuam lineares em 64 KB', () => {
  const inputs: [string, string][] = [
    ['link com muitos "=?"', 'https://x.org/a' + '=?'.repeat(32_000)],
    ['link sem query com muitos "=?"', 'https://x.org/a=' + '?='.repeat(32_000)],
    ['"(a/" repetido sem @', '(a/'.repeat(21_800)],
    ['parte local longa antes de @', 'a'.repeat(65_000) + '@x.com'],
    ['domínio com marcas', 'a@' + 'é.'.repeat(21_000) + 'com'],
  ];
  it.each(inputs)('%s', (_name, text) => {
    const t0 = performance.now();
    analyzeText(text);
    isQuestion(text);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});
