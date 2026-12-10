/**
 * Cards PNG do modo story (Tarefa 7): modelo do card e desenho em canvas 2D.
 *
 * Puro e sem DOM: recebe um contexto 2D já criado (canvas do documento ou `OffscreenCanvas`) e desenha um
 * card 1080 × 1920 (9:16). Quem cria o canvas, espera as fontes e gera o PNG é a UI
 * (`src/ui/story/renderCard.ts`).
 *
 * Privacidade: o card só leva o que está num `StoryCard`, que a UI monta com números, nomes, emojis, título
 * da conversa e títulos de troféus/arquétipos. Nunca palavras da conversa (`topWords`), destaques de perfil
 * nem texto de mensagens (ver `buildStoryCards`).
 */

/** Largura do card PNG, em pixels. */
export const CARD_WIDTH = 1080;
/** Altura do card PNG, em pixels. */
export const CARD_HEIGHT = 1920;

/** Telas do story, nesta ordem. */
export const STORY_SCREEN_IDS = ['capa', 'podio', 'trofeus', 'horarios', 'perfis', 'encerramento'] as const;
export type StoryScreenId = (typeof STORY_SCREEN_IDS)[number];

/** Cor de fundo de uma tela. */
export type CardTone = 'roxo' | 'laranja' | 'ciano' | 'rosa' | 'amarelo' | 'verde';

/** Uma linha de lista (pessoa no pódio, troféu, perfil, marco). */
export interface StoryRow {
  /** Emoji à esquerda. */
  emoji: string;
  /** Texto principal (nome da pessoa, título do troféu…). */
  name: string;
  /** Texto secundário (contagem, vencedor, arquétipo…). */
  value: string;
  /** Complemento opcional (percentual, valor do troféu…). */
  detail?: string;
}

/** Gráfico de colunas simples (ex.: mensagens por hora do dia). */
export interface StoryBars {
  /** Valores (não finitos ou negativos viram 0). */
  values: number[];
  /** Rótulo de cada coluna; vazio = sem rótulo. Mesmo tamanho de `values`. */
  labels: string[];
  /** Coluna destacada (-1 = nenhuma). */
  peak: number;
  /** Descrição do gráfico para leitores de tela. */
  description: string;
}

/** Conteúdo de uma tela do story, usado tanto pela tela HTML quanto pelo card PNG. */
export interface StoryCard {
  id: StoryScreenId;
  tone: CardTone;
  /** Rótulo pequeno acima do título. */
  kicker: string;
  /** Emoji grande da tela. */
  emoji: string;
  title: string;
  subtitle?: string;
  /** Número em destaque. */
  big?: { value: string; label: string };
  bars?: StoryBars;
  rows: StoryRow[];
  /** Linha final, ex.: "+12 pessoas na resenha". */
  more?: string;
}

/**
 * Cores do card. Espelham os tokens de `src/ui/theme.css` (tema claro), porque o canvas não lê variáveis CSS
 * e o card deve sair igual em tema claro ou escuro. Um teste de UI confere que todas existem no tema.
 */
export const CARD_COLORS = {
  ink: '#1c1917', // --color-text / --color-edge
  muted: '#57534e', // --color-text-muted
  paper: '#ffffff', // --color-surface
  cream: '#fff7ed', // --color-bg
  primary: '#7c3aed', // --color-primary
  accent: '#fde047', // --color-accent
  onPrimary: '#ffffff', // --color-on-primary
} as const;

/** Fundo e cor do texto de cada tom (texto escuro sobre cores claras, branco sobre o roxo: contraste AA). */
export const CARD_TONES: Record<CardTone, { bg: string; text: string; blob: string }> = {
  roxo: { bg: '#7c3aed', text: '#ffffff', blob: '#5b21b6' },
  laranja: { bg: '#f97316', text: '#1c1917', blob: '#fde047' },
  ciano: { bg: '#06b6d4', text: '#1c1917', blob: '#f5f3ff' },
  rosa: { bg: '#ec4899', text: '#1c1917', blob: '#fde047' },
  amarelo: { bg: '#fde047', text: '#1c1917', blob: '#f97316' },
  verde: { bg: '#22c55e', text: '#1c1917', blob: '#fde047' },
};

