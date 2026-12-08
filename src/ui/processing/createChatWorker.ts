import type { WorkerLike } from './useChatProcessor.ts';

/**
 * Cria o Web Worker real do processamento (módulo). O `new URL(…, import.meta.url)` precisa ficar literal
 * aqui para o Vite empacotar o worker como arquivo separado.
 */
export function createChatWorker(): WorkerLike {
  return new Worker(new URL('../../worker/worker.ts', import.meta.url), {
    type: 'module',
    name: 'resenha-processamento',
  });
}
