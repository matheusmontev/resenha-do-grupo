/**
 * Escritor de PDF mínimo (sem dependências): cada página é **uma imagem JPEG** ocupando a página inteira.
 *
 * Puro e sem DOM: recebe os bytes do JPEG já gerados pela UI (`canvas.toBlob`) e devolve o arquivo.
 * Usa `/DCTDecode`, então o JPEG entra sem recompressão. O tamanho da página é o da imagem em pontos
 * (1 px = 1 pt), o que mantém a proporção 9:16 dos cards.
 *
 * Privacidade: tudo acontece no aparelho; o PDF nunca passa por rede.
 */

export interface PdfImagePage {
  /** Bytes de um JPEG (RGB, 8 bits, sem canal alfa). */
  jpeg: Uint8Array;
  /** Largura da imagem em pixels (= pontos da página). Inteiro > 0. */
  width: number;
  /** Altura da imagem em pixels (= pontos da página). Inteiro > 0. */
  height: number;
}

/** Texto ASCII para bytes (todo o conteúdo textual do PDF é ASCII). */
function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

/** Monta o PDF. Lança `Error` se não houver páginas ou se alguma dimensão/JPEG for inválido. */
export function buildPdf(pages: readonly PdfImagePage[]): Uint8Array<ArrayBuffer> {
  if (pages.length === 0) throw new Error('buildPdf: o PDF precisa de pelo menos uma página.');
  pages.forEach((page, i) => {
    if (
      !Number.isInteger(page.width) ||
      !Number.isInteger(page.height) ||
      page.width <= 0 ||
      page.height <= 0
    ) {
      throw new Error(`buildPdf: dimensões inválidas na página ${i + 1}.`);
    }
    if (page.jpeg.length === 0) throw new Error(`buildPdf: JPEG vazio na página ${i + 1}.`);
  });

  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (part: Uint8Array | string) => {
    const bytes = typeof part === 'string' ? ascii(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };

  // Numeração: 1 = catálogo, 2 = árvore de páginas, e para cada página 3 objetos (página, conteúdo, imagem).
  const offsets: number[] = [];
  const object = (id: number, ...parts: Array<Uint8Array | string>) => {
    offsets[id - 1] = length;
    push(`${id} 0 obj\n`);
    parts.forEach(push);
    push('\nendobj\n');
  };

  const pageId = (i: number) => 3 + 3 * i;
  push('%PDF-1.4\n');
  // Comentário binário (bytes > 127) avisa que o arquivo tem conteúdo binário.
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = pages.map((_, i) => `${pageId(i)} 0 R`).join(' ');
  object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);

  pages.forEach((page, i) => {
    const id = pageId(i);
    const contentId = id + 1;
    const imageId = id + 2;
    const name = `Im${i + 1}`;
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] ` +
        `/Resources << /XObject << /${name} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    const content = `q ${page.width} 0 0 ${page.height} 0 0 cm /${name} Do Q\n`;
    object(contentId, `<< /Length ${content.length} >>\nstream\n${content}endstream`);
    object(
      imageId,
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
      '\nendstream',
    );
  });

  const size = 3 + 3 * pages.length;
  const xrefOffset = length;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let id = 1; id < size; id++) {
    xref += `${String(offsets[id - 1]).padStart(10, '0')} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
