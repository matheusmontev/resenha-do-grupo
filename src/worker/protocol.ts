/**
 * Protocolo de mensagens entre a UI e o Web Worker do processamento (Tarefa 6).
 *
 * UI → worker: `WorkerRequest` (`start` com o arquivo e um `jobId`).
 * Worker → UI: `WorkerResponse`, uma union discriminada por `type`:
 * - `progress`: `percent` de 0 a 100, inteiro, monotônico, com a etapa atual (`stage`);
 * - `done`: o `Report` pronto (última mensagem do job);
 * - `error`: `{ code, message }` com mensagem em pt-BR pronta para o usuário (última mensagem do job).
 *
 * Toda resposta repete o `jobId` do pedido: a UI descarta respostas de um processamento antigo.
 * Este arquivo é só de tipos e funções puras: é importado pela UI e pelo worker.
 */
import type { ParseErrorCode } from '../core/parser/errors.ts';
import type { Report } from '../core/types.ts';

/** Etapas do processamento, na ordem em que acontecem. */
export type ProcessingStage = 'reading' | 'parsing' | 'stats' | 'trophies';

export const PROCESSING_STAGES: readonly ProcessingStage[] = ['reading', 'parsing', 'stats', 'trophies'];

/**
 * Faixa de `percent` de cada etapa: `[início, fim]`. As faixas são contíguas e cobrem 0–100.
 * O parser é a etapa mais longa e informa o próprio progresso; as outras saltam de uma vez.
 */
export const STAGE_RANGES: Readonly<Record<ProcessingStage, readonly [number, number]>> = {
  reading: [0, 15],
  parsing: [15, 75],
  stats: [75, 92],
  trophies: [92, 100],
};

/**
 * Códigos de erro do processamento:
 * - os do leitor/parser (`ParseErrorCode`);
 * - `invalid_chat`: o motor de estatísticas recusou a conversa (dado incoerente que passou pelo parser);
 * - `unexpected`: qualquer outro erro dentro do worker;
 * - `worker_failed`: o worker não abriu ou caiu (usado pela UI, nunca enviado pelo worker).
 */
export type ProcessErrorCode = ParseErrorCode | 'invalid_chat' | 'unexpected' | 'worker_failed';

/** Erro mostrado ao usuário: mensagem em pt-BR, sem stack nem trecho da conversa. */
export interface ProcessError {
  code: ProcessErrorCode;
  message: string;
}

/** Mensagens dos erros que não vêm do parser (os do parser usam `PARSE_ERROR_MESSAGES`). */
export const PROCESS_ERROR_MESSAGES: Readonly<
  Record<'invalid_chat' | 'unexpected' | 'worker_failed', string>
> = {
  invalid_chat:
    'Achamos algo estranho no meio dessa conversa e não deu para montar a resenha. Exporte a conversa de novo pelo WhatsApp (Mais opções → Exportar conversa → Sem mídia) e envie o arquivo novo.',
  unexpected:
    'Algo deu errado ao montar a resenha. Tente de novo; se continuar, exporte a conversa outra vez pelo WhatsApp e envie o arquivo novo.',
  worker_failed:
    'O navegador não conseguiu começar a leitura. Recarregue a página e tente de novo; se continuar, atualize o navegador ou use outro.',
};

/**
 * Tamanho máximo do arquivo aceito pelo worker: o mesmo limite do Estúdio (`MAX_FILE_BYTES` em
 * `src/ui/studio/validateFile.ts`; um teste confere que são iguais).
 */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Arquivo enviado ao worker (`File` no navegador; `Blob` com `name` opcional nos testes). */
export type WorkerFile = Blob & { name?: string };

/** UI → worker: processar um arquivo. */
export interface StartRequest {
  type: 'start';
  jobId: number;
  file: WorkerFile;
}

export type WorkerRequest = StartRequest;

/** Worker → UI: progresso. */
export interface ProgressResponse {
  type: 'progress';
  jobId: number;
  stage: ProcessingStage;
  /** Inteiro de 0 a 100, nunca diminui dentro do mesmo job. */
  percent: number;
}

/** Worker → UI: relatório pronto. */
export interface DoneResponse {
  type: 'done';
  jobId: number;
  report: Report;
}

/** Worker → UI: o processamento falhou. */
export interface ErrorResponse {
  type: 'error';
  jobId: number;
  error: ProcessError;
}

export type WorkerResponse = ProgressResponse | DoneResponse | ErrorResponse;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isJobId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/** Confere o formato de um pedido recebido pelo worker. */
export function isWorkerRequest(value: unknown): value is WorkerRequest {
  return (
    isRecord(value) &&
    value.type === 'start' &&
    isJobId(value.jobId) &&
    isRecord(value.file) &&
    typeof (value.file as { size?: unknown }).size === 'number' &&
    typeof (value.file as { arrayBuffer?: unknown }).arrayBuffer === 'function'
  );
}

/** Confere o formato de uma resposta recebida pela UI (o conteúdo do `Report` não é revalidado aqui). */
export function isWorkerResponse(value: unknown): value is WorkerResponse {
  if (!isRecord(value) || !isJobId(value.jobId)) return false;
  switch (value.type) {
    case 'progress':
      return (
        typeof value.percent === 'number' &&
        Number.isFinite(value.percent) &&
        PROCESSING_STAGES.includes(value.stage as ProcessingStage)
      );
    case 'done':
      return isRecord(value.report) && isRecord(value.report.stats);
    case 'error':
      return (
        isRecord(value.error) &&
        typeof value.error.code === 'string' &&
        typeof value.error.message === 'string'
      );
    default:
      return false;
  }
}
