/**
 * Workers falsos para os testes de UI (jsdom não tem `Worker`). Só para testes.
 * - `InlineWorker`: roda o pipeline real (`handleRequest`) na mesma thread, entregando as respostas de
 *   forma assíncrona como um worker de verdade.
 * - `ManualWorker`: não processa nada; o teste decide o que o "worker" responde (`emit`).
 */
import { handleRequest } from '../../worker/handler.ts';
import type { WorkerRequest, WorkerResponse } from '../../worker/protocol.ts';
import type { WorkerLike } from '../processing/useChatProcessor.ts';

abstract class FakeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminated = false;
  readonly requests: WorkerRequest[] = [];

  postMessage(message: WorkerRequest): void {
    this.requests.push(message);
    this.receive(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** Entrega uma mensagem à UI, como o `postMessage` do worker (nada chega depois do `terminate`). */
  deliver(data: unknown): void {
    if (this.terminated) return;
    this.onmessage?.(new MessageEvent('message', { data }));
  }

  protected abstract receive(message: WorkerRequest): void;
}

export class InlineWorker extends FakeWorker {
  /** Promessa do processamento em andamento (para o teste esperar). */
  running: Promise<void> = Promise.resolve();

  protected receive(message: WorkerRequest): void {
    const pending: WorkerResponse[] = [];
    this.running = handleRequest(message, (response) => pending.push(response)).then(async () => {
      // Entrega uma mensagem por tarefa, como as mensagens de um worker real.
      for (const response of pending) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        this.deliver(response);
      }
    });
  }
}

export class ManualWorker extends FakeWorker {
  /** Todos os `ManualWorker` criados (em ordem), para o teste achar o atual. */
  static instances: ManualWorker[] = [];

  constructor() {
    super();
    ManualWorker.instances.push(this);
  }

  protected receive(): void {}

  /** `jobId` do último pedido recebido. */
  get jobId(): number {
    const last = this.requests.at(-1);
    if (!last) throw new Error('o worker ainda não recebeu pedido');
    return last.jobId;
  }

  emit(response: WorkerResponse): void {
    this.deliver(response);
  }

  /** Simula erro do worker (script que não carrega, exceção não tratada). Devolve o evento entregue. */
  crash(): ErrorEvent {
    const event = new ErrorEvent('error', { message: 'falhou', cancelable: true });
    this.onerror?.(event);
    return event;
  }
}
