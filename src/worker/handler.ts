/**
 * Atende um pedido do worker: roda o pipeline e responde com `progress`, depois `done` ou `error`.
 * Separado do `worker.ts` para ser testado em Node e reaproveitado pelo worker falso dos testes de UI.
 */
import { processExport, toProcessError } from './pipeline.ts';
import { isWorkerRequest, type WorkerResponse } from './protocol.ts';

/** Envia uma resposta para a UI (`postMessage` no worker). */
export type Post = (message: WorkerResponse) => void;

/**
 * Processa um pedido. Pedidos fora do formato são ignorados (não há `jobId` confiável para responder).
 * Nunca rejeita: todo erro vira uma mensagem `error`.
 */
export async function handleRequest(request: unknown, post: Post): Promise<void> {
  if (!isWorkerRequest(request)) return;
  const { jobId, file } = request;
  try {
    const { report, warnings } = await processExport(file, {
      onProgress: ({ stage, percent }) => post({ type: 'progress', jobId, stage, percent }),
    });
    post({ type: 'done', jobId, report, warnings });
  } catch (error) {
    post({ type: 'error', jobId, error: toProcessError(error) });
  }
}
