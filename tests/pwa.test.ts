/**
 * PWA e deploy: manifest (share target e ícones), arquivos de identidade visual, `vercel.json` e o build
 * gerando o service worker. Roda em Node (projeto `core`).
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { manifest } from '../src/pwa/manifest.ts';
import { SHARE_ACTION, SHARE_FILE_FIELD, SHARE_REDIRECT } from '../src/pwa/shareTarget.ts';

const ROOT = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path));

/** Largura e altura do cabeçalho IHDR de um PNG. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Rotas do app (tabela em `src/App.tsx`). Mudou lá? Mude aqui e no `vercel.json`. */
const APP_ROUTES = [
  '/estudio',
  '/relatorio',
  '/exemplo',
  '/exemplo/dupla',
  '/r',
  '/privacidade',
  '/termos',
  '/faq',
];

describe('manifest', () => {
  it('é instalável: nome, start_url, display e ícones 192/512/maskable', () => {
    expect(manifest.name).toBe('Resenha do Grupo');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    const bySize = (size: string, purpose: string) =>
      manifest.icons.find((icon) => icon.sizes === size && icon.purpose === purpose);
    expect(bySize('192x192', 'any')).toBeDefined();
    expect(bySize('512x512', 'any')).toBeDefined();
    expect(bySize('512x512', 'maskable')).toBeDefined();
  });

  it('cada ícone existe em public/ com as dimensões declaradas', () => {
    for (const icon of manifest.icons) {
      const { width, height } = pngSize(read(join('public', icon.src)));
      expect(`${width}x${height}`).toBe(icon.sizes);
    }
  });

  it('share_target: POST multipart aceitando .txt, .zip, text/plain e application/zip', () => {
    const target = manifest.share_target;
    expect(target.action).toBe(SHARE_ACTION);
    expect(target.method).toBe('POST');
    expect(target.enctype).toBe('multipart/form-data');
    const files = target.params.files;
    expect(files).toHaveLength(1);
    expect(files[0]?.name).toBe(SHARE_FILE_FIELD);
    expect(files[0]?.accept).toEqual(
      expect.arrayContaining(['.txt', '.zip', 'text/plain', 'application/zip']),
    );
  });
});

describe('identidade visual', () => {
  it('OG 1200×630, apple-touch-icon 180×180, favicon e logo SVG sem URLs externas', () => {
    expect(pngSize(read('public/og-image.png'))).toEqual({ width: 1200, height: 630 });
    expect(pngSize(read('public/icons/apple-touch-icon.png'))).toEqual({ width: 180, height: 180 });
    for (const svg of ['public/favicon.svg', 'public/logo.svg']) {
      const text = read(svg).toString('utf8');
      expect(text).toMatch(/^<svg /);
      // Só o namespace do SVG; nenhum recurso externo.
      expect(text.replaceAll('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:\/\//);
    }
  });

  it('index.html: meta de SEO/OG apontando para arquivos do próprio site', () => {
    const html = read('index.html').toString('utf8');
    for (const tag of ['og:title', 'og:description', 'og:image', 'twitter:card', 'description']) {
      expect(html).toContain(`"${tag}"`);
    }
    expect(html).toContain('href="/favicon.svg"');
    expect(html).toContain('href="/icons/apple-touch-icon.png"');
    expect(html).not.toMatch(/https?:\/\//);
  });
});

describe('vercel.json', () => {
  const config = JSON.parse(read('vercel.json').toString('utf8')) as {
    rewrites: { source: string; destination: string }[];
    redirects: { source: string; destination: string; statusCode: number }[];
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };

  it('reescreve todas as rotas da SPA para o index.html, sem pegar sw.js nem assets', () => {
    const sources = config.rewrites.map((rewrite) => rewrite.source);
    expect(sources.toSorted()).toEqual(APP_ROUTES.toSorted());
    for (const rewrite of config.rewrites) expect(rewrite.destination).toBe('/index.html');
    for (const file of ['/sw.js', '/assets/index.js', '/manifest.webmanifest', '/icons/icon-192.png']) {
      expect(sources).not.toContain(file);
    }
  });

  it('POST de /compartilhar sem service worker cai no Estúdio (303, que vira GET)', () => {
    expect(config.redirects).toContainEqual({
      source: SHARE_ACTION,
      destination: SHARE_REDIRECT,
      statusCode: 303,
    });
  });

  it('CSP só com a própria origem (sem CDN) e cabeçalhos de segurança', () => {
    const all = config.headers.find((entry) => entry.source === '/(.*)')?.headers ?? [];
    const get = (key: string) => all.find((header) => header.key === key)?.value;
    const csp = get('Content-Security-Policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/https?:|\*/);
    expect(get('X-Content-Type-Options')).toBe('nosniff');
    expect(get('Referrer-Policy')).toBeDefined();
    const sw = config.headers.find((entry) => entry.source === '/sw.js')?.headers ?? [];
    expect(sw).toContainEqual({ key: 'Cache-Control', value: 'no-cache' });
  });
});

describe('build', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'resenha-build-'));
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  it('gera sw.js com precache do app shell, manifest com share_target e 404.html', async () => {
    const { build } = await import('vite');
    await build({
      root: ROOT,
      configFile: join(ROOT, 'vite.config.ts'),
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
    });

    const sw = readFileSync(join(outDir, 'sw.js'), 'utf8');
    expect(sw).toContain('index.html');
    expect(sw).toContain(SHARE_ACTION);
    expect(sw).not.toContain('self.__WB_MANIFEST');
    expect(sw).not.toContain('og-image.png');

    const built = JSON.parse(readFileSync(join(outDir, 'manifest.webmanifest'), 'utf8')) as typeof manifest;
    expect(built.share_target.action).toBe(SHARE_ACTION);
    expect(built.icons).toHaveLength(3);

    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('registerSW.js');
    expect(existsSync(join(outDir, '404.html'))).toBe(true);
    expect(existsSync(join(outDir, 'icons', 'icon-maskable-512.png'))).toBe(true);
  }, 180_000);
});
