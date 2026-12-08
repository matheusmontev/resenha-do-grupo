/**
 * Ciclo 2 do PR #5: um teste do caso corrigido e outro do caso válido vizinho para cada item da
 * consolidação do ciclo 1 (decisões T1–T6). Os itens 7 e 14 também estão cobertos em `testador.test.ts`
 * (fronteiras exatas de 1,5×, empate de 5 e mínimo do textão).
 */
import { describe, expect, it } from 'vitest';
import type { ChatStats, Report } from '../types.ts';
import { ARCHETYPES, meetsMin } from './archetypes.ts';
import { TROPHIES } from './catalog.ts';
import { formatPercent, pluralDecimal } from './format.ts';
import { buildReport, computeTrophies } from './index.ts';
import { msg, statsFromMessages, type FakeMessage } from './test-helpers.ts';

const MIN = 60_000;
const T0 = Date.UTC(2024, 2, 4, 10, 0);

function script(entries: [author: string, extra?: Partial<FakeMessage>][]): FakeMessage[] {
  return entries.map(([author, extra], i) => msg(author, T0 + i * 10 * MIN, extra));
}
const repeat = (n: number, author: string, extra?: Partial<FakeMessage>) =>
  Array.from({ length: n }, () => [author, extra] as [string, Partial<FakeMessage> | undefined]);
const words = (n: number) => Array.from({ length: n }, () => 'qzxpalavra');

const trophy = (stats: ChatStats, id: string) => computeTrophies(stats).find((t) => t.id === id);
const archetype = (report: Report, name: string) =>
  report.profiles.find((p) => p.name === name)?.archetype.id;
const group = (msgs: FakeMessage[]) => statsFromMessages(msgs, { isGroup: true });
const pair = (msgs: FakeMessage[]) => statsFromMessages(msgs, { isGroup: false });

describe('item 1 — Ímã de Respostas só com replyPairs completa (T1)', () => {
  const names = ['Bia', 'Zeca', ...Array.from({ length: 10 }, (_, i) => `P${i + 1}`)];
  const base = group(script(names.flatMap((n) => repeat(3, n))));
  /** Bia recebe 41 (21 + 20); 18 pares de 10 entre P1..P10. Os 5 pares de 9 que dariam 45 ao Zeca ficaram fora. */
  const pairs: ChatStats['replyPairs'] = [
    { from: 'P1', to: 'Bia', count: 21 },
    { from: 'P2', to: 'Bia', count: 20 },
  ];
  for (let i = 1; pairs.length < 20; i++) {
    const from = `P${(i % 10) + 1}`;
    const to = `P${((i + 3) % 10) + 1}`;
    pairs.push({ from, to, count: 10 });
  }
  const withPairs = (list: ChatStats['replyPairs']): ChatStats => ({ ...base, replyPairs: list });

  it('com 20 pares (lista cortada no top 20) o troféu fica de fora', () => {
    expect(pairs).toHaveLength(20);
    expect(trophy(withPairs(pairs), 'ima')).toBeUndefined();
  });

  it('vizinho: com 19 pares (lista completa) o troféu sai para quem mais recebeu', () => {
    expect(trophy(withPairs(pairs.slice(0, 19)), 'ima')).toMatchObject({ winner: 'Bia', value: 41 });
  });
});

describe('item 2 — "Carinho em Emoji" saiu (T1)', () => {
  it('nenhum troféu usa topEmojis: corações fora do top 5 não mudam nada', () => {
    expect(TROPHIES.map((t) => t.id)).not.toContain('emoji-carinho');
    const msgs = [...repeat(8, 'Ana', { emojis: ['❤️'] }), ...repeat(10, 'Bia', { emojis: ['🥰'] })] as [
      string,
      Partial<FakeMessage>,
    ][];
    expect(computeTrophies(pair(script(msgs))).map((t) => t.id)).not.toContain('emoji-carinho');
  });

  it('vizinho: carinho de dupla continua com dado completo (pair.loveWords)', () => {
    const stats = pair(script([...repeat(4, 'Ana', { love: true }), ...repeat(6, 'Bia')]));
    expect(trophy(stats, 'carinho')).toMatchObject({ winner: 'Ana', value: 4 });
  });
});

