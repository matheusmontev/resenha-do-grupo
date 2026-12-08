import { createServiceWorkerUpdater, type ServiceWorkerUpdater } from '../../pwa/updater.ts';

let updater: ServiceWorkerUpdater | null = null;

/** Liga a atualização automática da PWA (ver `src/pwa/updater.ts`). Sem service worker, não faz nada. */
export function startServiceWorkerUpdates(): void {
  if (updater !== null || !('serviceWorker' in navigator)) return;
  const current = createServiceWorkerUpdater(navigator.serviceWorker, () => window.location.reload());
  updater = current;
  void current.start();
  // No celular a aba fica aberta por dias: ao voltar para ela, procura versão nova.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') current.check();
  });
}

/** Avisa se a aba tem algo que um recarregamento perderia (o `App` chama a cada mudança). */
export function setUpdateBusy(busy: boolean): void {
  updater?.setBusy(busy);
}
