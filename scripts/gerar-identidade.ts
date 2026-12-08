/**
 * Gera a identidade visual (logo, favicon, ícones da PWA e imagem OG) a partir de SVG desenhado à mão.
 *
 *   node scripts/gerar-identidade.ts
 *
 * Os arquivos gerados ficam em `public/` e SÃO commitados; rode de novo só ao mudar o desenho.
 * Símbolo: balão de conversa amarelo de "figurinha" (borda preta grossa + sombra dura) com barrinhas de
 * gráfico subindo — a conversa virando retrospectiva — sobre o roxo da marca, com confetes.
 * Cores: tokens de `src/ui/theme.css`. Rasterização com `@resvg/resvg-js` (devDependency, só aqui).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const C = {
  primary: '#7c3aed',
  primaryStrong: '#5b21b6',
  orange: '#f97316',
  yellow: '#fde047',
  pink: '#ec4899',
  cyan: '#06b6d4',
  cream: '#fff7ed',
  ink: '#1c1917',
  white: '#ffffff',
};

const BUBBLE =
  'M152 120H360A40 40 0 0 1 400 160V296A40 40 0 0 1 360 336H236L160 396L176 336H152A40 40 0 0 1 112 296V160A40 40 0 0 1 152 120Z';

function sparkle(cx: number, cy: number, r: number): string {
  const k = r * 0.28;
  return `M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`;
}

/** Símbolo num quadro de 512×512 (sem fundo). */
function symbol(): string {
  const bars = [
    { x: 160, h: 62, fill: C.orange },
    { x: 230, h: 102, fill: C.pink },
    { x: 300, h: 140, fill: C.cyan },
  ];
  const base = 300;
  return [
    // Confetes
    `<circle cx="92" cy="150" r="16" fill="${C.orange}" stroke="${C.ink}" stroke-width="8"/>`,
    `<rect x="408" y="340" width="34" height="34" rx="6" transform="rotate(20 425 357)" fill="${C.cyan}" stroke="${C.ink}" stroke-width="8"/>`,
    `<circle cx="96" cy="400" r="11" fill="${C.pink}" stroke="${C.ink}" stroke-width="7"/>`,
    // Balão com sombra dura
    `<path d="${BUBBLE}" transform="translate(16 16)" fill="${C.ink}"/>`,
    `<path d="${BUBBLE}" fill="${C.yellow}" stroke="${C.ink}" stroke-width="14" stroke-linejoin="round"/>`,
    // Barrinhas de gráfico
    ...bars.map(
      (b) =>
        `<rect x="${b.x}" y="${base - b.h}" width="52" height="${b.h}" rx="10" fill="${b.fill}" stroke="${C.ink}" stroke-width="10"/>`,
    ),
    `<path d="M146 ${base + 5}H366" stroke="${C.ink}" stroke-width="10" stroke-linecap="round"/>`,
    // Brilho
    `<path d="${sparkle(404, 116, 46)}" fill="${C.white}" stroke="${C.ink}" stroke-width="10" stroke-linejoin="round"/>`,
  ].join('');
}

/** Ícone quadrado: fundo roxo (arredondado ou cheio) e o símbolo escalado ao redor do centro. */
function icon(opts: { rounded: boolean; scale: number }): string {
  const bg = opts.rounded
    ? `<rect width="512" height="512" rx="112" fill="${C.primary}"/>`
    : `<rect width="512" height="512" fill="${C.primary}"/>`;
  const t = (512 * (1 - opts.scale)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}<g transform="translate(${t} ${t}) scale(${opts.scale})">${symbol()}</g></svg>`;
}

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

function logo(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 160">
<g transform="translate(8 8) scale(0.28125)"><rect width="512" height="512" rx="112" fill="${C.primary}"/>${symbol()}</g>
<text x="180" y="104" font-family="${FONT}" font-size="72" font-weight="900" letter-spacing="-2" fill="${C.primary}">Resenha <tspan fill="${C.ink}">do Grupo</tspan></text>
</svg>`;
}

function og(): string {
  const confetti = [
    `<circle cx="70" cy="80" r="22" fill="${C.yellow}" stroke="${C.ink}" stroke-width="6"/>`,
    `<circle cx="1130" cy="560" r="26" fill="${C.pink}" stroke="${C.ink}" stroke-width="6"/>`,
    `<rect x="1090" y="60" width="40" height="40" rx="8" transform="rotate(18 1110 80)" fill="${C.cyan}" stroke="${C.ink}" stroke-width="6"/>`,
    `<path d="${sparkle(470, 560, 30)}" fill="${C.orange}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/>`,
  ].join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${C.cream}"/>
<path d="M0 630L0 520Q300 470 600 540T1200 500V630Z" fill="${C.yellow}" opacity="0.55"/>
${confetti}
<g transform="translate(100 135)">
  <rect x="12" y="12" width="360" height="360" rx="80" fill="${C.ink}"/>
  <g transform="scale(0.703125)"><rect width="512" height="512" rx="114" fill="${C.primary}" stroke="${C.ink}" stroke-width="8"/>${symbol()}</g>
</g>
<g font-family="${FONT}" fill="${C.ink}">
  <text x="530" y="250" font-size="112" font-weight="900" letter-spacing="-4" fill="${C.primary}">Resenha</text>
  <text x="530" y="360" font-size="112" font-weight="900" letter-spacing="-4">do Grupo</text>
  <text x="534" y="430" font-size="34" font-weight="600">A retrospectiva da sua conversa,</text>
  <text x="534" y="474" font-size="34" font-weight="600">feita no seu aparelho.</text>
</g>
</svg>`;
}

function png(svg: string, width: number): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: true, defaultFontFamily: 'Arial' },
  });
  return resvg.render().asPng();
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
function out(path: string, data: string | Buffer): void {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  console.log(`public/${path} (${data.length} bytes)`);
}

const roundedIcon = icon({ rounded: true, scale: 0.92 });
// Maskable: fundo até a borda e símbolo dentro da zona segura (círculo de 80% do lado).
const maskable = icon({ rounded: false, scale: 0.66 });
// iOS arredonda sozinho; fundo cheio sem transparência.
const apple = icon({ rounded: false, scale: 0.8 });

out('favicon.svg', roundedIcon);
out('logo.svg', logo());
out('icons/icon-192.png', png(roundedIcon, 192));
out('icons/icon-512.png', png(roundedIcon, 512));
out('icons/icon-maskable-512.png', png(maskable, 512));
out('icons/apple-touch-icon.png', png(apple, 180));
out('og-image.png', png(og(), 1200));
