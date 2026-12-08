import { describe, expect, it } from 'vitest';
import { checkReport } from '../invariants.ts';
import { FAVORITE_WORD_LABEL, buildReport } from '../trophies/index.ts';
import type { Report } from '../types.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { isReportShape } from '../../worker/reportShape.ts';
import {
  LINK_VERSION,
  LONG_LINK_CHARS,
  LinkError,
  MAX_HASH_CHARS,
  decodeReport,
  encodeReport,
  isSafeEmojiKey,
  project,
} from './link.ts';
import {
  SECRET_PHRASE,
  SECRET_WORDS,
  rawLinkJson,
  syntheticGroupReport,
  syntheticPairReport,
} from './test-helpers.ts';

const group50 = syntheticGroupReport(50);
const pair = syntheticPairReport();

/** O que o link deve devolver: mesmas estatísticas sem palavras; troféus iguais; perfis sem "palavra". */
function expectSameButWordless(decoded: Report, original: Report, sameTrophies = true) {
  const { topWords: _w, ...statsRest } = original.stats;
  const { topWords: _dw, ...decodedRest } = decoded.stats;
  expect(decoded.stats.topWords).toEqual([]);
  expect(decodedRest).toEqual({
    ...statsRest,
    people: original.stats.people.map((p) => ({ ...p, topWords: [] })),
  });
  if (!sameTrophies) {
    // Mocks escritos à mão: troféus e perfis voltam recalculados pela T5 (não precisam bater com o mock).
    const wordless = { ...original.stats, topWords: [], people: decoded.stats.people };
    expect(decoded).toEqual(buildReport(wordless));
    return;
  }
  expect(decoded.trophies).toEqual(original.trophies);
  expect(decoded.profiles).toEqual(
    original.profiles.map((p) => ({
      ...p,
      highlights: p.highlights.filter((h) => h.label !== FAVORITE_WORD_LABEL),
    })),
  );
}

async function expectLinkError(hash: string, code: LinkError['code']) {
  const error = await decodeReport(hash).then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(LinkError);
  expect((error as LinkError).code).toBe(code);
  // A mensagem nunca repete o link.
  if (hash.length > 4) expect((error as LinkError).message).not.toContain(hash.slice(0, 20));
}

describe('encodeReport / decodeReport — ida e volta', () => {
  it.each([
    ['grupo sintético de 50 pessoas', group50, true],
    ['dupla sintética', pair, true],
    ['mock do grupo', reportGrupo, false],
    ['mock da dupla', reportDupla, false],
  ])('%s', async (_label, report, real) => {
    expect(checkReport(report)).toEqual([]);
    const hash = await encodeReport(report);
    expect(hash).toMatch(new RegExp(`^v${LINK_VERSION}\\.[A-Za-z0-9_-]+$`));
    const decoded = await decodeReport(`#${hash}`);
    expect(isReportShape(decoded)).toBe(true);
    expect(checkReport(decoded)).toEqual([]);
    expectSameButWordless(decoded, report, real);
  });

  it('aceita o fragmento com ou sem "#" e é determinístico', async () => {
    const hash = await encodeReport(pair);
    expect(await encodeReport(pair)).toBe(hash);
    expect(await decodeReport(hash)).toEqual(await decodeReport(`#${hash}`));
  });

  it('dupla: métricas da dupla voltam iguais', async () => {
    const decoded = await decodeReport(await encodeReport(pair));
    expect(decoded.stats.pair).toEqual(pair.stats.pair);
    expect(decoded.stats.isGroup).toBe(false);
  });

  it('título ausente continua ausente', async () => {
    const report: Report = { ...pair, stats: { ...pair.stats } };
    delete report.stats.title;
    const decoded = await decodeReport(await encodeReport(report));
    expect('title' in decoded.stats).toBe(false);
  });
});

