import { describe, expect, it, vi } from 'vitest';
import { checkReport } from '../invariants.ts';
import { parseChat } from '../parser/index.ts';
import { computeStats } from '../stats/index.ts';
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
  crc32,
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

/** Relatório só para medir tamanho (incoerente de propósito): `n` pessoas com números pouco compressíveis. */
function hugeReport(n: number): Report {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % 10_000;
  const base = group50.stats.people[0]!;
  const people = Array.from({ length: n }, (_, i) => ({
    ...base,
    name: `Pessoa ${i} ${rnd()}`,
    messages: rnd(),
    byHour: Array.from({ length: 24 }, rnd),
    byWeekday: Array.from({ length: 7 }, rnd),
  }));
  return { ...group50, stats: { ...group50.stats, people, replyPairs: [] } };
}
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

/** Monta um fragmento `v1` (CRC32 + deflate-raw) com um texto qualquer, como faria um link forjado. */
async function encodeRaw(text: string): Promise<string> {
  const json = new TextEncoder().encode(text);
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const bytes = new Uint8Array(4 + compressed.byteLength);
  new DataView(bytes.buffer).setUint32(0, crc32(compressed));
  bytes.set(compressed, 4);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return 'v1.' + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const encodeJson = (value: unknown) => encodeRaw(JSON.stringify(value));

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

  it('só chave canônica inteira do motor entra (≤ 3 ZWJ, sem texto solto)', async () => {
    const zwj4 = ['👨', '👩', '👧', '👦', '👶'].join('‍');
    expect(isSafeEmojiKey('👨‍👩‍👧‍👦')).toBe(true);
    expect(isSafeEmojiKey('🏴󠁧󠁢󠁳󠁣󠁴󠁿')).toBe(true);
    expect(isSafeEmojiKey('1️⃣')).toBe(true);
    expect(isSafeEmojiKey(zwj4)).toBe(false);
    expect(isSafeEmojiKey('oi')).toBe(false);
    expect(isSafeEmojiKey('😂 😂')).toBe(false);
    expect(isSafeEmojiKey('')).toBe(false);
    // Emoji válido cuja base é "letra" (ℹ️, Ⓜ️) entra; dígitos soltos e chaves não canônicas, não.
    expect(isSafeEmojiKey('ℹ️')).toBe(true);
    expect(isSafeEmojiKey('Ⓜ️')).toBe(true);
    expect(isSafeEmojiKey('12345')).toBe(false);
    expect(isSafeEmojiKey('1')).toBe(false);
    expect(isSafeEmojiKey('#')).toBe(false);
    expect(isSafeEmojiKey('😂😂')).toBe(false);
    expect(isSafeEmojiKey('ℹ')).toBe(false);

    const report = structuredClone(pair);
    report.stats.topEmojis = [{ key: zwj4, count: 1 }, ...report.stats.topEmojis].slice(0, 20);
    report.stats.topEmojis.sort((a, b) => b.count - a.count);
    report.stats.people[0]!.topEmojis = [{ key: 'segredo', count: 1 }];
    const json = await rawLinkJson(await encodeReport(report));
    expect(json).not.toContain(zwj4);
    expect(json).not.toContain('segredo');
  });
});

