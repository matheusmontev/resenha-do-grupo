/**
 * Pipeline do processamento: `readExport` → `parseChat` → `computeStats` → `buildReport`.
 *
 * Função pura em relação ao ambiente (sem DOM, sem rede, sem `console`): roda no Web Worker, nos testes em
 * Node e, nos testes de UI, dentro de um worker falso. O progresso é monotônico e inteiro (0 a 99;
 * o 100 é o `done`, enviado só depois que o resultado está pronto).
 */
import { PARSE_ERROR_MESSAGES, ParseError, parseChat, readExport } from '../core/parser/index.ts';
import { computeStats } from '../core/stats/index.ts';
import type { ChatStats, Report } from '../core/types.ts';
import {
  MAX_FILE_BYTES,
  PROCESS_ERROR_MESSAGES,
  STAGE_RANGES,
  sanitizeWarnings,
  type ProcessError,
  type ProcessingStage,
  type WorkerFile,
} from './protocol.ts';
import { buildReport } from './report.ts';

export { sanitizeWarnings };

export interface ProgressUpdate {
  stage: ProcessingStage;
  /** Inteiro de 0 a 99, nunca diminui (o 100 é o resultado entregue). */
  percent: number;
}

/** Resultado do pipeline: o relatório e os avisos da leitura (fora do `Report`, ver `DoneResponse`). */
export interface ProcessResult {
  report: Report;
  warnings: string[];
}

export interface PipelineOptions {
  /** Recebe o progresso: só quando a etapa ou o percentual inteiro mudam. */
  onProgress?: (update: ProgressUpdate) => void;
  /** Tamanho máximo do arquivo (padrão: `MAX_FILE_BYTES`, o mesmo do Estúdio). */
  maxFileBytes?: number;
}

/** Falha do motor de estatísticas: a mensagem original pode citar trechos da conversa e não vai para a UI. */
class StatsFailure extends Error {
  constructor(options: { cause: unknown }) {
    super('computeStats recusou a conversa', options);
    this.name = 'StatsFailure';
  }
}

/** O navegador não conseguiu ler os bytes do arquivo local (movido, apagado, só na nuvem, sem permissão). */
class FileReadFailure extends Error {
  constructor(options: { cause: unknown }) {
    super('não deu para ler o arquivo local', options);
    this.name = 'FileReadFailure';
  }
}

/** Nomes de `DOMException` que `Blob.arrayBuffer()` lança quando o arquivo local não pode ser lido. */
const FILE_READ_ERROR_NAMES: ReadonlySet<string> = new Set([
  'NotReadableError',
  'NotFoundError',
  'NotAllowedError',
  'SecurityError',
  'AbortError',
]);

function isFileReadError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    FILE_READ_ERROR_NAMES.has(String((error as { name?: unknown }).name))
  );
}

/** O envio de um `progress` à tela falhou (não é defeito do arquivo). */
export class ProgressDeliveryFailure extends Error {
  constructor(options?: { cause?: unknown }) {
    super('não deu para enviar o progresso', options);
    this.name = 'ProgressDeliveryFailure';
  }
}

/**
 * Cria o repassador de progresso: converte (etapa, fração) em percentual inteiro e monotônico, sempre
 * dentro da faixa da etapa (fração fora de [0, 1] ou não finita é limitada). Exportado para testes.
 */
export function progressReporter(onProgress: PipelineOptions['onProgress']) {
  let lastStage: ProcessingStage | null = null;
  let lastPercent = -1;
  return (stage: ProcessingStage, fraction: number) => {
    if (onProgress === undefined) return;
    const [start, end] = STAGE_RANGES[stage];
    const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
    const percent = Math.max(lastPercent, Math.floor(start + (end - start) * f));
    if (stage === lastStage && percent === lastPercent) return;
    lastStage = stage;
    lastPercent = percent;
    onProgress({ stage, percent });
  };
}

/**
 * Processa a exportação e devolve o relatório e os avisos da leitura.
 * Lança `ParseError`, `FileReadFailure`, `StatsFailure` ou erro inesperado (converta com `toProcessError`).
 */
export async function processExport(file: WorkerFile, options: PipelineOptions = {}): Promise<ProcessResult> {
  const report = progressReporter(options.onProgress);

  report('reading', 0);
  let exported: Awaited<ReturnType<typeof readExport>>;
  try {
    exported = await readExport(file, {
      maxFileBytes: options.maxFileBytes ?? MAX_FILE_BYTES,
      // Os bytes são quase todo o tempo da leitura (o resto é achar o .txt no zip e decodificar).
      onReadProgress: (fraction) => report('reading', fraction * 0.9),
    });
  } catch (error) {
    if (!(error instanceof ParseError) && isFileReadError(error)) throw new FileReadFailure({ cause: error });
    throw error;
  }
  report('reading', 1);

  report('parsing', 0);
  const chat = parseChat(exported.text, {
    sourceName: exported.sourceName,
    warnings: exported.warnings,
    onProgress: (fraction) => report('parsing', fraction),
  });
  report('parsing', 1);

  report('stats', 0);
  let stats: ChatStats;
  try {
    stats = computeStats(chat);
  } catch (cause) {
    // O motor recusa conversas incoerentes com `Error` simples (mensagem em pt-BR que pode citar a conversa).
    // `TypeError`, `RangeError` etc. são bugs ou falta de recurso, não defeito do arquivo: viram `unexpected`.
    if (cause instanceof Error && cause.constructor === Error) throw new StatsFailure({ cause });
    throw cause;
  }
  report('stats', 1);

  report('trophies', 0);
  const result = buildReport(stats);
  report('trophies', 1);
  return { report: result, warnings: sanitizeWarnings(chat.warnings) };
}

/**
 * Converte qualquer erro do pipeline em `{ code, message }` para o usuário (pt-BR, sem stack e sem trecho
 * da conversa). Erros do parser mantêm o código; os demais viram `file_unreadable`, `invalid_chat` ou
 * `unexpected`.
 */
export function toProcessError(error: unknown): ProcessError {
  if (error instanceof ParseError) {
    // Sempre o texto fixo do código: a mensagem de um `ParseError` pode ter sido montada com outro texto.
    return { code: error.code, message: PARSE_ERROR_MESSAGES[error.code] };
  }
  if (error instanceof ProgressDeliveryFailure) {
    return { code: 'progress_undelivered', message: PROCESS_ERROR_MESSAGES.progress_undelivered };
  }
  if (error instanceof FileReadFailure) {
    return { code: 'file_unreadable', message: PROCESS_ERROR_MESSAGES.file_unreadable };
  }
  if (error instanceof StatsFailure) {
    return { code: 'invalid_chat', message: PROCESS_ERROR_MESSAGES.invalid_chat };
  }
  return { code: 'unexpected', message: PROCESS_ERROR_MESSAGES.unexpected };
}