describe('D1 — nada proibido no link', () => {
  it('os testes usam palavras que de fato estão em topWords e nos destaques', () => {
    const words = group50.stats.topWords.map((w) => w.key);
    for (const secret of SECRET_WORDS) expect(words).toContain(secret);
    expect(group50.profiles.some((p) => p.highlights.some((h) => h.label === FAVORITE_WORD_LABEL))).toBe(
      true,
    );
  });

  it.each([
    ['grupo', group50],
    ['dupla', pair],
  ])(
    '%s: sem palavras, frases nem texto de mensagem no hash, no JSON nem no relatório',
    async (_l, report) => {
      const hash = await encodeReport(report);
      const json = await rawLinkJson(hash);
      const decoded = JSON.stringify(await decodeReport(hash));
      // Palavras e frases inventadas: não aparecem em lugar nenhum (nem no relatório recalculado).
      for (const word of [...SECRET_WORDS, ...SECRET_PHRASE.split(' '), FAVORITE_WORD_LABEL]) {
        expect(hash).not.toContain(word);
        expect(json).not.toContain(word);
        expect(decoded).not.toContain(word);
      }
      // Nenhuma palavra de topWords (da conversa ou das pessoas) no JSON do link. Palavras curtas
      // ("bom", "amo") podem coincidir com textos fixos do catálogo no relatório recalculado, não no link.
      const topWords = [
        ...report.stats.topWords.map((w) => w.key),
        ...report.stats.people.flatMap((p) => p.topWords.map((w) => w.key)),
      ];
      expect(topWords.length).toBeGreaterThan(0);
      for (const word of topWords) expect(json).not.toContain(`"${word}"`);
      for (const word of topWords.filter((w) => w.length >= 5)) expect(json).not.toContain(word);
      // Nem frases de troféu nem descrições de arquétipo viajam: são recalculadas.
      for (const t of report.trophies) expect(json).not.toContain(t.phrase);
      for (const p of report.profiles) expect(json).not.toContain(p.archetype.description);
      expect(json).not.toContain('topWords');
      expect(json).not.toContain('raw');
    },
  );

  it('a projeção é uma lista explícita: campos novos no ChatStats não entram', () => {
    const stats = {
      ...pair.stats,
      segredo: 'nao pode ir',
      people: pair.stats.people.map((p) => ({ ...p, extra: 'nao pode ir' })),
    };
    expect(JSON.stringify(project(stats))).not.toContain('nao pode ir');
  });

  it('chave de emoji com mais de 3 ZWJ, com letras ou espaço é descartada', async () => {
    const zwj4 = ['👨', '👩', '👧', '👦', '👶'].join('‍');
    expect(isSafeEmojiKey('👨‍👩‍👧‍👦')).toBe(true);
    expect(isSafeEmojiKey('🏴󠁧󠁢󠁳󠁣󠁴󠁿')).toBe(true);
    expect(isSafeEmojiKey('1️⃣')).toBe(true);
    expect(isSafeEmojiKey(zwj4)).toBe(false);
    expect(isSafeEmojiKey('oi')).toBe(false);
    expect(isSafeEmojiKey('😂 😂')).toBe(false);
    expect(isSafeEmojiKey('')).toBe(false);

    const report = structuredClone(pair);
    report.stats.topEmojis = [{ key: zwj4, count: 1 }, ...report.stats.topEmojis].slice(0, 20);
    report.stats.topEmojis.sort((a, b) => b.count - a.count);
    report.stats.people[0]!.topEmojis = [{ key: 'segredo', count: 1 }];
    const json = await rawLinkJson(await encodeReport(report));
    expect(json).not.toContain(zwj4);
    expect(json).not.toContain('segredo');
  });
});

describe('tamanho', () => {
  it('grupo de 50 pessoas cabe em ~8 000 caracteres', async () => {
    const hash = await encodeReport(group50);
    // Registrado no PR. Se este teste falhar, reduza a projeção (top N) sem quebrar as invariantes.
    console.info(`[link] 50 pessoas: ${hash.length} caracteres`);
    expect(group50.stats.people).toHaveLength(50);
    expect(hash.length).toBeLessThanOrEqual(LONG_LINK_CHARS);
  });
});

