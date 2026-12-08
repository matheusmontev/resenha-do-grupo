/**
 * Cliente do Web Worker do processamento: cria um worker por arquivo, repassa o progresso, cancela com
 * `terminate()` e descarta mensagens de processamentos antigos (cada job tem um `jobId`).
 *
 * U2 (estado do Estúdio entre rotas): este hook mora no `App`, acima das rotas. Sair de `/estudio` durante
 * o processamento NÃO cancela: o worker continua e, ao voltar, o Estúdio mostra o progresso atual. O worker
 * só é encerrado ao cancelar, ao terminar, ao começar outro arquivo ou quando o `App` desmonta. Como o
 * estado vive no `App` (que nunca desmonta enquanto a página está aberta), nenhum worker escreve em
 * componente desmontado.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Report } from '../../core/types.ts';
import {
  PROCESS_ERROR_MESSAGES,
  isWorkerResponse,
  type ProcessError,
  type ProcessingStage,
  type WorkerRequest,
} from '../../worker/protocol.ts';
import { createChatWorker } from './createChatWorker.ts';

/** O que o hook usa de um `Worker` (o real ou um falso nos testes). */
export interface WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: WorkerRequest): void;
  terminate(): void;
}

export type WorkerFactory = () => WorkerLike;

export type ProcessorStatus = 'idle' | 'processing' | 'error';

export interface ProcessorState {
  status: ProcessorStatus;
  /** 0 a 100, nunca diminui durante um processamento. */
  progress: number;
  /** Etapa atual (só em `processing`). */
  stage: ProcessingStage | null;
  /** Nome do arquivo em processamento (ou que falhou). */
  fileName: string | null;
  /** Erro para o usuário (só em `error`). */
  error: ProcessError | null;
}

export interface ChatProcessor {
  state: ProcessorState;
  /** Começa a processar `file` (cancela o processamento anterior, se houver). */
  start(file: File): void;
  /** Cancela o processamento em andamento e volta para `idle`. */
  cancel(): void;
  /** Volta para `idle` (ex.: "Tentar de novo" depois de um erro). */
  reset(): void;
}

export interface ChatProcessorOptions {
  /** Recebe o relatório pronto. */
  onReport: (report: Report) => void;
  /** Fábrica do worker (padrão: o worker real). Os testes injetam um worker falso. */
  createWorker?: WorkerFactory;
}

export const IDLE_STATE: ProcessorState = {
  status: 'idle',
  progress: 0,
  stage: null,
  fileName: null,
  error: null,
};

const WORKER_FAILED: ProcessError = { code: 'worker_failed', message: PROCESS_ERROR_MESSAGES.worker_failed };

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function useChatProcessor({
  onReport,
  createWorker = createChatWorker,
}: ChatProcessorOptions): ChatProcessor {
  const [state, setState] = useState<ProcessorState>(IDLE_STATE);
  const workerRef = useRef<WorkerLike | null>(null);
  /** Job atual. Toda resposta de outro job (antigo, cancelado) é ignorada. */
  const jobRef = useRef(0);
  const onReportRef = useRef(onReport);
  const createWorkerRef = useRef(createWorker);
  useLayoutEffect(() => {
    onReportRef.current = onReport;
    createWorkerRef.current = createWorker;
  });

  /** Encerra o worker atual e invalida o job (mensagens que ainda chegarem dele são ignoradas). */
  const stopWorker = useCallback(() => {
    jobRef.current += 1;
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    }
  }, []);

  const start = useCallback(
    (file: File) => {
      stopWorker();
      const jobId = jobRef.current;
      const isCurrent = () => jobRef.current === jobId;
      const fail = (error: ProcessError) => {
        if (!isCurrent()) return;
        stopWorker();
        setState({ status: 'error', progress: 0, stage: null, fileName: file.name, error });
      };

      setState({ status: 'processing', progress: 0, stage: 'reading', fileName: file.name, error: null });

      let worker: WorkerLike;
      try {
        worker = createWorkerRef.current();
      } catch {
        fail(WORKER_FAILED);
        return;
      }
      workerRef.current = worker;

      worker.onmessage = (event) => {
        if (!isCurrent()) return;
        const message: unknown = event.data;
        if (!isWorkerResponse(message) || message.jobId !== jobId) return;
        switch (message.type) {
          case 'progress': {
            const { stage, percent } = message;
            setState((s) =>
              s.status === 'processing'
                ? { ...s, stage, progress: Math.max(s.progress, clampPercent(percent)) }
                : s,
            );
            break;
          }
          case 'done':
            stopWorker();
            setState(IDLE_STATE);
            onReportRef.current(message.report);
            break;
          case 'error':
            fail({
              code: message.error.code,
              message: message.error.message.trim() || PROCESS_ERROR_MESSAGES.unexpected,
            });
            break;
        }
      };
      // Erro ao carregar o script do worker ou exceção fora do `handleRequest`.
      worker.onerror = (event) => {
        event.preventDefault();
        fail(WORKER_FAILED);
      };
      worker.onmessageerror = () => fail(WORKER_FAILED);

      try {
        worker.postMessage({ type: 'start', jobId, file });
      } catch {
        fail(WORKER_FAILED);
      }
    },
    [stopWorker],
  );

  const reset = useCallback(() => {
    stopWorker();
    setState(IDLE_STATE);
  }, [stopWorker]);

  // Desmontar (fechar o app) encerra o worker: nada escreve num componente desmontado.
  useEffect(() => stopWorker, [stopWorker]);

  return { state, start, cancel: reset, reset };
}