describe('item 3 — médias de escrita contam só mensagens de texto', () => {
  it('Prosa Longa: 19 áudios + 1 texto de 60 palavras não concorre', () => {
    const stats = group(
      script([
        ...repeat(19, 'Ana', { kind: 'audio' }),
        ['Ana', { words: words(60) }],
        ...repeat(20, 'Bia', { words: words(10) }),
        ...repeat(20, 'Caio', { words: words(3) }),
      ]),
    );
    expect(trophy(stats, 'prosa')).toMatchObject({ winner: 'Bia', value: 10 });
  });

  it('vizinho: 20 textos de 60 palavras concorrem e ganham', () => {
    const stats = group(
      script([
        ...repeat(20, 'Ana', { words: words(60) }),
        ...repeat(20, 'Bia', { words: words(10) }),
        ...repeat(20, 'Caio', { words: words(3) }),
      ]),
    );
    expect(trophy(stats, 'prosa')).toMatchObject({ winner: 'Ana', value: 60 });
  });

  it('Mente Filosófica: 9 áudios + 1 texto não concorre; 10 textos sim', () => {
    const make = (audios: number) =>
      buildReport(
        pair(
          script([
            ...repeat(audios, 'Ana', { kind: 'audio' }),
            ...repeat(10 - audios, 'Ana', { words: words(60) }),
            ...repeat(10, 'Bia', { words: words(2) }),
          ]),
        ),
      );
    expect(archetype(make(9), 'Ana')).not.toBe('filosofia');
    expect(archetype(make(0), 'Ana')).toBe('filosofia');
  });
});

describe('item 4 — "Coração Mole" com o mesmo mínimo dos outros (T4)', () => {
  it('taxa de carinho igual à média não vale; detetive (1,43×) prevalece', () => {
    const report = buildReport(
      pair(
        script([
          ...repeat(3, 'Ana', { love: true }),
          ...repeat(5, 'Ana', { question: true }),
          ...repeat(2, 'Ana'),
          ...repeat(3, 'Bia', { love: true }),
          ...repeat(2, 'Bia', { question: true }),
          ...repeat(5, 'Bia'),
        ]),
      ),
    );
    expect(report.profiles.map((p) => p.archetype.id)).not.toContain('coracao');
    expect(archetype(report, 'Ana')).toBe('detetive');
  });

  it('vizinho: carinho 2× a média vale', () => {
    const report = buildReport(
      pair(script([...repeat(3, 'Ana', { love: true }), ...repeat(7, 'Ana'), ...repeat(10, 'Bia')])),
    );
    expect(archetype(report, 'Ana')).toBe('coracao');
  });
});

describe('item 5 — valor inválido tira só aquela pessoa (T2)', () => {
  const base = group(
    script([
      ...repeat(30, 'Ana', { kind: 'audio' }),
      ...repeat(10, 'Ana'),
      ...repeat(4, 'Bia', { kind: 'audio' }),
      ...repeat(36, 'Bia'),
      ...repeat(4, 'Caio', { kind: 'audio' }),
      ...repeat(36, 'Caio'),
    ]),
  );
  const mutate = (fn: (s: ChatStats) => void): ChatStats => {
    const s = structuredClone(base);
    fn(s);
    return s;
  };
  const byName = (s: ChatStats, name: string) => s.people.find((p) => p.name === name)!;

  it('áudio NaN na Bia não muda o arquétipo nem o troféu da Ana', () => {
    const stats = mutate((s) => (byName(s, 'Bia').media.audio = Number.NaN));
    const report = buildReport(stats);
    expect(archetype(report, 'Ana')).toBe('microfone');
    expect(trophy(stats, 'locutor')).toMatchObject({ winner: 'Ana', value: 30 });
  });

  it('vizinho: com dados válidos o resultado da Ana é o mesmo', () => {
    expect(archetype(buildReport(base), 'Ana')).toBe('microfone');
    expect(trophy(base, 'locutor')).toMatchObject({ winner: 'Ana', value: 30 });
  });

  it('conversationStarts NaN na Bia não rebaixa a frase do Fim do Silêncio', () => {
    const set = (bia: number) =>
      mutate((s) => {
        byName(s, 'Ana').conversationStarts = 10;
        byName(s, 'Bia').conversationStarts = bia;
        byName(s, 'Caio').conversationStarts = 1;
      });
    // Ciclo 3 (item 4): a Bia inválida sai da disputa, então a proporção usa só Ana e Caio
    // (10 ÷ 11 × 2 ≈ 1,82 → frase do meio). O NaN não derruba a frase para o nível mais leve.
    const broken = trophy(set(Number.NaN), 'puxa-assunto');
    expect(broken?.winner).toBe('Ana');
    expect(broken?.phrase).toContain('O silêncio nunca dura muito');
    // Vizinho: Bia válida com 0 entra na disputa (10 ÷ 11 × 3 ≈ 2,73 → frase mais forte).
    const valid = trophy(set(0), 'puxa-assunto');
    expect(valid?.phrase).toContain('Quase todo recomeço');
  });

  it('messages = Infinity numa pessoa não deixa todo mundo "Modo Invisível"', () => {
    const big = group(script(['Ana', 'Bia', 'Caio', 'Duda'].flatMap((n) => repeat(20, n))));
    const stats = structuredClone(big);
    stats.people[0]!.messages = Number.POSITIVE_INFINITY;
    const ids = buildReport(stats).profiles.map((p) => p.archetype.id);
    expect(ids.filter((id) => id === 'invisivel')).toHaveLength(0);
    expect(buildReport(big).profiles.map((p) => p.archetype.id)).not.toContain('invisivel');
  });

  it('mediana negativa não concorre; vizinho: mediana 0 concorre', () => {
    const set = (ana: number) =>
      mutate((s) => {
        byName(s, 'Ana').medianReplyMinutes = ana;
        byName(s, 'Bia').medianReplyMinutes = 4;
        byName(s, 'Caio').medianReplyMinutes = 9;
      });
    expect(trophy(set(-5), 'relampago')).toMatchObject({ winner: 'Bia', value: 4 });
    expect(trophy(set(0), 'relampago')).toMatchObject({ winner: 'Ana', value: 0 });
  });
});

