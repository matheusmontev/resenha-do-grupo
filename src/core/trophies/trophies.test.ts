import { describe, expect, it } from 'vitest';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { checkChatStats, checkReport } from '../invariants.ts';
import type { ChatStats, Report } from '../types.ts';
import { ARCHETYPES } from './archetypes.ts';
import { TROPHIES } from './catalog.ts';
import {
  FAVORITE_WORD_LABEL,
  MAX_SHARED_WINNERS,
  buildReport,
  computeProfiles,
  computeTrophies,
} from './index.ts';
import {
  TRICKY_NAMES,
  mulberry32,
  msg,
  randomStats,
  statsFromMessages,
  type FakeMessage,
} from './test-helpers.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2024, 2, 4, 10, 0); // segunda-feira, 10h

/** Mensagens a cada 10 min, em sequência, a partir de `T0`. */
function script(entries: [author: string, extra?: Partial<FakeMessage>][]): FakeMessage[] {
  return entries.map(([author, extra], i) => msg(author, T0 + i * 10 * MIN, extra));
}
const repeat = (n: number, author: string, extra?: Partial<FakeMessage>) =>
  Array.from({ length: n }, () => [author, extra] as [string, Partial<FakeMessage> | undefined]);

const idsOf = (report: Report) => report.trophies.map((t) => t.id);
const groupOnly = new Set(TROPHIES.filter((t) => t.scope === 'grupo').map((t) => t.id));
const pairOnly = new Set(TROPHIES.filter((t) => t.scope === 'dupla').map((t) => t.id));

function expectValid(report: Report) {
  expect(checkReport(report)).toEqual([]);
  for (const t of report.trophies) {
    expect(Number.isFinite(t.value)).toBe(true);
    expect(1 + t.coWinners.length).toBeLessThanOrEqual(MAX_SHARED_WINNERS);
    if (report.stats.isGroup) expect(pairOnly.has(t.id), t.id).toBe(false);
    else expect(groupOnly.has(t.id), t.id).toBe(false);
  }
}

/** Embaralha `people` (Fisher–Yates com semente). */
function shuffled(stats: ChatStats, seed: number): ChatStats {
  const rng = mulberry32(seed);
  const people = [...stats.people];
  for (let i = people.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [people[i], people[j]] = [people[j]!, people[i]!];
  }
  return { ...stats, people };
}

describe('catálogo', () => {
  it('tem ids únicos, 3 frases por troféu e ~20 troféus de grupo', () => {
    const ids = TROPHIES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TROPHIES) {
      expect(t.phrases).toHaveLength(3);
      expect(
        new Set(t.phrases.map((p) => p({ words: { o: 'o', O: 'O', no: 'no', do: 'do' }, value: 1 }))).size,
      ).toBe(3);
    }
    expect(TROPHIES.filter((t) => t.scope !== 'dupla').length).toBeGreaterThanOrEqual(18);
    expect(TROPHIES.filter((t) => t.scope === 'dupla').length).toBeGreaterThanOrEqual(3);
  });

  it('arquétipos: ids únicos e textos preenchidos', () => {
    const list = Object.values(ARCHETYPES);
    expect(list.length).toBeGreaterThanOrEqual(10);
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    for (const a of list) expect(a.title && a.description && a.emoji).toBeTruthy();
  });
});

describe('buildReport com os mocks', () => {
  it.each([
    ['grupo', reportGrupo.stats],
    ['dupla', reportDupla.stats],
  ])('%s passa em checkReport', (_, stats) => {
    const report = buildReport(stats);
    expectValid(report);
    expect(report.stats).toBe(stats);
    expect(report.trophies.length).toBeGreaterThan(stats.isGroup ? 15 : 10);
  });

  it('grupo do mock: arquétipos variados', () => {
    const report = buildReport(reportGrupo.stats);
    const kinds = new Set(report.profiles.map((p) => p.archetype.id));
    expect(kinds.size).toBeGreaterThanOrEqual(Math.min(5, report.profiles.length - 1));
  });

  it('dupla do mock: tem troféus próprios de dupla', () => {
    const ids = idsOf(buildReport(reportDupla.stats));
    expect(ids.some((id) => pairOnly.has(id))).toBe(true);
  });
});

