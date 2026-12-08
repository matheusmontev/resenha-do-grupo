/**
 * Protocolo de mensagens entre a UI e o Web Worker do processamento (Tarefa 6).
 *
 * UI → worker: `WorkerRequest` (`start` com o arquivo e um `jobId`).
 * Worker → UI: `WorkerResponse`, uma union discriminada por `type`:
 * - `progress`: `percent` de 0 a 99, inteiro, monotônico, com a etapa atual (`stage`). O 100% só existe
 *   com o `done`: a barra nunca chega ao fim antes de o relatório estar de fato na UI;
 * - `done`: o `Report` pronto e os avisos da leitura (`warnings`, fora do `Report`; última mensagem do job);
 * - `error`: `{ code, message }` com mensagem em pt-BR pronta para o usuário (última mensagem do job).
 *
 * Toda resposta repete o `jobId` do pedido: a UI descarta respostas de um processamento antigo.
 * Este arquivo é só de tipos e funções puras: é importado pela UI e pelo worker.
 */
import { PARSE_ERROR_MESSAGES, type ParseErrorCode } from '../core/parser/errors.ts';
import type { Report } from '../core/types.ts';
import { isDenseList, isReportShape } from './reportShape.ts';

/** Etapas do processamento, na ordem em que acontecem. */
export type ProcessingStage = 'reading' | 'parsing' | 'stats' | 'trophies';

export const PROCESSING_STAGES: readonly ProcessingStage[] = ['reading', 'parsing', 'stats', 'trophies'];

/**
 * Faixa de `percent` de cada etapa: `[início, fim]`. As faixas são contíguas e cobrem 0–99 (o 100 é o
 * `done`). O parser é a etapa mais longa e informa o próprio progresso; as outras saltam de uma vez.
 */
export const STAGE_RANGES: Readonly<Record<ProcessingStage, readonly [number, number]>> = {
  reading: [0, 15],
  parsing: [15, 75],
  stats: [75, 92],
  trophies: [92, 99],
};

/**
 * Códigos de erro do processamento:
 * - os do leitor/parser (`ParseErrorCode`);
 * - `invalid_chat`: o motor de estatísticas recusou a conversa (dado incoerente que passou pelo parser);
 * - `file_unreadable`: o navegador não conseguiu ler os bytes do arquivo local (movido, apagado, só na nuvem);
 * - `result_undelivered`: a resenha ficou pronta, mas o worker não conseguiu entregá-la à tela (o envio do
 *   `done` falhou). Não é defeito do arquivo: a mensagem não manda exportar de novo;
 * - `progress_undelivered`: o worker não conseguiu enviar uma atualização de progresso à tela. Também não é
 *   defeito do arquivo;
 * - `unexpected`: qualquer outro erro dentro do worker.
 * Gerados só pela UI (nunca enviados pelo worker):
 * - `worker_failed`: o worker não abriu (antes de qualquer resposta válida);
 * - `invalid_response`: o worker respondeu algo fora do contrato (ex.: relatório incompleto);
 * - `worker_interrupted`: o worker caiu ou a resposta não chegou depois que o processamento começou;
 * - `worker_timeout`: o worker ficou tempo demais sem responder (ver `useChatProcessor`).
 */
export type ProcessErrorCode =
  | ParseErrorCode
  | 'invalid_chat'
  | 'file_unreadable'
  | 'result_undelivered'
  | 'progress_undelivered'
  | 'unexpected'
  | 'worker_failed'
  | 'invalid_response'
  | 'worker_interrupted'
  | 'worker_timeout';

/** Erro mostrado ao usuário: mensagem em pt-BR, sem stack nem trecho da conversa. */
export interface ProcessError {
  code: ProcessErrorCode;
  message: string;
}

