/**
 * PWA e deploy: manifest (share target e ícones), arquivos de identidade visual, `vercel.json` e o build
 * gerando o service worker. Roda em Node (projeto `core`).
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { manifest } from '../src/pwa/manifest.ts';
import { ROUTE_PATHS } from '../src/routes.ts';

const ROOT = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path));

/** Largura e altura do cabeçalho IHDR de um PNG. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Rotas que a Vercel precisa reescrever: todas as do app menos `/` (servido como `index.html`). */
const SPA_REWRITES = ROUTE_PATHS.filter((path) => path !== '/');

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

  it('sem share_target: o arquivo nunca é enviado num POST para o site', () => {
    expect(manifest).not.toHaveProperty('share_target');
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
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };

  it('reescreve todas as rotas da SPA para o index.html, sem pegar sw.js nem assets', () => {
    const sources = config.rewrites.map((rewrite) => rewrite.source);
    expect(sources.toSorted()).toEqual(SPA_REWRITES.toSorted());
    for (const rewrite of config.rewrites) expect(rewrite.destination).toBe('/index.html');
    for (const file of ['/sw.js', '/assets/index.js', '/manifest.webmanifest', '/icons/icon-192.png']) {
      expect(sources).not.toContain(file);
    }
  });

  it('nenhum caminho de share target (sem redirect nem rewrite de /compartilhar)', () => {
    expect(JSON.stringify(config)).not.toContain('compartilh');
  });

  it('CSP só com a própria origem (sem CDN) e cabeçalhos de segurança', () => {
    const all = config.headers.find((entry) => entry.source === '/(.*)')?.headers ?? [];
    const get = (key: string) => all.find((header) => header.key === key)?.value;
    const csp = get('Content-Security-Policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self';");
    const directive = (name: string) =>
      csp
        .split(';')
        .map((part) => part.trim().split(/\s+/))
        .find(([key]) => key === name)
        ?.slice(1) ?? [];
    expect(directive('worker-src')).toEqual(expect.arrayContaining(["'self'", 'blob:']));
    // Cards PNG (T7): o canvas gera `blob:`/`data:`, mostrados em <img> e lidos com fetch.
    for (const name of ['img-src', 'connect-src']) {
      expect(directive(name)).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:']));
    }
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

  it('gera sw.js com precache do app shell, manifest sem share_target e 404.html', async () => {
    const { build } = await import('vite');
    await build({
      root: ROOT,
      configFile: join(ROOT, 'vite.config.ts'),
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
    });

    const sw = readFileSync(join(outDir, 'sw.js'), 'utf8');
    expect(sw).toContain('index.html');
    // Sem share target: o worker não trata POST nem guarda arquivos.
    expect(sw).not.toContain('compartilh');
    expect(sw).not.toContain('self.__WB_MANIFEST');
    expect(sw).not.toContain('og-image.png');

    const built = JSON.parse(readFileSync(join(outDir, 'manifest.webmanifest'), 'utf8')) as typeof manifest;
    expect(built).not.toHaveProperty('share_target');
    expect(built.icons).toHaveLength(3);

    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('registerSW.js');
    expect(existsSync(join(outDir, '404.html'))).toBe(true);
    expect(existsSync(join(outDir, 'icons', 'icon-maskable-512.png'))).toBe(true);
  }, 180_000);
});
