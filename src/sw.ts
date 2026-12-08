/**
 * Service worker da Resenha (estratégia `injectManifest` do `vite-plugin-pwa`).
 *
 * - App shell offline-first: tudo o que o build gera (HTML, JS, CSS, worker, ícones) vai para o precache, e
 *   qualquer navegação (rotas da SPA) é respondida com o `index.html` do precache.
 * - Nada de cache de rede em tempo de execução, nem de armazenamento de conversa: o app não busca nada fora do
 *   próprio site e a conversa só existe na memória da aba.
 * - Sem share target do Android (ver `src/pwa/manifest.ts`).
 *
 * Atualização: a versão nova espera todas as abas fecharem (sem `skipWaiting`), para não recarregar a página
 * no meio de uma resenha que só existe em memória.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
