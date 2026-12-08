/**
 * Cliente do Web Worker do processamento: cria um worker por arquivo, repassa o progresso, cancela com
 * `terminate()` e descarta mensagens de processamentos antigos (cada job tem um `jobId`).
 *
 * U2 (estado do Estúdio entre rotas): este hook mora no `App`, acima das rotas. Sair de `/estudio` durante
 * o processamento NÃO cancela: o worker continua e, ao voltar, o Estúdio mostra o progresso atual. O worker
 * só é encerrado ao cancelar, ao terminar, ao falhar, ao começar outro arquivo (`start` direto, como fará o
 * share target da T9) ou quando o `App` desmonta. Como o estado vive no `App` (que nunca desmonta enquanto a
 * página está aberta), nenhum worker escreve em componente desmontado.
 *
 * Progresso: as mensagens do worker são inteiros de 0 a 99 (`readWorkerResponse` recusa qualquer outro valor,
 * inclusive 100, como resposta fora do contrato); 100% só existe quando o `done` chega (e aí o estado já volta
 * para `idle` e o resultado é entregue).
 *
 * Watchdog: se o worker não mandar a 1ª mensagem em `startMs`, ou ficar `idleMs` sem mandar nada depois
 * disso, o job vira erro `worker_timeout` (o worker é encerrado). Só mensagem VÁLIDA do job atual reinicia o
 * prazo: a de outro job é ignorada e a fora do contrato encerra o job na hora, antes de mexer no relógio.
 * O prazo de inatividade é longo de propósito: as estatísticas de uma conversa enorme rodam sem mandar
 * progresso (1 milhão de mensagens leva ~11 s num computador; num celular, bem mais).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Report } from '../../core/types.ts';
import {
  PROCESS_ERROR_MESSAGES,
  PROCESSING_STAGES,
  readWorkerResponse,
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
  /** 0 a 99 durante o processamento, nunca diminui. */
  progress: number;
  /** Etapa real informada pelo worker (só em `processing`). */
  stage: ProcessingStage | null;
  /** Nome do arquivo em processamento (ou que falhou). */
  fileName: string | null;
  /** Erro para o usuário (só em `error`). */
  error: ProcessError | null;
}

/** Resultado entregue ao `App`: o relatório e os avisos da leitura (que ficam fora do `Report`). */
export interface ProcessorResult {
  report: Report;
  warnings: string[];
}

export interface ChatProcessor {
  state: ProcessorState;
  /** Começa a processar `file` (encerra o processamento anterior, se houver; só o novo publica resultado). */
  start(file: File): void;
  /** Cancela o processamento em andamento e volta para `idle`. */
  cancel(): void;
  /** Volta para `idle` (ex.: "Tentar de novo" depois de um erro). */
  reset(): void;
}

/** Prazos do watchdog, em milissegundos. */
export interface ProcessorTimeouts {
  /** Até a 1ª mensagem do worker (ele manda o progresso 0 assim que começa). */
  startMs: number;
  /** Máximo sem nenhuma mensagem depois da 1ª. */
  idleMs: number;
}

export const DEFAULT_TIMEOUTS: ProcessorTimeouts = { startMs: 20_000, idleMs: 180_000 };

export interface ChatProcessorOptions {
  /** Recebe o resultado pronto. */
  onResult: (result: ProcessorResult) => void;
  /** Fábrica do worker (padrão: o worker real). Os testes injetam um worker falso. */
  createWorker?: WorkerFactory;
  /** Prazos do watchdog (padrão: `DEFAULT_TIMEOUTS`). */
  timeouts?: ProcessorTimeouts;
}

export const IDLE_STATE: ProcessorState = {
  status: 'idle',
  progress: 0,
  stage: null,
  fileName: null,
  error: null,
};

const uiError = (
  code: 'worker_failed' | 'invalid_response' | 'worker_interrupted' | 'worker_timeout',
): ProcessError => ({
  code,
  message: PROCESS_ERROR_MESSAGES[code],
});

