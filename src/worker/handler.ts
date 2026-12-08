/**
 * Atende um pedido do worker: roda o pipeline e responde com `progress`, depois `done` ou `error`.
 * Separado do `worker.ts` para ser testado em Node e reaproveitado pelo worker falso dos testes de UI.
 */
import { processExport, toProcessError } from './pipeline.ts';
import {
  PROCESS_ERROR_MESSAGES,
  isWorkerRequest,
  requestJobId,
  type ProcessError,
  type WorkerResponse,
} from './protocol.ts';

/** Envia uma resposta para a UI (`postMessage` no worker). */
export type Post = (message: WorkerResponse) => void;

/**
 * Nem a resposta de erro pôde ser entregue (ex.: `postMessage` falhando). Não carrega o erro original: o
 * `worker.ts` transforma isso num erro do worker, que a UI trata na hora (`onerror`), sem esperar o watchdog.
 */
export class DeliveryFailure extends Error {
  constructor() {
    super('não deu para entregar a resposta do processamento');
    this.name = 'DeliveryFailure';
  }
}

function deliverError(post: Post, jobId: number, error: ProcessError): void {
  try {
    post({ type: 'error', jobId, error });
  } catch {
    throw new DeliveryFailure();
  }
}

/**
 * Processa um pedido. Todo erro do processamento (e a falha ao enviar `progress`/`done`) vira uma mensagem
 * `error`. Pedido fora do formato com `jobId` reconhecível recebe `error` (`unexpected`); sem `jobId`, é
 * ignorado (não há a quem responder). Só rejeita com `DeliveryFailure`, quando nem o `error` pôde ser enviado.
 */
export async function handleRequest(request: unknown, post: Post): Promise<void> {
  if (!isWorkerRequest(request)) {
    const jobId = requestJobId(request);
    if (jobId !== null) {
      deliverError(post, jobId, { code: 'unexpected', message: PROCESS_ERROR_MESSAGES.unexpected });
    }
    return;
  }
  const { jobId, file } = request;
  try {
    const { report, warnings } = await processExport(file, {
      onProgress: ({ stage, percent }) => post({ type: 'progress', jobId, stage, percent }),
    });
    post({ type: 'done', jobId, report, warnings });
  } catch (error) {
    deliverError(post, jobId, toProcessError(error));
  }
}
