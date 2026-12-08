/**
 * Web App Manifest da PWA (usado por `vite-plugin-pwa` em `vite.config.ts` e conferido nos testes).
 * Ícones em `public/icons/`, gerados por `scripts/gerar-identidade.ts`.
 *
 * SEM `share_target` de propósito: o share target do Android entrega o arquivo num POST para o site. Se o
 * service worker não estiver ativo naquele momento (dados do site limpos com o app ainda instalado, worker
 * desregistrado, falha na instalação), o navegador envia a conversa inteira para a hospedagem antes de qualquer
 * resposta, e não há como impedir isso do lado do site. Como a regra do projeto é "nenhuma requisição de rede
 * leva conteúdo da conversa", o arquivo entra só pelo Estúdio (seletor ou arrastar), sempre lido no aparelho.
 */
import type { ManifestOptions } from 'vite-plugin-pwa';

export const manifest = {
  id: '/',
  name: 'Resenha do Grupo',
  short_name: 'Resenha',
  description:
    'A retrospectiva da sua conversa do WhatsApp: pódio, gráficos e troféus, processados no seu aparelho.',
  lang: 'pt-BR',
  dir: 'ltr',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#fff7ed',
  theme_color: '#7c3aed',
  categories: ['entertainment', 'social', 'utilities'],
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
} satisfies Partial<ManifestOptions>;
