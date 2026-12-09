import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkReport } from '../core/invariants.ts';
import { PARSE_ERROR_MESSAGES, ParseError, type ParseErrorCode } from '../core/parser/index.ts';
import { computeStats } from '../core/stats/index.ts';
import type * as StatsModule from '../core/stats/index.ts';
import { DeliveryFailure, handleRequest } from './handler.ts';
import { isDenseList, isReportShape } from './reportShape.ts';
import { reportDupla, reportGrupo } from '../mocks/index.ts';
import type { Report } from '../core/types.ts';
import { generateLargeChat } from '../../tests/fixtures/conversa-grande.ts';
import { LATIN1_WARNING, READ_CHUNK_BYTES } from '../core/parser/read.ts';
import {
  processExport,
  progressReporter,
  sanitizeWarnings,
  toProcessError,
  type ProgressUpdate,
} from './pipeline.ts';
import {
  MAX_FILE_BYTES,
  MAX_WARNING_LENGTH,
  MAX_WARNINGS,
  PROCESS_ERROR_MESSAGES,
  PROCESSING_STAGES,
  STAGE_RANGES,
  readWorkerResponse,
  type WorkerFile,
  type WorkerResponse,
} from './protocol.ts';
import { FIXTURES, namedBlob, spyOnNetwork, zipBytes } from './test-helpers.ts';
import lixoNoInicio from '../../tests/fixtures/lixo-no-inicio.txt?raw';

// `computeStats` real, mas espionável (um teste simula erro do motor de estatísticas).
vi.mock('../core/stats/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof StatsModule>();
  return { ...actual, computeStats: vi.fn(actual.computeStats) };
});

/** Corrompe um relatório de teste por fora dos tipos (campo apagado ou com valor de outro tipo). */
const del = (target: object, key: string) => Reflect.deleteProperty(target, key);
const set = (target: object, key: string, value: unknown) => Reflect.set(target, key, value);

afterEach(() => {
  vi.restoreAllMocks();
});

async function run(file: WorkerFile) {
  const updates: ProgressUpdate[] = [];
  const { report, warnings } = await processExport(file, { onProgress: (u) => updates.push(u) });
  return { report, warnings, updates };
}

async function failure(file: WorkerFile, options: Parameters<typeof processExport>[1] = {}) {
  return processExport(file, options).then(
    () => {
      throw new Error('esperava erro');
    },
    (error: unknown) => toProcessError(error),
  );
}

function expectGoodProgress(updates: ProgressUpdate[]) {
  expect(updates[0]).toEqual({ stage: 'reading', percent: 0 });
  expect(updates.at(-1)).toEqual({ stage: 'trophies', percent: 99 });
  expect(updates.every((u) => u.percent <= 99)).toBe(true);
  for (let i = 1; i < updates.length; i++) {
    const prev = updates[i - 1]!;
    const cur = updates[i]!;
    expect(cur.percent).toBeGreaterThanOrEqual(prev.percent);
    expect(PROCESSING_STAGES.indexOf(cur.stage)).toBeGreaterThanOrEqual(
      PROCESSING_STAGES.indexOf(prev.stage),
    );
    expect(cur.stage !== prev.stage || cur.percent !== prev.percent).toBe(true);
    expect(Number.isInteger(cur.percent)).toBe(true);
  }
  // Passa por todas as etapas, na ordem.
  expect([...new Set(updates.map((u) => u.stage))]).toEqual([...PROCESSING_STAGES]);
}

