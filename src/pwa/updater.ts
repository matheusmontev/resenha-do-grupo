/**
 * Atualização da PWA sem deixar ninguém preso numa versão antiga.
 *
 * O service worker novo fica "esperando" enquanto houver aba aberta com o antigo (ver `src/sw.ts`). No celular
 * a aba quase nunca fecha de verdade, e recarregar não basta: a pessoa continuava vendo a versão velha.
 * Aqui a página pede ao service worker que está esperando para assumir (`SKIP_WAITING_MESSAGE`) e recarrega
 * UMA vez, mas só quando não há nada a perder nesta aba: nenhuma resenha em memória e nenhuma leitura em
 * andamento (`setBusy`). Outras abas abertas não são recarregadas.
 *
 * Sem DOM: recebe o `ServiceWorkerContainer` e a função de recarregar (a UI liga isso em `src/main.tsx`).
 */

/** Mensagem que a página manda ao service worker que está esperando para ele assumir já. */
export const SKIP_WAITING_MESSAGE = { type: 'SKIP_WAITING' } as const;

/** `true` se `data` é o pedido de assumir já (`SKIP_WAITING_MESSAGE`). */
export function isSkipWaitingMessage(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === SKIP_WAITING_MESSAGE.type
  );
}

/** O pedaço de `ServiceWorker` usado aqui. */
export interface UpdaterWorker {
  readonly state: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', listener: () => void): void;
}

/** O pedaço de `ServiceWorkerRegistration` usado aqui. */
export interface UpdaterRegistration {
  readonly waiting: UpdaterWorker | null;
  readonly installing: UpdaterWorker | null;
  addEventListener(type: 'updatefound', listener: () => void): void;
  update(): Promise<unknown>;
}

/** O pedaço de `ServiceWorkerContainer` usado aqui. */
export interface UpdaterContainer {
  readonly ready: Promise<UpdaterRegistration>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
}

export interface ServiceWorkerUpdater {
  /** Começa a acompanhar o registro (espera o `ready`). */
  start(): Promise<void>;
  /** `true` enquanto a aba tem algo que um recarregamento perderia (resenha em memória, leitura em andamento). */
  setBusy(busy: boolean): void;
  /** Pergunta ao servidor se há versão nova (ex.: quando a aba volta a ficar visível no celular). */
  check(): void;
}

export function createServiceWorkerUpdater(
  container: UpdaterContainer,
  reload: () => void,
): ServiceWorkerUpdater {
  let busy = false;
  let requested = false;
  let registration: UpdaterRegistration | null = null;

  function apply(): void {
    const waiting = registration?.waiting;
    if (!waiting || busy || requested) return;
    requested = true;
    waiting.postMessage(SKIP_WAITING_MESSAGE);
  }

  // Só recarrega se foi esta aba que pediu a troca (a primeira instalação não dispara `controllerchange`:
  // o `sw.ts` não usa `clients.claim`).
  container.addEventListener('controllerchange', () => {
    if (requested) reload();
  });

  function watchInstalling(worker: UpdaterWorker | null): void {
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') apply();
    });
  }

  return {
    async start() {
      const reg = await container.ready;
      registration = reg;
      reg.addEventListener('updatefound', () => watchInstalling(reg.installing));
      // O navegador procura versão nova a cada navegação e pode ter começado a instalar antes deste ponto.
      watchInstalling(reg.installing);
      apply();
    },
    setBusy(next) {
      busy = next;
      apply();
    },
    check() {
      // Falha de rede ao procurar versão nova não é erro para a pessoa: tenta de novo na próxima vez.
      registration?.update().catch(() => undefined);
      apply();
    },
  };
}
