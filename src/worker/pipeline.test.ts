import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkReport } from '../core/invariants.ts';
import { PARSE_ERROR_MESSAGES, type ParseErrorCode } from '../core/parser/index.ts';
import { computeStats } from '../core/stats/index.ts';
import type * as StatsModule from '../core/stats/index.ts';
import { DeliveryFailure, handleRequest } from './handler.ts';
import { isReportShape } from './reportShape.ts';
import { reportDupla, reportGrupo } from '../mocks/index.ts';
import type { Report } from '../core/types.ts';
import { generateLargeChat } from '../../tests/fixtures/conversa-grande.ts';
import { LATIN1_WARNING } from '../core/parser/read.ts';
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

  it('se o envio do done falhar (ex.: DataCloneError), responde error', async () => {
    const posted: WorkerResponse[] = [];
    await handleRequest(
      { type: 'start', jobId: 1, file: namedBlob([FIXTURES.duplaAndroid], 'd.txt') },
      (m) => {
        if (m.type === 'done') throw new Error('DataCloneError');
        posted.push(m);
      },
    );
    expect(posted.at(-1)).toMatchObject({ type: 'error', jobId: 1, error: { code: 'unexpected' } });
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
    ['done completo', good, 'ok'],
    ['done com avisos', { ...good, warnings: ['aviso'] }, 'ok'],
    ['done SEM warnings (vale [])', { type: 'done', jobId: 1, report: reportGrupo }, 'ok'],
    ['done com warnings que não são texto', { ...good, warnings: [1] }, 'invalid'],
    ['done com warnings que não é lista', { ...good, warnings: 'aviso' }, 'invalid'],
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

  it('normaliza: warnings ausente → [], avisos limpos e limitados, mensagem de erro sem espaços', () => {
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
      error: { code: 'empty', message: 'm' },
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
    ['stats.people com 1 pessoa', (r) => r.stats.people.splice(1)],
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
      const file = { size: 10, name: 'conversa.txt', arrayBuffer } as unknown as WorkerFile;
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
    const file = { size: 10, name: 'conversa.txt', arrayBuffer } as unknown as WorkerFile;
    expect((await failure(file)).code).toBe('unexpected');
  });
});