describe('emojis reais do motor voltam do link', () => {
  it('ℹ️ (base classificada como letra) continua no ranking', async () => {
    const chat = [
      '01/03/2026 09:00 - Ana Teste: olha isso ℹ️',
      '01/03/2026 09:01 - Bia Teste: ℹ️ visto',
      '01/03/2026 09:02 - Ana Teste: 1️⃣ ok',
    ].join('\n');
    const report = buildReport(computeStats(parseChat(chat)));
    expect(report.stats.topEmojis.map((e) => e.key)).toContain('ℹ️');
    const decoded = await decodeReport(await encodeReport(report));
    expect(decoded.stats.topEmojis).toEqual(report.stats.topEmojis);
    expect(decoded.stats.people.map((p) => p.topEmojis)).toEqual(report.stats.people.map((p) => p.topEmojis));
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

  it('nunca gera um link que decodeReport recusaria por tamanho', async () => {
    const huge = hugeReport(2_000);
    const error = await encodeReport(huge).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LinkError);
    expect((error as LinkError).code).toBe('too_large');
    // Também pelo limite do JSON descompactado.
    const bigger = await encodeReport(hugeReport(6_000)).catch((e: unknown) => e);
    expect((bigger as LinkError).code).toBe('too_large');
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
    const hash = await encodeRaw(`[1,"${' '.repeat(5_000_000)}"]`);
    expect(hash.length).toBeLessThan(MAX_HASH_CHARS);
    await expectLinkError(`#${hash}`, 'too_large');
  });

  it('CRC32: qualquer caractere trocado no link vira erro de corrompido (não abre resenha alterada)', async () => {
    const chat = [
      '01/03/2026 09:00 - Ana Teste criou o grupo "Grupo Sintetico"',
      '01/03/2026 09:01 - Bia Teste entrou usando o link de convite deste grupo',
      '01/03/2026 09:02 - Ana Teste: ola',
      '01/03/2026 09:03 - Bia Teste: tudo bem?',
    ].join('\n');
    const report = buildReport(computeStats(parseChat(chat)));
    const hash = await encodeReport(report);
    await expect(decodeReport(hash)).resolves.toBeTruthy();
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let mutations = 0;
    for (let i = 3; i < hash.length; i++) {
      for (const delta of [1, 17, 40]) {
        const ch = alphabet[(alphabet.indexOf(hash[i]!) + delta) % alphabet.length]!;
        const bad = hash.slice(0, i) + ch + hash.slice(i + 1);
        const error = await decodeReport(bad).catch((e: unknown) => e);
        expect(error, `posição ${i} → ${ch}`).toBeInstanceOf(LinkError);
        expect((error as LinkError).code).toBe('corrupted');
        mutations++;
      }
    }
    expect(mutations).toBeGreaterThan(300);
  });

  it('CRC32 confere com o valor de referência', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('listas acima do limite são recusadas antes de expandir os nomes', async () => {
    const good = project(reportGrupo.stats);
    const stringify = vi.spyOn(JSON, 'stringify');
    try {
      const tooManyPairs = structuredClone(good);
      tooManyPairs[13] = Array.from({ length: 21 }, () => good[13][0]!);
      const tooManyEmojis = structuredClone(good);
      tooManyEmojis[9] = Array.from({ length: 21 }, (_, i) => [`${i}`, 1]);
      const tooManyPersonEmojis = structuredClone(good);
      tooManyPersonEmojis[5][0]![21] = Array.from({ length: 6 }, () => ['😂', 1]);
      const hugeRange = structuredClone(good);
      hugeRange[3] = [0, 8e15, 92_592_593];
      const hashes = await Promise.all(
        [tooManyPairs, tooManyEmojis, tooManyPersonEmojis, hugeRange].map(encodeJson),
      );
      stringify.mockClear();
      for (const hash of hashes) await expectLinkError(hash, 'invalid');
      // Nada foi serializado: a recusa veio antes de montar o relatório (e das invariantes).
      expect(stringify).not.toHaveBeenCalled();
    } finally {
      stringify.mockRestore();
    }
  });

  it('contagens precisam ser inteiros seguros ≥ 0; métricas fracionárias continuam aceitas', async () => {
    const good = project(pair.stats);
    const withEvent = (value: number) => {
      const bad = structuredClone(good);
      bad[14][0] = value;
      return bad;
    };
    for (const value of [Number.MAX_SAFE_INTEGER + 1, 2 ** 60, 1.25, -1]) {
      await expectLinkError(await encodeJson(withEvent(value)), 'invalid');
    }
    const badCount = structuredClone(good);
    badCount[5][0]![1] = Number.MAX_SAFE_INTEGER + 1;
    await expectLinkError(await encodeJson(badCount), 'invalid');
    const badTs = structuredClone(good);
    badTs[3][0] = badTs[3][0] + 0.5;
    await expectLinkError(await encodeJson(badTs), 'invalid');
    // Frações legítimas (média de palavras, horas de silêncio, minutos de resposta) passam.
    expect(Number.isInteger(good[12][2])).toBe(false);
    await expect(decodeReport(await encodeJson(good))).resolves.toBeTruthy();
  });

  it('JSON válido mas fora do esquema ou incoerente', async () => {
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