describe('gerador com semente fixa', () => {
  const cases: { seed: number; people: number; messages: number; isGroup: boolean }[] = [];
  const rng = mulberry32(2026);
  for (let seed = 1; seed <= 60; seed++) {
    const isGroup = seed % 5 !== 0;
    const people = isGroup ? 2 + Math.floor(rng() * 49) : 2;
    cases.push({ seed, people, isGroup, messages: people * (3 + Math.floor(rng() * 40)) });
  }

  it.each(cases)('seed $seed: $people pessoas, $messages mensagens, grupo=$isGroup', (opts) => {
    const stats = randomStats(opts);
    expect(checkChatStats(stats)).toEqual([]);
    const report = buildReport(stats);
    expectValid(report);
    // Determinismo: mesma entrada → mesma saída (inclusive com people embaralhado).
    expect(buildReport(structuredClone(stats))).toEqual(report);
    const other = buildReport(shuffled(stats, opts.seed));
    expect(other.trophies).toEqual(report.trophies);
    const byName = (r: Report) => new Map(r.profiles.map((p) => [p.name, p]));
    expect(byName(other)).toEqual(byName(report));
  });

  it('cobre nomes difíceis (emoji, NFC × NFD, telefone, nome comprido)', () => {
    const stats = randomStats({ seed: 7, people: 30, messages: 900, isGroup: true });
    const names = stats.people.map((p) => p.name);
    const tricky = TRICKY_NAMES.filter((n) => names.includes(n));
    expect(tricky.length).toBeGreaterThanOrEqual(4);
    expectValid(buildReport(stats));
  });

  it('nomes iguais em NFC e NFD contam como pessoas diferentes, sem erro', () => {
    const nfc = 'José'.normalize('NFC');
    const nfd = 'José'.normalize('NFD');
    const stats = statsFromMessages(
      script([...repeat(5, nfc, { kind: 'audio' }), ...repeat(5, nfd, { kind: 'audio' }), ['Ana'], ['Ana']]),
      { isGroup: true },
    );
    const report = buildReport(stats);
    expectValid(report);
    // Ordem canônica exata (item 13): NFD ("e" + U+0301) vem antes de NFC ("é") nas unidades de código.
    const locutor = report.trophies.find((t) => t.id === 'locutor');
    expect(locutor).toMatchObject({ winner: nfd, coWinners: [nfc] });
    expect(stats.people.map((p) => p.name).slice(0, 2)).toEqual([nfd, nfc]);
    // A ordem não depende da ordem das mensagens.
    const swapped = statsFromMessages(
      script([...repeat(5, nfd, { kind: 'audio' }), ...repeat(5, nfc, { kind: 'audio' }), ['Ana'], ['Ana']]),
      { isGroup: true },
    );
    expect(swapped.people.map((p) => p.name).slice(0, 2)).toEqual([nfd, nfc]);
  });

  it('vizinho do item 13: com mais mensagens, NFC vence mesmo vindo depois nas unidades de código', () => {
    const nfc = 'José'.normalize('NFC');
    const nfd = 'José'.normalize('NFD');
    const stats = statsFromMessages(
      script([...repeat(5, nfc, { kind: 'audio' }), ['Ana'], ...repeat(5, nfd, { kind: 'audio' }), [nfc]]),
      { isGroup: true },
    );
    expect(stats.people[0]?.name).toBe(nfc);
    expect(buildReport(stats).trophies.find((t) => t.id === 'locutor')).toMatchObject({
      winner: nfc,
      coWinners: [nfd],
    });
  });
});

