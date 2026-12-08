/**
 * Web App Manifest da PWA (usado por `vite-plugin-pwa` em `vite.config.ts` e conferido nos testes).
 * Ícones em `public/icons/`, gerados por `scripts/gerar-identidade.ts`.
 */
import type { ManifestOptions } from 'vite-plugin-pwa';
import { SHARE_ACCEPT, SHARE_ACTION, SHARE_FILE_FIELD } from './shareTarget.ts';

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
  share_target: {
    action: SHARE_ACTION,
    method: 'POST',
    enctype: 'multipart/form-data',
    params: {
      title: 'titulo',
      text: 'texto',
      files: [{ name: SHARE_FILE_FIELD, accept: [...SHARE_ACCEPT] }],
    },
  },
} satisfies Partial<ManifestOptions>;
