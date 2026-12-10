// Testes rodam fora de UTC: uso acidental de hora local (getHours, toLocaleString sem timeZone) quebra aqui e no CI.
process.env.TZ ||= 'Asia/Tokyo';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { manifest } from './src/pwa/manifest.ts';

/**
 * Endereço público do site, para as meta tags de compartilhamento (`og:image` precisa de URL absoluta).
 * Na Vercel vem de `VERCEL_PROJECT_PRODUCTION_URL` (domínio de produção, sem `https://`); dá para forçar com
 * `SITE_URL`. Sem nenhum dos dois (local, CI), as meta tags ficam com caminho relativo.
 */
function siteUrl(): string | null {
  const raw = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!raw) return null;
  return (/^https?:\/\//.test(raw) ? raw : `https://${raw}`).replace(/\/+$/, '');
}

/**
 * - Torna absolutas as URLs de `og:image`/`twitter:image` e acrescenta `og:url` quando o endereço é conhecido.
 * - Gera `404.html` (cópia do `index.html`): a Vercel o serve, com status 404, para caminhos fora das rotas,
 *   e o app mostra a própria página "não encontrada".
 */
function siteMeta(): Plugin {
  return {
    name: 'resenha:site-meta',
    enforce: 'post',
    transformIndexHtml(html) {
      const base = siteUrl();
      if (!base) return html;
      return html
        .replace(/content="\/og-image\.png"/g, `content="${base}/og-image.png"`)
        .replace(
          '<meta property="og:type"',
          `<meta property="og:url" content="${base}/" />\n    <meta property="og:type"`,
        );
    },
    generateBundle(_options, bundle) {
      const index = bundle['index.html'];
      if (index?.type === 'asset') {
        this.emitFile({ type: 'asset', fileName: '404.html', source: index.source });
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    siteMeta(),
    // PWA: manifest + service worker próprio (`src/sw.ts`, estratégia injectManifest).
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Sem prompt de atualização: a página ativa a versão nova sozinha quando é seguro (ver src/pwa/updater.ts).
      registerType: 'prompt',
      injectRegister: 'script-defer',
      manifest,
      injectManifest: {
        // Precache do app shell; a imagem OG só serve a quem compartilha o link (não vai para o aparelho).
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        globIgnores: ['og-image.png', '404.html'],
      },
      devOptions: { enabled: false },
    }),
  ],
  worker: {
    format: 'es',
  },
  test: {
    projects: [
      {
        // Núcleo (parser, estatísticas, troféus, link): sem DOM, como no Web Worker.
        extends: true,
        test: {
          name: 'core',
          environment: 'node',
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'scripts/**/*.test.ts'],
        },
      },
      {
        // Componentes React: jsdom + Testing Library.
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx', 'tests/**/*.test.tsx'],
          setupFiles: ['./tests/setup-ui.ts'],
          // O relatório completo em jsdom é grande e consultas por papel (getByRole) são caras: com a máquina
          // carregada (vários processos ao mesmo tempo), 5 s por teste não bastava e os testes falhavam por tempo.
          testTimeout: 30_000,
        },
      },
    ],
  },
});