describe('processExport: conversas válidas', () => {
  it.each([
    ['android-grupo.txt', FIXTURES.androidGrupo, true],
    ['iphone-grupo.txt', FIXTURES.iphoneGrupo, true],
    ['dupla-android.txt', FIXTURES.duplaAndroid, false],
    ['dupla-iphone.txt', FIXTURES.duplaIphone, false],
  ] as const)('%s → relatório coerente, progresso 0 → 99', async (name, text, isGroup) => {
    const { report, updates } = await run(namedBlob([text], name));
    expect(checkReport(report)).toEqual([]);
    expect(report.stats.isGroup).toBe(isGroup);
    expect(report.profiles.map((p) => p.name)).toEqual(report.stats.people.map((p) => p.name));
    expectGoodProgress(updates);
  });

  it('lê o .zip do iPhone (_chat.txt) e usa o nome do zip para o título', async () => {
    const bytes = await zipBytes({ '_chat.txt': FIXTURES.iphoneGrupo });
    const { report } = await run(namedBlob([bytes.slice().buffer], 'WhatsApp Chat - Vôlei de Quinta.zip'));
    expect(checkReport(report)).toEqual([]);
    expect(report.stats.title).toBeTruthy();
  });

  it('o relatório sobrevive ao structuredClone (é o que o postMessage faz)', async () => {
    const { report } = await run(namedBlob([FIXTURES.androidGrupo], 'conversa.txt'));
    expect(structuredClone(report)).toEqual(report);
  });

  it('zip grande com mídia: a leitura dos bytes manda progresso a cada bloco (mantém o watchdog vivo)', async () => {
    // ~3 blocos de leitura: o .txt e uma "foto" de bytes aleatórios (não comprime).
    const photo = new Uint8Array(READ_CHUNK_BYTES * 2 + 1000).map(() => Math.floor(Math.random() * 256));
    const bytes = await zipBytes({
      'Conversa do WhatsApp com Grupo.txt': FIXTURES.androidGrupo,
      'IMG-1.jpg': photo,
    });
    const { updates } = await run(namedBlob([bytes.slice().buffer], 'exportacao.zip'));
    const reading = updates.filter((u) => u.stage === 'reading').map((u) => u.percent);
    expect(reading.length).toBeGreaterThanOrEqual(3);
    expect(reading.every((p) => p >= 0 && p <= 15)).toBe(true);
  });

  it('funciona sem onProgress', async () => {
    const { report } = await processExport(namedBlob([FIXTURES.duplaAndroid], 'dupla.txt'));
    expect(checkReport(report)).toEqual([]);
  });
});

