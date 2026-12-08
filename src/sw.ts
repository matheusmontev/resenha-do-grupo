/**
 * Service worker da Resenha (estratégia `injectManifest` do `vite-plugin-pwa`).
 *
 * - App shell offline-first: tudo o que o build gera (HTML, JS, CSS, worker, ícones) vai para o precache, e
 *   qualquer navegação (rotas da SPA) é respondida com o `index.html` do precache.
 * - Share target do Android: o POST de `/compartilhar` é tratado aqui, sem servidor (ver `src/pwa/shareTarget.ts`).
 * - Nada de cache de rede em tempo de execução: o app não busca nada fora do próprio site.
 *
 * Atualização: a versão nova espera todas as abas fecharem (sem `skipWaiting`), para não recarregar a página
 * no meio de uma resenha que só existe em memória.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { handleShareTarget, isShareTargetRequest } from './pwa/shareTarget.ts';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

// Registrado antes do Workbox: o POST do share target nunca deve chegar à rede.
self.addEventListener('fetch', (event) => {
  if (isShareTargetRequest(event.request, self.location.origin)) {
    event.respondWith(handleShareTarget(event.request, self.caches, self.location.origin));
  }
});

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
