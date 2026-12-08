/**
 * Service worker da Resenha (estratégia `injectManifest` do `vite-plugin-pwa`).
 *
 * - App shell offline-first: tudo o que o build gera (HTML, JS, CSS, worker, ícones) vai para o precache, e
 *   qualquer navegação (rotas da SPA) é respondida com o `index.html` do precache.
 * - Nada de cache de rede em tempo de execução, nem de armazenamento de conversa: o app não busca nada fora do
 *   próprio site e a conversa só existe na memória da aba.
 * - Sem share target do Android (ver `src/pwa/manifest.ts`).
 *
 * Atualização: a versão nova não assume sozinha (sem `skipWaiting` automático). Ela assume quando todas as abas
 * fecham OU quando uma página pede (`SKIP_WAITING_MESSAGE`). A página só pede quando não tem nada a perder:
 * nenhuma resenha em memória e nenhuma leitura em andamento (ver `src/pwa/updater.ts`). Sem isso, no celular,
 * a aba nunca fechava e a pessoa ficava presa na versão antiga mesmo recarregando.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { isSkipWaitingMessage } from './pwa/updater.ts';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

self.addEventListener('message', (event) => {
  if (isSkipWaitingMessage(event.data)) void self.skipWaiting();
});
