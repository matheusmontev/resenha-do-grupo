/**
 * Ponto de entrada do Web Worker (módulo). A UI cria com
 * `new Worker(new URL('../../worker/worker.ts', import.meta.url), { type: 'module' })`.
 * Sem rede e sem `console`: o conteúdo da conversa nunca sai deste worker, só o `Report`.
 */
import { handleRequest } from './handler.ts';
import type { WorkerResponse } from './protocol.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;

/** Mensagem fixa do erro lançado quando nem a resposta de erro pôde ser entregue (sem o erro original). */
export const DELIVERY_FAILURE_MESSAGE = 'Resenha do Grupo: falha ao entregar a resposta do processamento';

scope.onmessage = (event: MessageEvent<unknown>) => {
  handleRequest(event.data, (message: WorkerResponse) => scope.postMessage(message)).catch(() => {
    // Lançar fora da promessa vira um evento `error` no `Worker` da UI (`onerror`), que encerra o job na hora
    // (`worker_interrupted` ou `worker_failed`) em vez de deixar a tela esperando o watchdog.
    setTimeout(() => {
      throw new Error(DELIVERY_FAILURE_MESSAGE);
    }, 0);
  });
};