describe('links ruins geram LinkError', () => {
  it('vazio', async () => {
    await expectLinkError('', 'empty');
    await expectLinkError('#', 'empty');
    await expectLinkError('#   ', 'empty');
  });

  it('sem prefixo de versão ou com caracteres fora do base64url', async () => {
    await expectLinkError('#abc', 'corrupted');
    await expectLinkError('#v1.', 'corrupted');
    await expectLinkError('#v1.abc$def', 'corrupted');
    await expectLinkError('#v1.a', 'corrupted');
  });

  it('versão desconhecida', async () => {
    const hash = await encodeReport(pair);
    await expectLinkError(hash.replace(/^v1\./, 'v2.'), 'unsupported_version');
    await expectLinkError(hash.replace(/^v1\./, 'v0.'), 'unsupported_version');
    await expectLinkError('#v999999.abc', 'unsupported_version');
  });

  it('truncado em vários pontos', async () => {
    const hash = await encodeReport(group50);
    for (const keep of [0.1, 0.5, 0.9, 0.99]) {
      const cut = hash.slice(0, Math.floor(hash.length * keep));
      const error = await decodeReport(cut).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(LinkError);
      expect(['corrupted', 'invalid']).toContain((error as LinkError).code);
    }
  });

  it('corrompido (caracteres trocados no meio)', async () => {
    const hash = await encodeReport(group50);
    for (const pos of [10, Math.floor(hash.length / 2), hash.length - 5]) {
      const ch = hash[pos] === 'A' ? 'B' : 'A';
      const bad = hash.slice(0, pos) + ch + ch + ch + hash.slice(pos + 3);
      const error = await decodeReport(bad).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(LinkError);
    }
  });

  it('tamanho absurdo', async () => {
    await expectLinkError(`#v1.${'A'.repeat(MAX_HASH_CHARS)}`, 'too_large');
  });

  it('bomba de compressão (JSON enorme) é recusada sem descompactar tudo', async () => {
    const huge = new TextEncoder().encode(`[1,"${' '.repeat(5_000_000)}"]`);
    const stream = new Blob([huge]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const b64 = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(b64.length).toBeLessThan(MAX_HASH_CHARS);
    await expectLinkError(`#v1.${b64}`, 'too_large');
  });

  it('JSON válido mas fora do esquema ou incoerente', async () => {
    const encodeJson = async (value: unknown) => {
      const stream = new Blob([JSON.stringify(value)])
        .stream()
        .pipeThrough(new CompressionStream('deflate-raw'));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      return (
        'v1.' +
        btoa(String.fromCharCode(...bytes))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '')
      );
    };
    const good = project(pair.stats);
    await expectLinkError(await encodeJson({ a: 1 }), 'invalid');
    await expectLinkError(await encodeJson([2, ...good.slice(1)]), 'invalid');
    await expectLinkError(await encodeJson(good.slice(0, 10)), 'invalid');
    // Índice de pessoa fora da faixa em replyPairs.
    const badIndex = structuredClone(good);
    badIndex[13] = [[0, 99, 1]];
    await expectLinkError(await encodeJson(badIndex), 'invalid');
    // Total que não bate com a soma das pessoas (passa na forma, falha em checkReport).
    const badTotal = structuredClone(good);
    badTotal[4][0] = badTotal[4][0]! + 1;
    await expectLinkError(await encodeJson(badTotal), 'invalid');
    // Lista esparsa / número não finito.
    const sparse = structuredClone(good);
    sparse[7] = [1, 2, 3];
    await expectLinkError(await encodeJson(sparse), 'invalid');
    // Sanidade: o JSON bom passa.
    await expect(decodeReport(await encodeJson(good))).resolves.toBeTruthy();
  });
});
