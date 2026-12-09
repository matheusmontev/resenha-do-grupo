import { describe, expect, it } from 'vitest';
import { buildPdf, type PdfImagePage } from './pdf.ts';

/** Bytes → string latin1 (1 char por byte) para inspecionar a estrutura do PDF. */
function asText(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
}

const JPEG_A = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22, 0xff, 0xd9]);
const JPEG_B = Uint8Array.from([0xff, 0xd8, 0xaa, 0xbb, 0xcc, 0xff, 0xd9]);

function page(jpeg: Uint8Array, width = 1080, height = 1920): PdfImagePage {
  return { jpeg, width, height };
}

describe('buildPdf', () => {
  it('começa com o cabeçalho PDF e termina com %%EOF', () => {
    const text = asText(buildPdf([page(JPEG_A)]));
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
  });

  it('gera uma página por imagem, com a contagem certa', () => {
    const text = asText(buildPdf([page(JPEG_A), page(JPEG_B), page(JPEG_A)]));
    expect(text).toContain('/Count 3');
    expect(text.match(/\/Type \/Page /g)).toHaveLength(3);
    expect(text).toContain('/Kids [3 0 R 6 0 R 9 0 R]');
  });

  it('usa a imagem como DCTDecode com as dimensões da página em pontos', () => {
    const text = asText(buildPdf([page(JPEG_A, 1080, 1920)]));
    expect(text).toContain('/MediaBox [0 0 1080 1920]');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('/Width 1080 /Height 1920');
    expect(text).toContain(`/Length ${JPEG_A.length}`);
  });

  it('embute os bytes do JPEG sem alterar nada', () => {
    const bytes = buildPdf([page(JPEG_B)]);
    const hay = Array.from(bytes);
    const needle = Array.from(JPEG_B);
    const found = hay.some((_, i) => needle.every((b, k) => hay[i + k] === b));
    expect(found).toBe(true);
  });

  it('o xref aponta para o começo de cada objeto (e o startxref para o xref)', () => {
    const bytes = buildPdf([page(JPEG_A), page(JPEG_B)]);
    const text = asText(bytes);
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');

    const entries = text.slice(startxref).split('\n');
    const size = Number(/0 (\d+)/.exec(entries[1] ?? '')?.[1]);
    expect(size).toBe(3 + 3 * 2);
    for (let id = 1; id < size; id++) {
      // entries[0] = "xref", [1] = "0 N", [2] = entrada livre do objeto 0; o objeto `id` fica em [2 + id].
      const line = entries[2 + id] ?? '';
      expect(line).toHaveLength(19); // 10 dígitos + " 00000 n " (sem o \n: 20 bytes com ele)
      const offset = Number(line.slice(0, 10));
      expect(text.startsWith(`${id} 0 obj`, offset)).toBe(true);
    }
  });

  it('recusa PDF sem páginas, dimensões inválidas e JPEG vazio', () => {
    expect(() => buildPdf([])).toThrow(/pelo menos uma página/);
    expect(() => buildPdf([page(JPEG_A, 0, 10)])).toThrow(/dimensões inválidas/);
    expect(() => buildPdf([page(JPEG_A, 10.5, 10)])).toThrow(/dimensões inválidas/);
    expect(() => buildPdf([page(new Uint8Array(0))])).toThrow(/JPEG vazio/);
  });
});
