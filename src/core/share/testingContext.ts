/**
 * Contexto 2D falso que grava as chamadas, para testes (núcleo e UI). Só para testes: não importe em páginas.
 * `measureText` aproxima a largura por `nº de caracteres × tamanho da fonte × 0,55`.
 */
import type { CardContext } from './image.ts';

export interface RecordingContext extends CardContext {
  /** Textos desenhados com `fillText`, na ordem. */
  texts: { text: string; x: number; y: number; font: string }[];
  /** Retângulos preenchidos com `fillRect`. */
  rects: { x: number; y: number; w: number; h: number; fill: string }[];
}

function fontSize(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font);
  return match ? Number(match[1]) : 10;
}

export function createRecordingContext(): RecordingContext {
  const ctx: RecordingContext = {
    texts: [],
    rects: [],
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    fill() {},
    stroke() {},
    fillRect(x, y, w, h) {
      ctx.rects.push({ x, y, w, h, fill: String(ctx.fillStyle) });
    },
    fillText(text, x, y) {
      ctx.texts.push({ text, x, y, font: ctx.font });
    },
    measureText(text) {
      return { width: Array.from(text).length * fontSize(ctx.font) * 0.55 };
    },
  };
  return ctx;
}