describe('processExport: erros claros, com o código do parser', () => {
  const cases: [string, () => Promise<WorkerFile>, ParseErrorCode][] = [
    ['arquivo vazio', async () => namedBlob([], 'vazia.txt'), 'empty'],
    ['só espaços e quebras de linha', async () => namedBlob(['  \n\n \r\n'], 'branco.txt'), 'empty'],
    [
      'texto que não é conversa',
      async () => namedBlob([FIXTURES.naoEConversa], 'notas.txt'),
      'unsupported_format',
    ],
    [
      'exportação em inglês',
      async () => namedBlob([FIXTURES.inglesAndroid], 'chat.txt'),
      'unsupported_language',
    ],
    ['datas mm/dd', async () => namedBlob([FIXTURES.dataMesPrimeiro], 'chat.txt'), 'unsupported_language'],
    ['uma pessoa só', async () => namedBlob([FIXTURES.umaPessoa], 'solo.txt'), 'too_few_participants'],
    [
      'zip sem .txt',
      async () => namedBlob([(await zipBytes({ 'foto.jpg': 'não é texto' })).slice().buffer], 'conversa.zip'),
      'zip_without_txt',
    ],
    ['zip corrompido', async () => namedBlob(['PK\u0003\u0004 lixo'], 'conversa.zip'), 'invalid_zip'],
  ];

  it.each(cases)('%s → %s', async (_label, make, code) => {
    const error = await failure(await make());
    expect(error).toEqual({ code, message: PARSE_ERROR_MESSAGES[code] });
  });

  it('arquivo maior que o limite do Estúdio → too_large (sem ler o conteúdo)', async () => {
    const arrayBuffer = vi.fn(() => Promise.resolve(new ArrayBuffer(0)));
    const huge = { size: MAX_FILE_BYTES + 1, name: 'enorme.zip', arrayBuffer } as unknown as WorkerFile;
    expect(await failure(huge)).toEqual({ code: 'too_large', message: PARSE_ERROR_MESSAGES.too_large });
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it('respeita maxFileBytes', async () => {
    const error = await failure(namedBlob([FIXTURES.androidGrupo], 'c.txt'), { maxFileBytes: 10 });
    expect(error.code).toBe('too_large');
  });

  it('erro do motor de estatísticas vira invalid_chat, sem repassar a mensagem original (pode citar a conversa)', async () => {
    vi.mocked(computeStats).mockImplementationOnce(() => {
      throw new Error('Mensagem 3 sem autor ("segredo da conversa")');
    });
    const error = await failure(namedBlob([FIXTURES.androidGrupo], 'c.txt'));
    expect(error).toEqual({ code: 'invalid_chat', message: PROCESS_ERROR_MESSAGES.invalid_chat });
    expect(error.message).not.toContain('segredo');
  });
});

describe('toProcessError', () => {
  it('erro inesperado → mensagem genérica, sem stack', () => {
    const error = toProcessError(new TypeError('x is undefined\n    at foo (pipeline.ts:1:1)'));
    expect(error).toEqual({ code: 'unexpected', message: PROCESS_ERROR_MESSAGES.unexpected });
  });

  it.each([undefined, null, 'texto', 42])('valor lançado que não é Error (%s) → unexpected', (value) => {
    expect(toProcessError(value).code).toBe('unexpected');
  });

  it('todas as mensagens estão em pt-BR e dizem o que fazer', () => {
    for (const message of [
      ...Object.values(PROCESS_ERROR_MESSAGES),
      ...Object.values(PARSE_ERROR_MESSAGES),
    ]) {
      expect(message.length).toBeGreaterThan(40);
      expect(message).not.toMatch(/\bat \w|Error|undefined/);
    }
  });
});

describe('handleRequest (protocolo do worker)', () => {
  async function collect(request: unknown) {
    const posted: WorkerResponse[] = [];
    await handleRequest(request, (m) => posted.push(m));
    return posted;
  }

  it('responde progress… e depois done, tudo com o jobId do pedido', async () => {
    const posted = await collect({
      type: 'start',
      jobId: 7,
      file: namedBlob([FIXTURES.duplaIphone], 'd.txt'),
    });
    expect(posted.every((m) => m.jobId === 7 && readWorkerResponse(m, 7).kind === 'ok')).toBe(true);
    const last = posted.at(-1);
    expect(last?.type).toBe('done');
    expect(posted.slice(0, -1).every((m) => m.type === 'progress')).toBe(true);
    if (last?.type === 'done') expect(checkReport(last.report)).toEqual([]);
  });

  it('erro → uma única mensagem error no fim', async () => {
    const posted = await collect({ type: 'start', jobId: 3, file: namedBlob([FIXTURES.umaPessoa], 'u.txt') });
    expect(posted.at(-1)).toEqual({
      type: 'error',
      jobId: 3,
      error: { code: 'too_few_participants', message: PARSE_ERROR_MESSAGES.too_few_participants },
    });
    expect(posted.filter((m) => m.type !== 'progress')).toHaveLength(1);
  });

  it.each([
    null,
    'start',
    { type: 'start' },
    { type: 'start', jobId: '1', file: new Blob(['x']) },
    { type: 'start', jobId: 1.5, file: new Blob(['x']) },
  ])('pedido sem jobId reconhecível é ignorado (não há a quem responder): %j', async (request) => {
    expect(await collect(request)).toEqual([]);
  });

  it.each([
    { type: 'start', jobId: 4 },
    { type: 'start', jobId: 4, file: { name: 'x.txt', size: 10 } },
    { type: 'stop', jobId: 4, file: new Blob(['x']) },
  ])('pedido fora do formato COM jobId recebe erro (não fica em silêncio): %j', async (request) => {
    expect(await collect(request)).toEqual([
      { type: 'error', jobId: 4, error: { code: 'unexpected', message: PROCESS_ERROR_MESSAGES.unexpected } },
    ]);
  });

  it('se nem o error puder ser entregue, rejeita com DeliveryFailure (sem o erro original)', async () => {
    const request = { type: 'start', jobId: 1, file: namedBlob([FIXTURES.duplaAndroid], 'd.txt') };
    const result = handleRequest(request, (m) => {
      if (m.type !== 'progress') throw new Error('DataCloneError: segredo');
    });
    await expect(result).rejects.toBeInstanceOf(DeliveryFailure);
    await expect(result).rejects.not.toThrow('segredo');
  });

  it('se o envio do done falhar (ex.: DataCloneError), responde result_undelivered (ciclo 3, achado 3)', async () => {
    const posted: WorkerResponse[] = [];
    await handleRequest(
      { type: 'start', jobId: 1, file: namedBlob([FIXTURES.duplaAndroid], 'd.txt') },
      (m) => {
        if (m.type === 'done') throw new DOMException('não clonável', 'DataCloneError');
        posted.push(m);
      },
    );
    expect(posted.at(-1)).toEqual({
      type: 'error',
      jobId: 1,
      error: { code: 'result_undelivered', message: PROCESS_ERROR_MESSAGES.result_undelivered },
    });
    // O resultado ficou pronto: a mensagem não culpa o arquivo nem manda exportar de novo.
    expect(PROCESS_ERROR_MESSAGES.result_undelivered).not.toMatch(/export/i);
    expect(PROCESS_ERROR_MESSAGES.result_undelivered).toContain('Tentar de novo');
    expect(readWorkerResponse(posted.at(-1), 1).kind).toBe('ok');
  });

  it('falha ao enviar um progress vira progress_undelivered (não pede para exportar de novo)', async () => {
    const posted: WorkerResponse[] = [];
    await handleRequest(
      { type: 'start', jobId: 1, file: namedBlob([FIXTURES.duplaAndroid], 'd.txt') },
      (m) => {
        if (m.type === 'progress') throw new Error('falhou');
        posted.push(m);
      },
    );
    expect(posted).toEqual([
      {
        type: 'error',
        jobId: 1,
        error: { code: 'progress_undelivered', message: PROCESS_ERROR_MESSAGES.progress_undelivered },
      },
    ]);
    expect(PROCESS_ERROR_MESSAGES.progress_undelivered).not.toMatch(/export/i);
  });

  it('se o done e o error de entrega falharem, rejeita com DeliveryFailure', async () => {
    const result = handleRequest(
      { type: 'start', jobId: 1, file: namedBlob([FIXTURES.duplaAndroid], 'd.txt') },
      (m) => {
        if (m.type !== 'progress') throw new Error('falhou');
      },
    );
    await expect(result).rejects.toBeInstanceOf(DeliveryFailure);
  });
});

describe('readWorkerResponse (contrato completo, achados 1–3 do ciclo 2)', () => {
  const good = { type: 'done', jobId: 1, report: reportGrupo, warnings: [] };

  it.each([
    ['progress válido', { type: 'progress', jobId: 1, stage: 'parsing', percent: 10 }, 'ok'],
    [
      'progress com etapa desconhecida',
      { type: 'progress', jobId: 1, stage: 'outra', percent: 10 },
      'invalid',
    ],
    ['progress com NaN', { type: 'progress', jobId: 1, stage: 'parsing', percent: Number.NaN }, 'invalid'],
    ['progress com 0', { type: 'progress', jobId: 1, stage: 'reading', percent: 0 }, 'ok'],
    ['progress com 99', { type: 'progress', jobId: 1, stage: 'trophies', percent: 99 }, 'ok'],
    [
      'progress com 100 (ciclo 3)',
      { type: 'progress', jobId: 1, stage: 'trophies', percent: 100 },
      'invalid',
    ],
    ['progress com 180', { type: 'progress', jobId: 1, stage: 'trophies', percent: 180 }, 'invalid'],
    ['progress negativo', { type: 'progress', jobId: 1, stage: 'reading', percent: -1 }, 'invalid'],
    ['progress fracionário', { type: 'progress', jobId: 1, stage: 'parsing', percent: 10.5 }, 'invalid'],
    ['progress em texto', { type: 'progress', jobId: 1, stage: 'parsing', percent: '50' }, 'invalid'],
    [
      'progress infinito',
      { type: 'progress', jobId: 1, stage: 'parsing', percent: Number.POSITIVE_INFINITY },
      'invalid',
    ],
    ['progress sem percent', { type: 'progress', jobId: 1, stage: 'parsing' }, 'invalid'],
    ['done completo', good, 'ok'],
    ['done com avisos', { ...good, warnings: ['aviso'] }, 'ok'],
    ['done SEM warnings (vale [])', { type: 'done', jobId: 1, report: reportGrupo }, 'ok'],
    ['done com warnings que não são texto', { ...good, warnings: [1] }, 'invalid'],
    ['done com warnings que não é lista', { ...good, warnings: 'aviso' }, 'invalid'],
    // eslint-disable-next-line no-sparse-arrays
    ['done com warnings esparso (ciclo 3)', { ...good, warnings: ['a', , 'b'] }, 'invalid'],
    ['done com warnings só de buracos', { ...good, warnings: new Array(2) }, 'invalid'],
    [
      'error de entrega do resultado',
      { type: 'error', jobId: 1, error: { code: 'result_undelivered', message: 'm' } },
      'ok',
    ],
    ['done sem report', { type: 'done', jobId: 1, warnings: [] }, 'invalid'],
    ['done com report incompleto', { ...good, report: { stats: {} } }, 'invalid'],
    ['error válido', { type: 'error', jobId: 1, error: { code: 'empty', message: 'm' } }, 'ok'],
    [
      'error com código desconhecido',
      { type: 'error', jobId: 1, error: { code: 'xyz', message: 'm' } },
      'invalid',
    ],
    [
      'error com código só da UI',
      { type: 'error', jobId: 1, error: { code: 'worker_timeout', message: 'm' } },
      'invalid',
    ],
    ['error sem mensagem', { type: 'error', jobId: 1, error: { code: 'empty', message: '  ' } }, 'invalid'],
    ['error que não é objeto', { type: 'error', jobId: 1, error: 'm' }, 'invalid'],
    ['tipo desconhecido do job atual', { type: 'outro', jobId: 1 }, 'invalid'],
    ['sem jobId', { type: 'done', report: reportGrupo, warnings: [] }, 'ignore'],
    ['jobId de outro job', { ...good, jobId: 2 }, 'ignore'],
    ['jobId que não é inteiro', { ...good, jobId: '1' }, 'ignore'],
    ['null', null, 'ignore'],
    ['texto', 'done', 'ignore'],
  ] as const)('%s → %s', (_label, value, kind) => {
    expect(readWorkerResponse(value, 1).kind).toBe(kind);
  });

  it('normaliza: warnings ausente → [], avisos limpos e limitados, erro com o texto fixo do código', () => {
    const done = readWorkerResponse({ type: 'done', jobId: 1, report: reportGrupo }, 1);
    expect(done).toEqual({
      kind: 'ok',
      message: { type: 'done', jobId: 1, report: reportGrupo, warnings: [] },
    });
    const many = readWorkerResponse({ ...good, warnings: Array.from({ length: 9 }, (_, i) => ` a${i} `) }, 1);
    expect(many.kind === 'ok' && many.message.type === 'done' && many.message.warnings).toEqual([
      'a0',
      'a1',
      'a2',
      'a3',
      'a4',
    ]);
    const error = readWorkerResponse(
      { type: 'error', jobId: 1, error: { code: 'empty', message: ' m ' } },
      1,
    );
    expect(error.kind === 'ok' && error.message).toEqual({
      type: 'error',
      jobId: 1,
      error: { code: 'empty', message: PARSE_ERROR_MESSAGES.empty },
    });
  });
});

describe('isReportShape', () => {
  it('aceita os relatórios de exemplo e os reais', async () => {
    expect(isReportShape(reportGrupo)).toBe(true);
    expect(isReportShape(reportDupla)).toBe(true);
    const { report } = await run(namedBlob([FIXTURES.androidGrupo], 'a.txt'));
    expect(isReportShape(report)).toBe(true);
    expect(isReportShape(structuredClone(report))).toBe(true);
  });

  const broken: [string, (r: Report) => void][] = [
    [
      // Sem o perfil extra: quem recusa é a regra de 2 pessoas, não a contagem de perfis (Testador, ciclo 2).
      'stats.people com 1 pessoa (e 1 perfil)',
      (r) => {
        r.stats.people.splice(1);
        r.profiles.splice(1);
      },
    ],
    ['pessoa sem byHour de 24', (r) => r.stats.people[0]!.byHour.pop()],
    ['heatmap com linha curta', (r) => r.stats.heatmap[3]!.pop()],
    ['total não finito', (r) => (r.stats.totals.messages = Number.POSITIVE_INFINITY)],
    ['schemaVersion errada', (r) => ((r.stats as { schemaVersion: number }).schemaVersion = 2)],
    ['perfil a menos', (r) => r.profiles.pop()],
    ['perfil fora de ordem', (r) => r.profiles.reverse()],
    ['perfil sem arquétipo', (r) => delete (r.profiles[0] as Partial<Report['profiles'][number]>).archetype],
    [
      'troféu sem frase',
      (r) => r.trophies.length && delete (r.trophies[0] as Partial<Report['trophies'][number]>).phrase,
    ],
    ['trophies que não é lista', (r) => ((r as { trophies: unknown }).trophies = {})],
    ['pair inválido', (r) => ((r.stats as { pair?: unknown }).pair = { starts: [] })],
    [
      'medianReplyMinutes texto',
      (r) => ((r.stats.people[0] as { medianReplyMinutes: unknown }).medianReplyMinutes = '3'),
    ],
  ];

  it.each(broken)('recusa: %s', (_label, breakIt) => {
    const copy = structuredClone(reportGrupo);
    breakIt(copy);
    expect(isReportShape(copy)).toBe(false);
  });

  /**
   * Uma corrupção por checagem de campo (Testador, ciclo 2): cada uma só é recusada pela própria checagem,
   * então remover qualquer checagem faz o teste falhar.
   */
  const fields: [string, (r: Report) => void][] = [
    ['byWeekday da conversa com 6', (r) => r.stats.byWeekday.pop()],
    ['byWeekday da pessoa com 6', (r) => r.stats.people[0]!.byWeekday.pop()],
    [
      'nome vazio (perfil igual)',
      (r) => {
        r.stats.people[0]!.name = '';
        r.profiles[0]!.name = '';
      },
    ],
    ['troféu sem value', (r) => del(r.trophies[0]!, 'value')],
    ['coWinners texto', (r) => set(r.trophies[0]!, 'coWinners', 'Ana')],
    ['coWinners com não-texto', (r) => set(r.trophies[0]!, 'coWinners', [1])],
    ['highlight sem value', (r) => del(r.profiles[0]!.highlights[0]!, 'value')],
    ['trophyIds texto', (r) => set(r.profiles[0]!, 'trophyIds', 'x')],
    ['replyPairs sem count', (r) => del(r.stats.replyPairs[0]!, 'count')],
    ['replyPairs sem from', (r) => del(r.stats.replyPairs[0]!, 'from')],
    ['busiestDay sem date', (r) => del(r.stats.busiestDay, 'date')],
    ['busiestDay sem count', (r) => del(r.stats.busiestDay, 'count')],
    ['longestStreak sem days', (r) => del(r.stats.longestStreak, 'days')],
    ['longestSilence sem hours', (r) => del(r.stats.longestSilence, 'hours')],
    ['range sem days', (r) => del(r.stats.range, 'days')],
    ['isGroup texto', (r) => set(r.stats, 'isGroup', 'sim')],
    ['pessoa sem topWords', (r) => del(r.stats.people[0]!, 'topWords')],
    ['pessoa sem media.audio', (r) => del(r.stats.people[0]!.media, 'audio')],
    ['pessoa com lastMessageAt texto', (r) => set(r.stats.people[0]!, 'lastMessageAt', '1')],
    ['events sem joined', (r) => del(r.stats.events, 'joined')],
    ['title número', (r) => set(r.stats, 'title', 1)],
    ['topEmojis sem count', (r) => del(r.stats.topEmojis[0]!, 'count')],
    ['topEmojis sem key', (r) => del(r.stats.topEmojis[0]!, 'key')],
    ['topWords que não é lista', (r) => set(r.stats, 'topWords', {})],
    ['byMonth com count texto', (r) => set(r.stats.byMonth[0]!, 'count', '3')],
    ['perfil sem trophyIds', (r) => del(r.profiles[0]!, 'trophyIds')],
    ['report sem stats', (r) => del(r, 'stats')],
  ];

  it.each(fields)('recusa (um campo por vez): %s', (_label, breakIt) => {
    const copy = structuredClone(reportGrupo);
    expect(isReportShape(copy)).toBe(true);
    breakIt(copy);
    expect(isReportShape(copy)).toBe(false);
  });

  /**
   * Listas ESPARSAS (QA, ciclo 3): o tamanho está certo, mas falta posição. `every` pula buracos e
   * `structuredClone`/`postMessage` os preservam, então cada índice precisa ser conferido.
   */
  const sparse: [string, (r: Report) => void][] = [
    [
      'stats.people e profiles com buraco',
      (r) => {
        del(r.stats.people, '1');
        del(r.profiles, '1');
      },
    ],
    [
      'stats.people e profiles só com buracos',
      (r) => {
        set(r.stats, 'people', new Array(r.stats.people.length));
        set(r, 'profiles', new Array(r.profiles.length));
      },
    ],
    ['profiles com buraco', (r) => del(r.profiles, '1')],
    ['trophies com buraco', (r) => del(r.trophies, '0')],
    ['trophies só com buracos', (r) => set(r, 'trophies', new Array(r.trophies.length))],
    ['byHour da pessoa só com buracos', (r) => set(r.stats.people[0]!, 'byHour', new Array(24))],
    ['byWeekday da pessoa só com buracos', (r) => set(r.stats.people[0]!, 'byWeekday', new Array(7))],
    ['byWeekday da conversa com buraco', (r) => del(r.stats.byWeekday, '3')],
    ['heatmap só com buracos', (r) => set(r.stats, 'heatmap', new Array(7))],
    ['linha do heatmap só com buracos', (r) => set(r.stats.heatmap, '3', new Array(24))],
    ['linha do heatmap com buraco', (r) => del(r.stats.heatmap[3]!, '12')],
    ['byMonth com buraco', (r) => del(r.stats.byMonth, '0')],
    ['topEmojis com buraco', (r) => del(r.stats.topEmojis, '0')],
    ['topWords com buraco', (r) => del(r.stats.topWords, '0')],
    ['topEmojis da pessoa com buraco', (r) => del(r.stats.people[0]!.topEmojis, '0')],
    ['replyPairs com buraco', (r) => del(r.stats.replyPairs, '0')],
    ['highlights com buraco', (r) => del(r.profiles[0]!.highlights, '0')],
    ['trophyIds com buraco', (r) => del(r.profiles[0]!.trophyIds, '0')],
    ['coWinners só com buracos', (r) => set(r.trophies[0]!, 'coWinners', new Array(1))],
  ];

  it.each(sparse)('recusa lista esparsa: %s', (_label, breakIt) => {
    const copy = structuredClone(reportGrupo);
    expect(isReportShape(copy)).toBe(true);
    breakIt(copy);
    expect(isReportShape(copy)).toBe(false);
    // O buraco sobrevive à cópia estruturada (é o que o postMessage do worker faz).
    expect(isReportShape(structuredClone(copy))).toBe(false);
    expect(readWorkerResponse({ type: 'done', jobId: 1, report: copy, warnings: [] }, 1).kind).toBe(
      'invalid',
    );
  });

  it('isDenseList confere cada índice, inclusive buracos e tamanho fixo', () => {
    const ok = (v: unknown) => typeof v === 'number';
    expect(isDenseList([1, 2, 3], ok)).toBe(true);
    expect(isDenseList([], ok)).toBe(true);
    // eslint-disable-next-line no-sparse-arrays
    expect(isDenseList([1, , 3], ok)).toBe(false);
    expect(isDenseList(new Array(3), () => true)).toBe(false);
    expect(isDenseList([1, 2], ok, 3)).toBe(false);
    expect(isDenseList([1, undefined, 3], ok)).toBe(false);
    expect(isDenseList({ length: 0 }, ok)).toBe(false);
  });

  it.each([null, undefined, 1, 'x', [], {}, { stats: {} }])('recusa %j', (value) => {
    expect(isReportShape(value)).toBe(false);
  });
});

describe('progressReporter (sugestão do Testador: M9/M10)', () => {
  it('nunca diminui e fica dentro da faixa da etapa, mesmo com frações fora de ordem, NaN ou fora de [0, 1]', () => {
    const updates: ProgressUpdate[] = [];
    const report = progressReporter((u) => updates.push(u));
    for (const f of [0.8, 0.3, Number.NaN, -1, 5, 0.5]) report('parsing', f);
    const percents = updates.map((u) => u.percent);
    expect(percents).toEqual([...percents].sort((a, b) => a - b));
    const [start, end] = STAGE_RANGES.parsing;
    expect(percents.every((p) => p >= start && p <= end)).toBe(true);
    expect(percents.at(-1)).toBe(end);
  });

  it('NaN como primeira fração vale o início da etapa (não o fim)', () => {
    const updates: ProgressUpdate[] = [];
    const report = progressReporter((u) => updates.push(u));
    report('parsing', Number.NaN);
    expect(updates).toEqual([{ stage: 'parsing', percent: STAGE_RANGES.parsing[0] }]);
    report('stats', Number.POSITIVE_INFINITY);
    expect(updates.at(-1)).toEqual({ stage: 'stats', percent: STAGE_RANGES.stats[0] });
  });

  it('não repete a mesma etapa e percentual', () => {
    const updates: ProgressUpdate[] = [];
    const report = progressReporter((u) => updates.push(u));
    report('stats', 0);
    report('stats', 0);
    report('stats', 0.001);
    expect(updates).toEqual([{ stage: 'stats', percent: 75 }]);
  });
});

describe('erros do motor de estatísticas (Caçador, ciclo 2)', () => {
  it.each([
    ['TypeError', () => new TypeError("Cannot read properties of undefined (reading 'ts')")],
    ['RangeError', () => new RangeError('Maximum call stack size exceeded')],
  ])('%s do motor é bug, não defeito do arquivo → unexpected', async (_label, make) => {
    vi.mocked(computeStats).mockImplementationOnce(() => {
      throw make();
    });
    expect((await failure(namedBlob([FIXTURES.androidGrupo], 'c.txt'))).code).toBe('unexpected');
  });
});

describe('privacidade: nenhuma requisição de rede durante o processamento', () => {
  it('fetch, XMLHttpRequest, WebSocket, EventSource e sendBeacon não são chamados (sucesso e erro)', async () => {
    const network = spyOnNetwork();
    try {
      const zip = await zipBytes({ '_chat.txt': FIXTURES.iphoneGrupo });
      const files = [
        namedBlob([FIXTURES.androidGrupo], 'a.txt'),
        namedBlob([FIXTURES.duplaIphone], 'b.txt'),
        namedBlob([zip.slice().buffer], 'c.zip'),
        namedBlob([FIXTURES.inglesAndroid], 'd.txt'),
        namedBlob([], 'e.txt'),
      ];
      for (const [jobId, file] of files.entries()) {
        await handleRequest({ type: 'start', jobId, file }, () => {});
      }
      // O espião funciona: uma chamada de verdade seria registrada.
      expect(() => (globalThis.fetch as unknown as () => void)()).toThrow('rede bloqueada');
      expect(network.calls).toEqual(['fetch']);
    } finally {
      network.restore();
    }
  });
});

describe('ciclo 1: avisos da leitura', () => {
  it('linhas ignoradas → aviso no resultado, fora do Report', async () => {
    const { report, warnings } = await run(namedBlob([lixoNoInicio], 'conversa.txt'));
    expect(warnings.some((w) => w.startsWith('Ignoramos'))).toBe(true);
    expect('warnings' in report).toBe(false);
    expect(JSON.stringify(report)).not.toContain('Ignoramos');
  });

  it('arquivo fora de UTF-8 (Windows-1252) → aviso de Latin-1', async () => {
    const text = ['01/03/2026 09:00 - Ana: olá, café?', '01/03/2026 09:01 - Bia: ação e coração', ''].join(
      '\n',
    );
    const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
    const { report, warnings } = await run(namedBlob([bytes], 'latin1.txt'));
    expect(warnings).toContain(LATIN1_WARNING);
    expect(report.stats.people.map((p) => p.name).sort()).toEqual(['Ana', 'Bia']);
  });

  it('conversa sem problemas → nenhum aviso', async () => {
    expect((await run(namedBlob([FIXTURES.duplaAndroid], 'd.txt'))).warnings).toEqual([]);
  });

  it('done leva os avisos', async () => {
    const posted: WorkerResponse[] = [];
    await handleRequest({ type: 'start', jobId: 2, file: namedBlob([lixoNoInicio], 'c.txt') }, (m) =>
      posted.push(m),
    );
    const done = posted.at(-1);
    expect(done?.type).toBe('done');
    if (done?.type === 'done') expect(done.warnings.length).toBeGreaterThan(0);
  });

  it('sanitizeWarnings: tira vazios, repetidos e não-texto, limita quantidade e tamanho', () => {
    expect(sanitizeWarnings(['  a ', 'a', '', '   ', 3, null, 'b'])).toEqual(['a', 'b']);
    expect(sanitizeWarnings(Array.from({ length: 20 }, (_, i) => `aviso ${i}`))).toHaveLength(MAX_WARNINGS);
    const long = sanitizeWarnings(['x'.repeat(1000)])[0] ?? '';
    expect(long).toHaveLength(MAX_WARNING_LENGTH);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('ciclo 1: progresso e erros de arquivo local', () => {
  it('o parser informa progresso intermediário (entre 15 e 75) numa conversa média', async () => {
    const { updates } = await run(namedBlob([generateLargeChat({ messages: 5_000 })], 'media.txt'));
    const parsing = updates.filter((u) => u.stage === 'parsing' && u.percent > 15 && u.percent < 75);
    expect(parsing.length).toBeGreaterThanOrEqual(10);
    expectGoodProgress(updates);
  });

  it('o progresso nunca chega a 100 (o 100 é o done)', async () => {
    const posted: WorkerResponse[] = [];
    await handleRequest({ type: 'start', jobId: 1, file: namedBlob([FIXTURES.androidGrupo], 'a.txt') }, (m) =>
      posted.push(m),
    );
    const percents = posted.flatMap((m) => (m.type === 'progress' ? [m.percent] : []));
    expect(Math.max(...percents)).toBe(99);
    expect(posted.at(-1)?.type).toBe('done');
  });

  it.each(['NotReadableError', 'NotFoundError', 'NotAllowedError', 'SecurityError', 'AbortError'])(
    'arquivo local que o navegador não consegue ler (%s) → file_unreadable',
    async (name) => {
      const arrayBuffer = () => Promise.reject(new DOMException('falhou', name));
      // O leitor lê a assinatura com `file.slice(0, 4).arrayBuffer()`: o recorte falha do mesmo jeito.
      const file = {
        size: 10,
        name: 'conversa.txt',
        arrayBuffer,
        slice: () => ({ arrayBuffer }),
      } as unknown as WorkerFile;
      expect(await failure(file)).toEqual({
        code: 'file_unreadable',
        message: PROCESS_ERROR_MESSAGES.file_unreadable,
      });
    },
  );

  it('a mensagem de file_unreadable pede outra cópia local, não uma nova exportação', () => {
    expect(PROCESS_ERROR_MESSAGES.file_unreadable).toMatch(/Baixe ou copie/);
    expect(PROCESS_ERROR_MESSAGES.file_unreadable).not.toMatch(/Exporte/);
  });

  it('outro erro ao ler os bytes → unexpected', async () => {
    const arrayBuffer = () => Promise.reject(new TypeError('boom'));
    const file = {
      size: 10,
      name: 'conversa.txt',
      arrayBuffer,
      slice: () => ({ arrayBuffer }),
    } as unknown as WorkerFile;
    expect((await failure(file)).code).toBe('unexpected');
  });
});

describe('ciclo 4 (orquestrador)', () => {
  it('toProcessError usa o texto fixo do código, nunca o texto do ParseError', () => {
    expect(toProcessError(new ParseError('empty', 'texto montado em outro lugar'))).toEqual({
      code: 'empty',
      message: PARSE_ERROR_MESSAGES.empty,
    });
  });

  it('isReportShape recusa horário fora da faixa do Date e dupla incoerente', () => {
    const bad = structuredClone(reportGrupo);
    bad.stats.range.start = -8640000000000001;
    expect(isReportShape(bad)).toBe(false);
    const noPair = structuredClone(reportDupla);
    delete noPair.stats.pair;
    expect(isReportShape(noPair)).toBe(false);
    expect(isReportShape(reportDupla)).toBe(true);
    expect(isReportShape(reportGrupo)).toBe(true);
  });
});