describe('item 6 — Abre-Alas com data fora da faixa do Date (T2)', () => {
  const make = (first: number) => {
    const stats = group(script([['Ana'], ['Bia'], ['Caio']]));
    stats.people.find((p) => p.name === 'Ana')!.firstMessageAt = first;
    return stats;
  };

  it('-1e17 não lança e a pessoa sai da disputa', () => {
    expect(() => buildReport(make(-1e17))).not.toThrow();
    expect(trophy(make(-1e17), 'abre-alas')).toMatchObject({ winner: 'Bia' });
  });

  it('vizinho: data válida antes de 1970 (negativa) concorre e é formatada', () => {
    const ts = Date.UTC(1965, 5, 15);
    expect(trophy(make(ts), 'abre-alas')).toMatchObject({
      winner: 'Ana',
      valueLabel: 'desde 15 de junho de 1965',
    });
  });
});

describe('item 7 — limite exato de 1,5× (T3)', () => {
  it('o ruído de 0,6 ÷ 0,4 não tira o 1,5 (tolerância relativa de 1e-9)', () => {
    expect(0.6 / 0.4).toBeLessThan(1.5);
    expect(meetsMin(0.6 / 0.4, 1.5)).toBe(true);
  });

  it('vizinho: 1,499 continua abaixo de 1,5', () => {
    expect(meetsMin(1.499, 1.5)).toBe(false);
  });
});

/** Títulos de um site parecido, só para conferir que não copiamos (decisão T6). */
const OTHER_SITE_TITLES = [
  'Não Para de Falar',
  'Fantasma',
  'Coruja',
  'Acorda Primeiro',
  'Central de Mídia',
  'Manda Link',
  'Edita Depois de Enviar',
  'Apaga as Provas',
  'Puxa Assunto',
  'Dá a Última Palavra',
  'Monólogo',
  'Escreve Textão',
  'Direto ao Ponto',
  'Máquina do KKKK',
  'Marca Todo Mundo',
  'Celebridade',
  'Berrante',
  'Pergunta Tudo',
  'Fala por Emoji',
  'Nunca Falta',
];