/** Pilha de fontes do sistema (igual a `--font-sans`), com fontes de emoji no fim. */
export const CARD_FONT_FAMILY =
  "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif, " +
  "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji'";

/** Títulos e números grandes usam a mesma fonte dos títulos do site (`--font-display`). */
export const CARD_DISPLAY_FONT_FAMILY = `'Bricolage Grotesque Variable', ${CARD_FONT_FAMILY}`;

/** A partir deste tamanho o texto é destaque e usa a fonte de títulos. */
const DISPLAY_MIN_SIZE = 56;

/** Fonte CSS do card: `cardFont(700, 36)` → "700 36px system-ui, …"; textos grandes ganham a de títulos. */
export function cardFont(weight: number, size: number): string {
  return `${weight} ${size}px ${size >= DISPLAY_MIN_SIZE ? CARD_DISPLAY_FONT_FAMILY : CARD_FONT_FAMILY}`;
}

/**
 * O mínimo de um contexto 2D que o desenho usa. `CanvasRenderingContext2D` e
 * `OffscreenCanvasRenderingContext2D` servem; os testes usam um contexto falso que grava as chamadas.
 */
export interface CardContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  globalAlpha: number;
  save(): void;
  restore(): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
}

/** Todos os textos de um card (para conferir privacidade e para o texto alternativo). */
export function cardTexts(card: StoryCard): string[] {
  const texts = [card.kicker, card.emoji, card.title];
  if (card.subtitle) texts.push(card.subtitle);
  if (card.big) texts.push(card.big.value, card.big.label);
  if (card.bars) texts.push(card.bars.description, ...card.bars.labels.filter(Boolean));
  for (const row of card.rows) {
    texts.push(row.emoji, row.name, row.value);
    if (row.detail) texts.push(row.detail);
  }
  if (card.more) texts.push(card.more);
  return texts;
}

/**
 * Nome amigável do arquivo: "resenha-amigos-da-facul-1-capa.png".
 * O título vira minúsculas sem acento; sem título (ou só símbolos), "resenha-conversa-…".
 */
export function cardFileName(title: string | undefined, index: number, id: StoryScreenId): string {
  return `resenha-${fileSlug(title)}-${index + 1}-${id}.png`;
}