/** Mensagens dos erros que não vêm do parser (os do parser usam `PARSE_ERROR_MESSAGES`). */
export const PROCESS_ERROR_MESSAGES: Readonly<Record<Exclude<ProcessErrorCode, ParseErrorCode>, string>> = {
  invalid_chat:
    'Achamos algo estranho no meio dessa conversa e não deu para montar a resenha. Exporte a conversa de novo pelo WhatsApp (Mais opções → Exportar conversa → Sem mídia) e envie o arquivo novo.',
  file_unreadable:
    'Não conseguimos abrir esse arquivo no seu aparelho: ele pode ter sido movido, apagado ou ainda estar só na nuvem. Baixe ou copie a exportação para o aparelho, escolha o arquivo de novo e tente outra vez.',
  result_undelivered:
    'A resenha ficou pronta, mas não conseguimos mostrá-la na tela. Toque em "Tentar de novo" e escolha o mesmo arquivo; se continuar, recarregue a página e tente outra vez.',
  progress_undelivered:
    'A leitura não conseguiu atualizar a tela. Toque em "Tentar de novo" e escolha o mesmo arquivo; se continuar, recarregue a página e tente outra vez.',
  unexpected:
    'Algo deu errado ao montar a resenha. Tente de novo; se continuar, exporte a conversa outra vez pelo WhatsApp e envie o arquivo novo.',
  worker_failed:
    'O navegador não conseguiu começar a leitura. Toque em "Tentar de novo" e escolha o arquivo outra vez. Se continuar, recarregue a página (a resenha aberta some) ou use outro navegador.',
  invalid_response:
    'A leitura terminou com um resultado que não conseguimos abrir, então nada foi trocado. Toque em "Tentar de novo" e escolha o arquivo outra vez; se continuar, recarregue a página.',
  worker_interrupted:
    'A leitura parou no meio do caminho (o navegador pode ter ficado sem memória). Toque em "Tentar de novo" e escolha o arquivo outra vez; se continuar, feche outras abas ou use um computador.',
  worker_timeout:
    'A leitura parou de responder. Toque em "Tentar de novo" e escolha o arquivo outra vez; se a conversa for muito grande, feche outras abas antes. Se continuar, recarregue a página.',
};

/** Máximo de avisos da leitura repassados à UI, e de caracteres em cada um (os avisos são do parser). */
export const MAX_WARNINGS = 5;
/** Maior `percent` de uma mensagem `progress` (o 100% é o `done`). */
export const MAX_PROGRESS_PERCENT = 99;
export const MAX_WARNING_LENGTH = 300;

/**
 * Tamanho máximo do arquivo aceito pelo worker (1 GB): o mesmo teto do Estúdio (`MAX_FILE_BYTES` em
 * `src/ui/studio/validateFile.ts`; um teste confere que são iguais). Acima de 100 MB o Estúdio pede
 * confirmação antes (`LARGE_FILE_BYTES`).
 */
export const MAX_FILE_BYTES = 1024 * 1024 * 1024;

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
  /** Inteiro de 0 a 99, nunca diminui dentro do mesmo job (100 = `done`). */
  percent: number;
}

