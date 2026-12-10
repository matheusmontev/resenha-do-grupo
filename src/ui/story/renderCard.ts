/**
 * Gera o PNG de um card e entrega para a pessoa (Web Share API com arquivo ou download).
 * Tudo acontece no aparelho: nenhum dado sai por rede.
 */
import { buildPdf, type PdfImagePage } from '../../core/share/pdf.ts';
import {
  CARD_DISPLAY_FONT_FAMILY,
  CARD_FONT_FAMILY,
  CARD_HEIGHT,
  CARD_WIDTH,
  drawCard,
  type StoryCard,
} from '../../core/share/image.ts';

/** Espera as fontes do card (pesos usados no desenho) estarem prontas. Sem a API de fontes, segue. */
async function waitForFonts(doc: Document): Promise<void> {
  const fonts = doc.fonts as FontFaceSet | undefined;
  if (!fonts) return;
  try {
    const families = [CARD_FONT_FAMILY, CARD_DISPLAY_FONT_FAMILY];
    await Promise.all(
      families.flatMap((family) => [400, 700, 900].map((w) => fonts.load(`${w} 48px ${family}`))),
    );
    await fonts.ready;
  } catch {
    // Fonte que não carregou não impede o card: o canvas usa a próxima da pilha.
  }
}

/** Desenha o card num canvas 1080 × 1920 (fontes prontas). */
async function drawCardCanvas(
  card: StoryCard,
  position: { index: number; total: number } | undefined,
  doc: Document,
): Promise<HTMLCanvasElement> {
  await waitForFonts(doc);
  const canvas = doc.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não conseguiu desenhar o card.');
  drawCard(ctx, card, position);
  return canvas;
}

/** Converte o canvas num Blob do tipo pedido. */
function canvasToBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Este navegador não conseguiu gerar a imagem do card.'));
      },
      type,
      0.92,
    );
  });
}

/** Desenha o card num canvas 1080 × 1920 e devolve o PNG. */
export async function renderCardPng(
  card: StoryCard,
  position?: { index: number; total: number },
  doc: Document = document,
): Promise<Blob> {
  return canvasToBlob(await drawCardCanvas(card, position, doc), 'image/png');
}

/** Desenha o mesmo card em JPEG (o PDF guarda JPEG sem recompressão). */
async function renderCardJpeg(
  card: StoryCard,
  position: { index: number; total: number },
  doc: Document,
): Promise<Uint8Array> {
  const blob = await canvasToBlob(await drawCardCanvas(card, position, doc), 'image/jpeg');
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Um PDF com uma página por card (cada página é o card 9:16 inteiro). Tudo no aparelho; nada sai por rede.
 * Lança erro se algum card não puder ser desenhado (o PDF não sai pela metade).
 */
export async function renderCardsPdf(cards: readonly StoryCard[], doc: Document = document): Promise<Blob> {
  const pages: PdfImagePage[] = [];
  for (const [index, card] of cards.entries()) {
    const jpeg = await renderCardJpeg(card, { index, total: cards.length }, doc);
    pages.push({ jpeg, width: CARD_WIDTH, height: CARD_HEIGHT });
  }
  return new Blob([buildPdf(pages)], { type: 'application/pdf' });
}

/**
 * - `shared`: foi para a janela de compartilhar;
 * - `downloaded`: o navegador não compartilha arquivos, então baixou;
 * - `share_failed`: o navegador recusou ou o compartilhamento falhou, então baixou;
 * - `cancelled`: a pessoa fechou a janela de compartilhar (nada foi baixado).
 */
export type DeliveryResult = 'shared' | 'downloaded' | 'share_failed' | 'cancelled';

/** Baixa o arquivo pelo navegador (link temporário com `download`). */
export function downloadBlob(blob: Blob, fileName: string, doc: Document = document): void {
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  doc.body.append(a);
  a.click();
  a.remove();
  // Alguns navegadores ainda estão lendo o arquivo logo após o clique.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Compartilha o PNG pela Web Share API (com arquivo) quando o navegador aceita `canShare({ files })`;
 * senão, baixa. Se a pessoa fechar a janela de compartilhar, não baixa nada (`cancelled`). Se o
 * compartilhamento falhar por outro motivo (ex.: o navegador recusou por tempo de gesto), baixa.
 */
export async function shareOrDownload(
  blob: Blob,
  fileName: string,
  title: string,
  nav: Navigator = navigator,
  doc: Document = document,
): Promise<DeliveryResult> {
  const file = new File([blob], fileName, { type: 'image/png' });
  const data: ShareData = { files: [file], title };
  let canShare: boolean;
  try {
    canShare = typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare(data);
  } catch {
    // `canShare` que lança (implementação antiga/parcial) = sem suporte: vai para o download.
    canShare = false;
  }
  if (canShare) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Outros erros (NotAllowedError, falha do sistema): cai para o download, avisando que foi recusa.
      downloadBlob(blob, fileName, doc);
      return 'share_failed';
    }
  }
  downloadBlob(blob, fileName, doc);
  return 'downloaded';
}
