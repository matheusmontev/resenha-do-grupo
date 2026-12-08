/**
 * Pipeline do processamento: `readExport` → `parseChat` → `computeStats` → `buildReport`.
 *
 * Função pura em relação ao ambiente (sem DOM, sem rede, sem `console`): roda no Web Worker, nos testes em
 * Node e, nos testes de UI, dentro de um worker falso. O progresso é monotônico e inteiro (0 a 100).
 */
import { PARSE_ERROR_MESSAGES, ParseError, parseChat, readExport } from '../core/parser/index.ts';
import { computeStats } from '../core/stats/index.ts';
import type { ChatStats, Report } from '../core/types.ts';
import {
  MAX_FILE_BYTES,
  PROCESS_ERROR_MESSAGES,
  STAGE_RANGES,
  type ProcessError,
  type ProcessingStage,
  type WorkerFile,
} from './protocol.ts';
import { buildReport } from './report.ts';

export interface ProgressUpdate {
  stage: ProcessingStage;
  /** Inteiro de 0 a 100, nunca diminui. */
  percent: number;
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

/** Cria o repassador de progresso: converte (etapa, fração) em percentual inteiro e monotônico. */
function progressReporter(onProgress: PipelineOptions['onProgress']) {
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

/** Processa a exportação e devolve o relatório. Lança `ParseError`, `StatsFailure` ou erro inesperado. */
export async function processExport(file: WorkerFile, options: PipelineOptions = {}): Promise<Report> {
  const report = progressReporter(options.onProgress);

  report('reading', 0);
  const exported = await readExport(file, { maxFileBytes: options.maxFileBytes ?? MAX_FILE_BYTES });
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
    throw new StatsFailure({ cause });
  }
  report('stats', 1);

  report('trophies', 0);
  const result = buildReport(stats);
  report('trophies', 1);
  return result;
}

/**
 * Converte qualquer erro do pipeline em `{ code, message }` para o usuário (pt-BR, sem stack e sem trecho
 * da conversa). Erros do parser mantêm o código; os demais viram `invalid_chat` ou `unexpected`.
 */
export function toProcessError(error: unknown): ProcessError {
  if (error instanceof ParseError) {
    const message = error.message.trim() || PARSE_ERROR_MESSAGES[error.code];
    return { code: error.code, message };
  }
  if (error instanceof StatsFailure) {
    return { code: 'invalid_chat', message: PROCESS_ERROR_MESSAGES.invalid_chat };
  }
  return { code: 'unexpected', message: PROCESS_ERROR_MESSAGES.unexpected };
}