/** Worker → UI: relatório pronto. */
export interface DoneResponse {
  type: 'done';
  jobId: number;
  report: Report;
  /**
   * Avisos não fatais da leitura (`ParsedChat.warnings`, em pt-BR): só contagens e texto fixo do parser,
   * nunca trecho da conversa. Ficam FORA do `Report` (não vão para o link nem para os cards).
   * O worker sempre envia; ao ler, a UI trata a ausência como `[]` (`readWorkerResponse`).
   */
  warnings: string[];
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

/** `jobId` de um pedido fora do formato, se der para reconhecer (para responder com erro em vez de silêncio). */
export function requestJobId(value: unknown): number | null {
  return isRecord(value) && isJobId(value.jobId) ? value.jobId : null;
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

/** Códigos de erro que o próprio worker pode enviar (os demais são gerados só pela UI). */
const WORKER_ERROR_CODES: ReadonlySet<string> = new Set<ProcessErrorCode>([
  ...(Object.keys(PARSE_ERROR_MESSAGES) as ParseErrorCode[]),
  'invalid_chat',
  'file_unreadable',
  'result_undelivered',
  'progress_undelivered',
  'unexpected',
]);

/** Avisos para a UI: só textos não vazios, sem repetição, no máximo `MAX_WARNINGS`, cada um encurtado. */
export function sanitizeWarnings(warnings: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const warning of warnings) {
    if (typeof warning !== 'string') continue;
    const text = warning.trim();
    if (!text || out.includes(text)) continue;
    out.push(text.length > MAX_WARNING_LENGTH ? `${text.slice(0, MAX_WARNING_LENGTH - 1)}…` : text);
    if (out.length === MAX_WARNINGS) break;
  }
  return out;
}

/** Texto fixo, em pt-BR, de cada código de erro. */
export function errorMessage(code: ProcessErrorCode): string {
  return code in PARSE_ERROR_MESSAGES
    ? PARSE_ERROR_MESSAGES[code as ParseErrorCode]
    : PROCESS_ERROR_MESSAGES[code as Exclude<ProcessErrorCode, ParseErrorCode>];
}

/** Resultado da leitura de uma mensagem do worker pela UI. */
export type ReadResponse =
  /** Mensagem válida do job atual (já normalizada). */
  | { kind: 'ok'; message: WorkerResponse }
  /** Sem `jobId` reconhecível ou de outro job: descartar SEM mexer em nada (nem no watchdog). */
  | { kind: 'ignore' }
  /** Do job atual, mas fora do contrato: encerrar o job com erro imediato (nada é publicado). */
  | { kind: 'invalid' };

/**
 * Lê uma mensagem recebida do worker para o job `jobId`, conferindo o contrato inteiro:
 * - `progress`: etapa conhecida e `percent` inteiro de 0 a 99 (o 100 só existe com o `done`; um valor fora
 *   disso é resposta fora do contrato, não um progresso a ser limitado, e não renova o watchdog);
 * - `done`: `Report` com a forma completa (`isReportShape`); `warnings` ausente vale `[]`, presente precisa
 *   ser lista de textos (é normalizada com `sanitizeWarnings`);
 * - `error`: código que o worker pode enviar e mensagem não vazia.
 */
export function readWorkerResponse(value: unknown, jobId: number): ReadResponse {
  if (!isRecord(value) || !isJobId(value.jobId) || value.jobId !== jobId) return { kind: 'ignore' };
  switch (value.type) {
    case 'progress':
      if (
        Number.isInteger(value.percent) &&
        (value.percent as number) >= 0 &&
        (value.percent as number) <= MAX_PROGRESS_PERCENT &&
        PROCESSING_STAGES.includes(value.stage as ProcessingStage)
      ) {
        return {
          kind: 'ok',
          message: {
            type: 'progress',
            jobId,
            stage: value.stage as ProcessingStage,
            percent: value.percent as number,
          },
        };
      }
      return { kind: 'invalid' };
    case 'done': {
      const warnings = value.warnings === undefined ? [] : value.warnings;
      // `isDenseList` confere cada índice: `every` pularia buracos de uma lista esparsa.
      if (!isDenseList(warnings, (w) => typeof w === 'string')) return { kind: 'invalid' };
      if (!isReportShape(value.report)) return { kind: 'invalid' };
      return {
        kind: 'ok',
        message: { type: 'done', jobId, report: value.report, warnings: sanitizeWarnings(warnings) },
      };
    }
    case 'error': {
      const error = value.error;
      if (
        isRecord(error) &&
        typeof error.code === 'string' &&
        WORKER_ERROR_CODES.has(error.code) &&
        typeof error.message === 'string' &&
        error.message.trim() !== ''
      ) {
        const code = error.code as ProcessErrorCode;
        // A tela mostra sempre o texto fixo do código (nunca um texto vindo de fora do contrato).
        return {
          kind: 'ok',
          message: { type: 'error', jobId, error: { code, message: errorMessage(code) } },
        };
      }
      return { kind: 'invalid' };
    }
    default:
      return { kind: 'invalid' };
  }
}
