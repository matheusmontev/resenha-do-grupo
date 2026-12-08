import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkReport } from '../core/invariants.ts';
import { PARSE_ERROR_MESSAGES, type ParseErrorCode } from '../core/parser/index.ts';
import { computeStats } from '../core/stats/index.ts';
import type * as StatsModule from '../core/stats/index.ts';
import { handleRequest } from './handler.ts';
import { generateLargeChat } from '../../tests/fixtures/conversa-grande.ts';
import { LATIN1_WARNING } from '../core/parser/read.ts';
import { processExport, sanitizeWarnings, toProcessError, type ProgressUpdate } from './pipeline.ts';
import {
  MAX_FILE_BYTES,
  MAX_WARNING_LENGTH,
  MAX_WARNINGS,
  PROCESS_ERROR_MESSAGES,
  PROCESSING_STAGES,
  isWorkerResponse,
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
    expect(posted.every((m) => m.jobId === 7 && isWorkerResponse(m))).toBe(true);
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
    { type: 'start', jobId: 1 },
    { type: 'start', jobId: '1', file: new Blob(['x']) },
    { type: 'start', jobId: 1.5, file: new Blob(['x']) },
    { type: 'stop', jobId: 1, file: new Blob(['x']) },
  ])('pedido fora do formato é ignorado: %j', async (request) => {
    expect(await collect(request)).toEqual([]);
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

describe('isWorkerResponse', () => {
  it.each([
    [{ type: 'progress', jobId: 1, stage: 'parsing', percent: 10 }, true],
    [{ type: 'progress', jobId: 1, stage: 'outra', percent: 10 }, false],
    [{ type: 'progress', jobId: 1, stage: 'parsing', percent: Number.NaN }, false],
    [{ type: 'done', jobId: 1, report: { stats: {} }, warnings: [] }, true],
    [{ type: 'done', jobId: 1, report: { stats: {} }, warnings: ['aviso'] }, true],
    [{ type: 'done', jobId: 1, report: { stats: {} } }, false],
    [{ type: 'done', jobId: 1, report: { stats: {} }, warnings: [1] }, false],
    [{ type: 'done', jobId: 1, warnings: [] }, false],
    [{ type: 'error', jobId: 1, error: { code: 'empty', message: 'm' } }, true],
    [{ type: 'error', jobId: 1, error: 'm' }, false],
    [{ type: 'done', report: { stats: {} } }, false],
    [null, false],
  ])('%j → %s', (value, expected) => {
    expect(isWorkerResponse(value)).toBe(expected);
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