describe('casos de borda', () => {
  it('todos com 0 numa métrica: o troféu some', () => {
    const stats = randomStats({
      seed: 11,
      people: 8,
      messages: 400,
      isGroup: true,
      disabledKinds: ['audio', 'sticker', 'deleted'],
    });
    expect(stats.totals.audios).toBe(0);
    const ids = idsOf(buildReport(stats));
    expect(ids).not.toContain('locutor');
    expect(ids).not.toContain('figurinha');
    expect(ids).not.toContain('apagador');
  });

  it('valor abaixo do mínimo: o troféu some', () => {
    // Uma pessoa com 1 áudio e o resto com 0: 1 < mínimo de 3.
    const stats = statsFromMessages(script([['Ana', { kind: 'audio' }], ['Bia'], ['Caio'], ['Ana']]), {
      isGroup: true,
    });
    expect(idsOf(buildReport(stats))).not.toContain('locutor');
  });

  it('empate triplo: vencedor pelo desempate documentado e coWinners na ordem canônica', () => {
    // Ana, Bia e Caio: 4 áudios cada; Ana tem mais mensagens, Bia e Caio empatam e vão por nome.
    const stats = statsFromMessages(
      script([
        ...repeat(4, 'Caio', { kind: 'audio' }),
        ...repeat(4, 'Bia', { kind: 'audio' }),
        ...repeat(4, 'Ana', { kind: 'audio' }),
        ['Ana'],
        ['Duda'],
        ['Duda'],
        ['Edu', { kind: 'audio' }],
      ]),
      { isGroup: true },
    );
    const report = buildReport(stats);
    expectValid(report);
    const locutor = report.trophies.find((t) => t.id === 'locutor');
    expect(locutor).toMatchObject({ winner: 'Ana', coWinners: ['Bia', 'Caio'], value: 4 });
    for (const name of ['Ana', 'Bia', 'Caio']) {
      expect(report.profiles.find((p) => p.name === name)?.trophyIds).toContain('locutor');
    }
  });

  it('todo mundo empatado: ninguém se destacou, o troféu some', () => {
    const stats = statsFromMessages(
      script([
        ...repeat(3, 'Ana', { kind: 'audio' }),
        ...repeat(3, 'Bia', { kind: 'audio' }),
        ...repeat(3, 'Caio', { kind: 'audio' }),
      ]),
      { isGroup: true },
    );
    const ids = idsOf(buildReport(stats));
    expect(ids).not.toContain('locutor');
    expect(ids).not.toContain('tagarela');
  });

  it(`empate com mais de ${MAX_SHARED_WINNERS} pessoas: o troféu some`, () => {
    const names = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'];
    const stats = statsFromMessages(
      script([...names.flatMap((n) => repeat(3, n, { kind: 'audio' })), ['Zé'], ['Zé'], ['Zé']]),
      { isGroup: true },
    );
    expect(idsOf(buildReport(stats))).not.toContain('locutor');
  });

  it('dupla não recebe troféu só de grupo', () => {
    for (let seed = 100; seed < 120; seed++) {
      const report = buildReport(randomStats({ seed, people: 2, messages: 300, isGroup: false }));
      expectValid(report);
      for (const id of idsOf(report)) expect(groupOnly.has(id), id).toBe(false);
    }
  });

  it('grupo não recebe troféu só de dupla, mesmo com 2 pessoas', () => {
    const report = buildReport(randomStats({ seed: 5, people: 2, messages: 300, isGroup: true }));
    expectValid(report);
    for (const id of idsOf(report)) expect(pairOnly.has(id), id).toBe(false);
  });

  it('dupla com carinho: troféus próprios de dupla', () => {
    const stats = statsFromMessages(
      script([
        ...repeat(6, 'Lia', { love: true, goodMorning: true, emojis: ['❤️', '🥰'] }),
        ...repeat(10, 'Téo'),
        ...repeat(2, 'Lia'),
      ]),
      { isGroup: false },
    );
    const report = buildReport(stats);
    expectValid(report);
    const won = report.trophies.filter((t) => t.winner === 'Lia').map((t) => t.id);
    expect(won).toEqual(expect.arrayContaining(['carinho', 'bom-dia']));
    // Empate de pontuação com "Artista do Emoji" (2,25 × 2,25): o arquétipo da dupla ganha o desempate (T4).
    expect(report.profiles.find((p) => p.name === 'Lia')?.archetype.id).toBe('coracao');
  });

  it('50 pessoas', () => {
    const stats = randomStats({ seed: 50, people: 50, messages: 3000, isGroup: true });
    expect(stats.people).toHaveLength(50);
    const report = buildReport(stats);
    expectValid(report);
    expect(report.profiles).toHaveLength(50);
    expect(new Set(report.profiles.map((p) => p.archetype.id)).size).toBeGreaterThanOrEqual(6);
  });

  it('topWords vazio em todo lugar: sem destaque de palavra, sem buraco', () => {
    const stats = randomStats({ seed: 3, people: 6, messages: 300, isGroup: true, noWords: true });
    expect(stats.topWords).toEqual([]);
    expect(stats.people.every((p) => p.topWords.length === 0)).toBe(true);
    const report = buildReport(stats);
    expectValid(report);
    for (const p of report.profiles) {
      expect(p.highlights.map((h) => h.label)).not.toContain(FAVORITE_WORD_LABEL);
      for (const h of p.highlights) expect(h.value.trim()).not.toBe('');
    }
  });

  it('medianReplyMinutes null para todos: sem troféus/destaques de resposta', () => {
    const stats = randomStats({ seed: 9, people: 5, messages: 100, isGroup: true, noReplies: true });
    expect(stats.people.every((p) => p.medianReplyMinutes === null)).toBe(true);
    const report = buildReport(stats);
    expectValid(report);
    expect(idsOf(report)).not.toContain('relampago');
    expect(idsOf(report)).not.toContain('sem-pressa');
    for (const p of report.profiles) {
      expect(p.highlights.map((h) => h.label)).not.toContain('Tempo de resposta');
      expect(p.archetype.id).not.toBe('ligeiro');
    }
  });

  it('medianReplyMinutes 0 (mesmo minuto) é válido e vira "menos de 1 min"', () => {
    const stats = statsFromMessages(
      [
        ...Array.from({ length: 6 }, (_, i) => msg('Ana', T0 + i * HOUR)),
        ...Array.from({ length: 6 }, (_, i) => msg('Bia', T0 + i * HOUR)),
        ...Array.from({ length: 6 }, (_, i) => msg('Caio', T0 + i * HOUR + 20 * MIN)),
      ],
      { isGroup: true },
    );
    expect(checkChatStats(stats)).toEqual([]);
    const report = buildReport(stats);
    expectValid(report);
    const relampago = report.trophies.find((t) => t.id === 'relampago');
    expect(relampago?.valueLabel).toBe('menos de 1 min para responder (mediana)');
  });
});