/** Parte do nome de arquivo tirada do título da conversa: sem acento, minúscula, até 40 caracteres. */
export function fileSlug(title: string | undefined): string {
  const slug = (title ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return slug || 'conversa';
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' })
    : null;

/** Separa em grafemas (um emoji com ZWJ ou tom de pele fica inteiro). */
function graphemes(text: string): string[] {
  if (segmenter) return Array.from(segmenter.segment(text), (s) => s.segment);
  return Array.from(text);
}

/** Corta o texto com "…" até caber em `maxWidth` (com a fonte atual do contexto). */
export function fitText(ctx: Pick<CardContext, 'measureText'>, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const parts = graphemes(text);
  let lo = 0;
  let hi = parts.length;
  // Maior prefixo que cabe com a reticência.
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${parts.slice(0, mid).join('').trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? '…' : `${parts.slice(0, lo).join('').trimEnd()}…`;
}

/** Quebra o texto em até `maxLines` linhas que cabem em `maxWidth`; a última leva "…" se sobrar texto. */
export function wrapText(
  ctx: Pick<CardContext, 'measureText'>,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  let i = 0;
  for (; i < words.length; i++) {
    const word = words[i]!;
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
    current = '';
    i = words.length;
  }
  const leftover = i < words.length || current !== '';
  return lines.map((line, index) => {
    const isLast = index === lines.length - 1;
    if (isLast && leftover) return fitText(ctx, `${line}…`, maxWidth);
    return fitText(ctx, line, maxWidth);
  });
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------

const PAD = 96;
const CONTENT_W = CARD_WIDTH - PAD * 2;
/** Linha de base da 1ª linha do rodapé (são duas). */
const FOOTER_Y = CARD_HEIGHT - 108;
/** Rodapé fixo, em duas linhas curtas para nunca cortar. */
export const CARD_FOOTER = ['Feito na Resenha do Grupo', 'a conversa não saiu do aparelho'] as const;
/** Linha com valor e complemento juntos. */
const ROW_H = 130;
/** Linha alta: o complemento não coube ao lado do valor e vai para uma 3ª linha. */
const ROW_H_TALL = 172;
/** Espaço reservado para a linha "+N" abaixo das linhas. */
const MORE_SPACE = 72;
const ROW_GAP = 20;
const EDGE = 6;
const SHADOW = 12;

function roundRectPath(ctx: CardContext, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Cartão "figurinha": sombra dura deslocada + fundo + borda grossa (assinatura visual da Resenha). */
function sticker(ctx: CardContext, x: number, y: number, w: number, h: number, fill: string): void {
  ctx.fillStyle = CARD_COLORS.ink;
  roundRectPath(ctx, x + SHADOW, y + SHADOW, w, h, 36);
  ctx.fill();
  ctx.fillStyle = fill;
  roundRectPath(ctx, x, y, w, h, 36);
  ctx.fill();
  ctx.strokeStyle = CARD_COLORS.ink;
  ctx.lineWidth = EDGE;
  ctx.stroke();
}

function text(
  ctx: CardContext,
  value: string,
  x: number,
  y: number,
  opts: { weight: number; size: number; color: string; align?: CanvasTextAlign; maxWidth?: number },
): void {
  ctx.font = cardFont(opts.weight, opts.size);
  ctx.fillStyle = opts.color;
  ctx.textAlign = opts.align ?? 'left';
  ctx.fillText(opts.maxWidth ? fitText(ctx, value, opts.maxWidth) : value, x, y);
}

function drawBackground(ctx: CardContext, card: StoryCard): void {
  const tone = CARD_TONES[card.tone];
  ctx.fillStyle = tone.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  // Bolhas decorativas (balões de conversa), discretas.
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = tone.blob;
  ctx.beginPath();
  ctx.arc(CARD_WIDTH - 60, 260, 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(40, CARD_HEIGHT - 340, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBars(ctx: CardContext, bars: StoryBars, y: number, color: string): number {
  const h = 340;
  sticker(ctx, PAD, y, CONTENT_W, h, CARD_COLORS.paper);
  const innerX = PAD + 40;
  const innerW = CONTENT_W - 80;
  const baseY = y + h - 70;
  const chartH = h - 130;
  const n = bars.values.length;
  const clean = bars.values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const max = Math.max(0, ...clean);
  const slot = n > 0 ? innerW / n : innerW;
  const barW = Math.max(4, slot * 0.7);
  clean.forEach((v, i) => {
    const barH = max > 0 ? Math.max(v > 0 ? 6 : 0, (v / max) * chartH) : 0;
    ctx.fillStyle = i === bars.peak ? color : CARD_COLORS.muted;
    if (barH > 0) ctx.fillRect(innerX + i * slot + (slot - barW) / 2, baseY - barH, barW, barH);
  });
  ctx.fillStyle = CARD_COLORS.ink;
  ctx.fillRect(innerX, baseY, innerW, 4);
  bars.labels.forEach((label, i) => {
    if (!label) return;
    text(ctx, label, innerX + i * slot + slot / 2, baseY + 50, {
      weight: 700,
      size: 32,
      color: CARD_COLORS.ink,
      align: 'center',
    });
  });
  return y + h + SHADOW + 40;
}

const TEXT_X = PAD + 160;
const TEXT_W = CONTENT_W - 200;

/** Altura da linha: alta quando "valor · complemento" não cabe numa linha só. */
function rowHeight(ctx: CardContext, row: StoryRow): number {
  if (!row.detail) return ROW_H;
  ctx.font = cardFont(700, 36);
  return ctx.measureText(`${row.value} · ${row.detail}`).width <= TEXT_W ? ROW_H : ROW_H_TALL;
}

function drawRow(ctx: CardContext, row: StoryRow, y: number, h: number): void {
  sticker(ctx, PAD, y, CONTENT_W, h, CARD_COLORS.paper);
  ctx.textBaseline = 'middle';
  text(ctx, row.emoji, PAD + 40, y + h / 2 + 4, { weight: 400, size: 68, color: CARD_COLORS.ink });
  ctx.textBaseline = 'alphabetic';
  const name = { weight: 900, size: 50, color: CARD_COLORS.ink, maxWidth: TEXT_W };
  const muted = { weight: 700, size: 36, color: CARD_COLORS.muted, maxWidth: TEXT_W };
  text(ctx, row.name, TEXT_X, y + 58, name);
  if (h === ROW_H) {
    text(ctx, row.detail ? `${row.value} · ${row.detail}` : row.value, TEXT_X, y + 104, muted);
  } else {
    text(ctx, row.value, TEXT_X, y + 104, muted);
    text(ctx, row.detail ?? '', TEXT_X, y + 148, { ...muted, size: 34 });
  }
}

/** Desenha o card inteiro (1080 × 1920) no contexto. O contexto já deve ter esse tamanho. */
export function drawCard(
  ctx: CardContext,
  card: StoryCard,
  position?: { index: number; total: number },
): void {
  const tone = CARD_TONES[card.tone];
  ctx.save();
  drawBackground(ctx, card);
  ctx.textBaseline = 'alphabetic';

  // Cabeçalho: marca e posição.
  text(ctx, 'RESENHA DO GRUPO', PAD, 150, { weight: 900, size: 40, color: tone.text });
  if (position) {
    text(ctx, `${position.index + 1}/${position.total}`, CARD_WIDTH - PAD, 150, {
      weight: 700,
      size: 40,
      color: tone.text,
      align: 'right',
    });
  }

  let y = 290;
  text(ctx, card.kicker.toUpperCase(), PAD, y, {
    weight: 700,
    size: 44,
    color: tone.text,
    maxWidth: CONTENT_W,
  });
  y += 170;
  text(ctx, card.emoji, PAD, y, { weight: 400, size: 140, color: tone.text });
  y += 130;

  ctx.font = cardFont(900, 96);
  for (const line of wrapText(ctx, card.title, CONTENT_W, 3)) {
    text(ctx, line, PAD, y, { weight: 900, size: 96, color: tone.text });
    y += 106;
  }
  if (card.subtitle) {
    y += 6;
    ctx.font = cardFont(700, 44);
    for (const line of wrapText(ctx, card.subtitle, CONTENT_W, 2)) {
      text(ctx, line, PAD, y, { weight: 700, size: 44, color: tone.text });
      y += 58;
    }
  }

  if (card.big) {
    y += 160;
    text(ctx, card.big.value, PAD, y, { weight: 900, size: 170, color: tone.text, maxWidth: CONTENT_W });
    y += 64;
    text(ctx, card.big.label, PAD, y, { weight: 700, size: 52, color: tone.text, maxWidth: CONTENT_W });
    y += 30;
  }

  y += 40;
  if (card.bars)
    y = drawBars(ctx, card.bars, y, tone.bg === CARD_COLORS.accent ? CARD_COLORS.primary : tone.bg);

  // Linhas: só as que cabem acima do rodapé; se faltar espaço, o resto vira uma linha "+N".
  const bottom = FOOTER_Y - 64;
  const heights = card.rows.map((row) => rowHeight(ctx, row));
  let shown = 0;
  let end = y;
  for (const [i, h] of heights.entries()) {
    const remaining = heights.length - (i + 1);
    const reserve = remaining > 0 || card.more ? MORE_SPACE : 0;
    if (end + h + SHADOW + reserve > bottom) break;
    end += h + SHADOW + ROW_GAP;
    shown++;
  }
  let more = card.more;
  if (shown < card.rows.length) {
    // Com um "+N" já calculado pela UI, o número exato do que sobrou não é conhecido aqui.
    more = card.more ? 'Mais na resenha completa' : `+${card.rows.length - shown} na resenha completa`;
  }
  for (let i = 0; i < shown; i++) {
    drawRow(ctx, card.rows[i]!, y, heights[i]!);
    y += heights[i]! + SHADOW + ROW_GAP;
  }
  if (more) {
    text(ctx, more, PAD, y + 50, { weight: 700, size: 42, color: tone.text, maxWidth: CONTENT_W });
  }

  // Rodapé: duas linhas curtas e centralizadas.
  CARD_FOOTER.forEach((line, i) => {
    text(ctx, line, CARD_WIDTH / 2, FOOTER_Y + i * 46, {
      weight: i === 0 ? 900 : 700,
      size: 32,
      color: tone.text,
      align: 'center',
      maxWidth: CONTENT_W,
    });
  });
  ctx.restore();
}