const norm = (s: string) =>
  ` ${s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
/** Igual, ou um título contém o outro como sequência de palavras inteiras. */
const tooSimilar = (a: string, b: string) => norm(a).includes(norm(b)) || norm(b).includes(norm(a));

describe('item 8 — títulos originais (T6)', () => {
  const ours = [...TROPHIES.map((t) => t.title), ...Object.values(ARCHETYPES).map((a) => a.title)];

  it('nenhum título igual ou contido em título de outro site', () => {
    for (const title of ours) {
      for (const other of OTHER_SITE_TITLES)
        expect(tooSimilar(title, other), `${title} × ${other}`).toBe(false);
    }
  });

  it('vizinho: o verificador pega os títulos antigos e mantém os ids', () => {
    for (const old of [
      'Pergunta Tudo',
      'Direto ao Ponto',
      'Puxa-Assunto',
      'Fantasma do Grupo',
      'Coruja da Madrugada',
      'Monólogo Sem Intervalo',
    ]) {
      expect(
        OTHER_SITE_TITLES.some((o) => tooSimilar(old, o)),
        old,
      ).toBe(true);
    }
    const ids = TROPHIES.map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(['curioso', 'direto-ao-ponto', 'puxa-assunto', 'fantasma']));
  });
});

const GROUP_WORDS = { o: 'o grupo', O: 'O grupo', no: 'no grupo', do: 'do grupo' };
const PAIR_WORDS = { o: 'a conversa', O: 'A conversa', no: 'na conversa', do: 'da conversa' };

describe('item 9 — concordância e plural pelo número exibido (T5)', () => {
  it('na dupla, nenhuma frase concorda "a conversa" com masculino', () => {
    for (const def of TROPHIES.filter((t) => t.scope !== 'grupo')) {
      for (const phrase of def.phrases) {
        expect(phrase({ words: PAIR_WORDS, value: 150 }), def.id).not.toMatch(
          /conversa (parado|inteiro|vazio|todo|calado)\b/,
        );
      }
    }
  });

  it('vizinho: no grupo, "o grupo inteiro" continua certo', () => {
    const ima = TROPHIES.find((t) => t.id === 'ima')!;
    expect(ima.phrases[1]({ words: GROUP_WORDS, value: 10 })).toContain('o grupo inteiro');
  });

  it('singular quando o número exibido é 1 (inclusive 1,04); plural com 1,5 e 0', () => {
    expect(pluralDecimal(1, 'palavra', 'palavras')).toBe('1 palavra');
    expect(pluralDecimal(1.04, 'palavra', 'palavras')).toBe('1 palavra');
    expect(pluralDecimal(1.5, 'palavra', 'palavras')).toBe('1,5 palavras');
    expect(pluralDecimal(0, 'palavra', 'palavras')).toBe('0 palavras');
  });
});

describe('item 10 — sem gênero marcado (T5)', () => {
  const texts = [
    ...TROPHIES.flatMap((t) => [
      t.title,
      ...t.phrases.flatMap((p) => [
        p({ words: GROUP_WORDS, value: 150 }),
        p({ words: PAIR_WORDS, value: 150 }),
      ]),
    ]),
    ...Object.values(ARCHETYPES).flatMap((a) => [a.title, a.description]),
  ];

  it('nenhuma das formas masculinas apontadas', () => {
    const masculine =
      /\b(dono|Apagador|Editor|Autor|Galo|Curador|Curadora|Filósofo|Locutor|Sumido|Fotógrafo|Fotógrafa)\b/;
    for (const text of texts) expect(text).not.toMatch(masculine);
  });

  it('vizinho: as formas neutras novas estão no catálogo', () => {
    const titles = TROPHIES.map((t) => t.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        'Arquivo Secreto',
        'Revisão Final',
        'Mensagem com Capítulos',
        'Turno da Manhã',
      ]),
    );
    expect(texts.join('\n')).toContain('A madrugada tem companhia fixa');
  });
});

describe('item 11 — Modo Telegrama aceita média 0 (textos só com emoji)', () => {
  it('20 textos só com emoji (média 0) vencem a média 3', () => {
    const stats = group(
      script([
        ...repeat(20, 'Ana', { words: [], emojis: ['👍'] }),
        ...repeat(20, 'Bia', { words: words(3) }),
        ...repeat(20, 'Caio', { words: words(10) }),
      ]),
    );
    expect(trophy(stats, 'direto-ao-ponto')).toMatchObject({
      winner: 'Ana',
      value: 0,
      valueLabel: '0 palavras por mensagem (média)',
    });
  });

  it('vizinho: com 19 textos não concorre, e a média 3 vence', () => {
    const stats = group(
      script([
        ...repeat(19, 'Ana', { words: [], emojis: ['👍'] }),
        ...repeat(20, 'Bia', { words: words(3) }),
        ...repeat(20, 'Caio', { words: words(10) }),
      ]),
    );
    expect(trophy(stats, 'direto-ao-ponto')).toMatchObject({ winner: 'Bia', value: 3 });
  });
});

describe('item 12 — "Risadas" nunca mostra 0% para quem riu', () => {
  const laughs = (n: number) => {
    const stats = group(
      script([...repeat(n, 'Ana', { laugh: true }), ...repeat(300 - n, 'Ana'), ['Bia'], ['Caio']]),
    );
    return buildReport(stats)
      .profiles.find((p) => p.name === 'Ana')
      ?.highlights.find((h) => h.label === 'Risadas')?.value;
  };

  it('1 risada em 300 mensagens: "menos de 1% das mensagens"', () => {
    expect(laughs(1)).toBe('menos de 1% das mensagens');
    expect(formatPercent(0.004)).toBe('menos de 1%');
  });

  it('vizinho: 3 em 300 vira "1% das mensagens"; 0 risadas omite o destaque', () => {
    expect(laughs(3)).toBe('1% das mensagens');
    expect(laughs(0)).toBeUndefined();
  });
});