describe('valueLabel e frases', () => {
  it('formata em pt-BR com Intl (milhar com ponto, data em UTC)', () => {
    const report = buildReport(reportGrupo.stats);
    const tagarela = report.trophies.find((t) => t.id === 'tagarela');
    expect(tagarela?.valueLabel).toMatch(/^\d{1,3}(\.\d{3})* mensagens$/);
    const stats = statsFromMessages(
      [
        msg('Ana', Date.UTC(2023, 0, 1, 0, 30)),
        msg('Bia', Date.UTC(2023, 0, 1, 0, 40)),
        msg('Caio', Date.UTC(2023, 0, 1, 0, 50)),
      ],
      { isGroup: true },
    );
    const abre = buildReport(stats).trophies.find((t) => t.id === 'abre-alas');
    // 00h30 de 1º/jan em horário de parede: em fuso negativo, sem timeZone: 'UTC' viraria 31/dez.
    expect(abre?.valueLabel).toBe('desde 1 de janeiro de 2023');
  });

  it('frase muda com os números (faixas)', () => {
    const few = statsFromMessages(script([...repeat(4, 'Ana', { kind: 'audio' }), ['Bia'], ['Bia']]), {
      isGroup: true,
    });
    const many = statsFromMessages(script([...repeat(150, 'Ana', { kind: 'audio' }), ['Bia'], ['Bia']]), {
      isGroup: true,
    });
    const phrase = (s: ChatStats) => buildReport(s).trophies.find((t) => t.id === 'locutor')?.phrase;
    expect(phrase(few)).toBeTruthy();
    expect(phrase(many)).toContain('150');
    expect(phrase(few)).not.toBe(phrase(many));
  });
});

describe('privacidade (D1)', () => {
  it('nenhuma palavra das mensagens aparece em troféus nem em arquétipos', () => {
    for (let seed = 200; seed < 230; seed++) {
      const isGroup = seed % 3 !== 0;
      const stats = randomStats({ seed, people: isGroup ? 3 + (seed % 20) : 2, messages: 400, isGroup });
      // Toda palavra gerada começa com "qzx"; a sentinela está em todos os topWords.
      expect(stats.topWords[0]?.key).toBe('qzxsentinela');
      const report = buildReport(stats);
      expect(JSON.stringify(report.trophies)).not.toContain('qzx');
      expect(JSON.stringify(report.profiles.map((p) => p.archetype))).not.toContain('qzx');
      // Nos perfis, a palavra só pode aparecer no destaque de palavra favorita (que fica fora do link).
      for (const p of report.profiles) {
        for (const h of p.highlights) {
          if (h.label !== FAVORITE_WORD_LABEL) expect(h.value).not.toContain('qzx');
        }
      }
    }
  });

  it('perfis recalculados com topWords vazio (como o link fará) não têm palavras', () => {
    const stats = randomStats({ seed: 42, people: 10, messages: 500, isGroup: true });
    const trophies = computeTrophies(stats);
    const scrubbed: ChatStats = {
      ...stats,
      topWords: [],
      people: stats.people.map((p) => ({ ...p, topWords: [] })),
    };
    expect(computeTrophies(scrubbed)).toEqual(trophies);
    const profiles = computeProfiles(scrubbed, trophies);
    expect(JSON.stringify(profiles)).not.toContain('qzx');
    expect(checkReport({ stats: scrubbed, trophies, profiles })).toEqual([]);
  });
});
