/**
 * Ponto de entrada do Web Worker (módulo). A UI cria com
 * `new Worker(new URL('../../worker/worker.ts', import.meta.url), { type: 'module' })`.
 * Sem rede e sem `console`: o conteúdo da conversa nunca sai deste worker, só o `Report`.
 */
import { handleRequest } from './handler.ts';
import type { WorkerResponse } from './protocol.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<unknown>) => {
  void handleRequest(event.data, (message: WorkerResponse) => scope.postMessage(message));
};