export function useChatProcessor({
  onResult,
  createWorker = createChatWorker,
  timeouts = DEFAULT_TIMEOUTS,
}: ChatProcessorOptions): ChatProcessor {
  const [state, setState] = useState<ProcessorState>(IDLE_STATE);
  const workerRef = useRef<WorkerLike | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Job atual. Toda resposta de outro job (antigo, cancelado) é ignorada. */
  const jobRef = useRef(0);
  const onResultRef = useRef(onResult);
  const createWorkerRef = useRef(createWorker);
  const timeoutsRef = useRef(timeouts);
  useLayoutEffect(() => {
    onResultRef.current = onResult;
    createWorkerRef.current = createWorker;
    timeoutsRef.current = timeouts;
  });

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  /** Encerra o worker atual e invalida o job (mensagens que ainda chegarem dele são ignoradas). */
  const stopWorker = useCallback(() => {
    jobRef.current += 1;
    clearTimer();
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    }
  }, [clearTimer]);

  const start = useCallback(
    (file: File) => {
      stopWorker();
      const jobId = jobRef.current;
      /**
       * O worker já mandou uma mensagem VÁLIDA deste job (falha depois disso é "interrompida", não "não
       * começou"). Mensagens sem `jobId`, de outro job ou fora do contrato não contam.
       */
      let answered = false;
      // Progresso estritamente crescente (etapa e percentual): regressão ou repetição é resposta fora do contrato.
      let lastStage = -1;
      let lastPercent = -1;
      const isCurrent = () => jobRef.current === jobId;
      const fail = (error: ProcessError) => {
        if (!isCurrent()) return;
        stopWorker();
        setState({ status: 'error', progress: 0, stage: null, fileName: file.name, error });
      };
      const failWorker = () => fail(uiError(answered ? 'worker_interrupted' : 'worker_failed'));
      const arm = (ms: number) => {
        clearTimer();
        timerRef.current = setTimeout(() => fail(uiError('worker_timeout')), ms);
      };

      setState({ status: 'processing', progress: 0, stage: 'reading', fileName: file.name, error: null });

      let worker: WorkerLike;
      try {
        worker = createWorkerRef.current();
      } catch {
        fail(uiError('worker_failed'));
        return;
      }
      workerRef.current = worker;

      worker.onmessage = (event) => {
        if (!isCurrent()) return;
        const read = readWorkerResponse(event.data, jobId);
        // Sem jobId ou de outro job: não mexe em nada (nem no watchdog nem em `answered`).
        if (read.kind === 'ignore') return;
        // Do job atual mas fora do contrato (ex.: relatório incompleto ou esparso, progresso 100): erro imediato,
        // sem renovar o watchdog; nada é publicado e a resenha anterior continua intacta.
        if (read.kind === 'invalid') {
          fail(uiError('invalid_response'));
          return;
        }
        const { message } = read;
        answered = true;
        switch (message.type) {
          case 'progress': {
            const { stage, percent } = message; // inteiro de 0 a 99, já conferido
            const stageIndex = PROCESSING_STAGES.indexOf(stage);
            if (
              stageIndex < lastStage ||
              percent < lastPercent ||
              (stageIndex === lastStage && percent === lastPercent)
            ) {
              fail(uiError('invalid_response'));
              return;
            }
            lastStage = stageIndex;
            lastPercent = percent;
            arm(timeoutsRef.current.idleMs);
            setState((s) =>
              s.status === 'processing' ? { ...s, stage, progress: Math.max(s.progress, percent) } : s,
            );
            break;
          }
          case 'done':
            stopWorker();
            setState(IDLE_STATE);
            onResultRef.current({ report: message.report, warnings: message.warnings });
            break;
          case 'error':
            fail(message.error);
            break;
        }
      };
      // Erro ao carregar o script do worker ou exceção fora do `handleRequest` (ex.: falta de memória).
      worker.onerror = (event) => {
        event.preventDefault();
        failWorker();
      };
      // Resposta que não pôde ser desserializada: o resultado não chegou.
      worker.onmessageerror = () => failWorker();

      try {
        worker.postMessage({ type: 'start', jobId, file });
      } catch {
        fail(uiError('worker_failed'));
        return;
      }
      arm(timeoutsRef.current.startMs);
    },
    [stopWorker, clearTimer],
  );

  const reset = useCallback(() => {
    stopWorker();
    setState(IDLE_STATE);
  }, [stopWorker]);

  // Desmontar (fechar o app) encerra o worker e o watchdog: nada escreve num componente desmontado.
  useEffect(() => stopWorker, [stopWorker]);

  return { state, start, cancel: reset, reset };
}
