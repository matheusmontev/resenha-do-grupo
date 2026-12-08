import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { cardFileName, type StoryCard } from '../../core/share/image.ts';
import type { Report } from '../../core/types.ts';
import { buildStoryCards } from './cards.ts';
import { renderCardPng, shareOrDownload, downloadBlob } from './renderCard.ts';
import { usePrefersReducedMotion } from './usePrefersReducedMotion.ts';
import './story.css';

export interface StoryViewerProps {
  report: Report;
  /** Fecha o story (Esc, botão "Fechar"). Quem abriu devolve o foco. */
  onClose: () => void;
  /** Tela inicial (padrão: a capa). */
  initialIndex?: number;
}

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Uma tela do story em HTML (o mesmo conteúdo do card PNG). */
function StoryScreen({ card, titleId, animate }: { card: StoryCard; titleId: string; animate: boolean }) {
  const max = card.bars ? Math.max(0, ...card.bars.values.filter((v) => Number.isFinite(v) && v > 0)) : 0;
  return (
    <div className={`story-screen${animate ? ' story-screen--animate' : ''}`} data-screen={card.id}>
      <p className="story-kicker">{card.kicker}</p>
      <p className="story-emoji" aria-hidden="true">
        {card.emoji}
      </p>
      <h2 id={titleId} className="story-title">
        {card.title}
      </h2>
      {card.subtitle && <p className="story-subtitle">{card.subtitle}</p>}
      {card.big && (
        <p className="story-big">
          <span className="story-big-value">{card.big.value}</span>{' '}
          <span className="story-big-label">{card.big.label}</span>
        </p>
      )}
      {card.bars && (
        <div className="story-bars" role="img" aria-label={card.bars.description}>
          {card.bars.values.map((v, i) => {
            const pct = max > 0 && Number.isFinite(v) && v > 0 ? Math.max(3, (v / max) * 100) : 0;
            return (
              <span
                key={i}
                className={`story-bar${i === card.bars!.peak ? ' story-bar--peak' : ''}`}
                style={{ '--bar': `${pct}%` } as CSSProperties}
              >
                {card.bars!.labels[i] ? (
                  <span className="story-bar-label">{card.bars!.labels[i]}</span>
                ) : null}
              </span>
            );
          })}
        </div>
      )}
      {card.rows.length > 0 && (
        <ul className="story-rows">
          {card.rows.map((row, i) => (
            <li key={`${row.name}-${i}`} className="story-row sticker">
              <span className="story-row-emoji" aria-hidden="true">
                {row.emoji}
              </span>
              <span className="story-row-text">
                <strong className="story-row-name">{row.name}</strong>
                <span className="story-row-value">{row.value}</span>
                {row.detail && <span className="story-row-detail">{row.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {card.more && <p className="story-more">{card.more}</p>}
    </div>
  );
}

/**
 * Modo story: 6 telas em tela cheia (capa, pódio, troféus, horários, perfis, encerramento).
 * Toque na metade esquerda/direita, setas do teclado ou botões para voltar/avançar; Esc fecha.
 * Cada tela vira um card PNG 1080 × 1920 para compartilhar (Web Share API) ou baixar.
 */
export function StoryViewer({ report, onClose, initialIndex = 0 }: StoryViewerProps) {
  const cards = useMemo(() => buildStoryCards(report), [report]);
  const total = cards.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(0, initialIndex), total - 1));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const reducedMotion = usePrefersReducedMotion();
  const dialogRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // Trava síncrona: dois cliques antes do próximo render não geram dois downloads.
  const busyRef = useRef(false);
  const blobs = useRef(new Map<number, Promise<Blob>>());
  const titleId = useId();
  const card = cards[index]!;
  const title = report.stats.title;

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => Math.min(total - 1, Math.max(0, i + delta)));
      setStatus('');
    },
    [total],
  );

  const getBlob = useCallback(
    (i: number): Promise<Blob> => {
      let pending = blobs.current.get(i);
      if (!pending) {
        pending = renderCardPng(cards[i]!, { index: i, total });
        blobs.current.set(i, pending);
        // Falhou: tira do cache para a próxima tentativa desenhar de novo (o erro aparece no clique).
        pending.catch(() => blobs.current.delete(i));
      }
      return pending;
    },
    [cards, total],
  );

  // Desenha o card da tela atual com antecedência: o clique em "Compartilhar" chega ao `navigator.share`
  // sem esperar o canvas (alguns navegadores só aceitam compartilhar logo depois do toque).
  useEffect(() => {
    getBlob(index).catch(() => {});
  }, [getBlob, index]);

  // Teclado: setas navegam, Esc fecha, Tab fica dentro do story.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      } else if (event.key === 'Tab' && dialogRef.current) {
        const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        // Foco no próprio diálogo (logo ao abrir) ou fora dos controles conta como "fora": o Tab entra no story.
        const active = document.activeElement as HTMLElement | null;
        const inside = active !== null && items.includes(active);
        if (event.shiftKey && (active === first || !inside)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !inside)) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [go, onClose]);

  // Ao abrir: foco no story e página de trás sem rolar.
  useEffect(() => {
    dialogRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Trocar de tela pode tirar da página o botão focado ("Ver de novo") ou desativá-lo ("Próxima tela"):
  // o foco volta para o story em vez de cair no `body`, atrás do diálogo.
  useEffect(() => {
    const dialog = dialogRef.current;
    const active = document.activeElement;
    if (dialog && (!active || active === document.body || !dialog.contains(active))) dialog.focus();
    else if (active instanceof HTMLButtonElement && active.disabled) dialog?.focus();
    // O palco continua montado entre as telas: cada tela nova começa do topo.
    if (stageRef.current) stageRef.current.scrollTop = 0;
  }, [index]);

  function onStageClick(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    go(event.clientX - rect.left < rect.width / 2 ? -1 : 1);
  }

  async function deliver(mode: 'share' | 'download') {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setStatus(mode === 'share' ? 'Preparando o card…' : 'Gerando o PNG…');
    const fileName = cardFileName(title, index, card.id);
    try {
      const blob = await getBlob(index);
      if (mode === 'download') {
        downloadBlob(blob, fileName);
        setStatus(`Card baixado: ${fileName}`);
      } else {
        const result = await shareOrDownload(blob, fileName, 'Resenha do Grupo');
        setStatus(
          result === 'shared'
            ? 'Card compartilhado.'
            : result === 'downloaded'
              ? `Este navegador não compartilha arquivos, então o card foi baixado: ${fileName}`
              : result === 'share_failed'
                ? `O navegador não deixou compartilhar agora, então o card foi baixado: ${fileName}`
                : 'Compartilhamento cancelado.',
        );
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setStatus(`Não deu para gerar o card. ${detail}`);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const isLast = index === total - 1;

  return createPortal(
    <div
      ref={dialogRef}
      className="story-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-roledescription="story"
      tabIndex={-1}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <div className={`story-frame story-tone-${card.tone}`}>
        <div
          className="story-progress"
          role="progressbar"
          aria-label="Progresso do story"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={index + 1}
          aria-valuetext={`Tela ${index + 1} de ${total}`}
        >
          {cards.map((c, i) => (
            <span
              key={c.id}
              className={`story-progress-seg${i < index ? ' is-done' : ''}${i === index ? ' is-current' : ''}`}
            />
          ))}
        </div>
        <div className="story-top">
          <p className="story-count" aria-live="polite">
            <span className="sr-only">Tela </span>
            {index + 1}/{total}
            <span className="sr-only">: {card.kicker}</span>
          </p>
          <button type="button" className="story-icon-btn" onClick={onClose} aria-label="Fechar o story">
            ✕
          </button>
        </div>
        {/* Toque: metade esquerda volta, metade direita avança (os botões abaixo fazem o mesmo). */}
        <div
          ref={stageRef}
          className="story-stage"
          data-testid="story-stage"
          role="group"
          aria-label="Conteúdo da tela (role para ver tudo)"
          tabIndex={0}
          onClick={onStageClick}
        >
          <StoryScreen key={card.id} card={card} titleId={titleId} animate={!reducedMotion} />
        </div>
        {isLast && (
          <div className="story-end-actions">
            <button type="button" className="btn" onClick={() => go(-total)}>
              Ver de novo
            </button>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Fechar
            </button>
          </div>
        )}
        <div className="story-actions">
          <button
            type="button"
            className="story-icon-btn"
            onClick={() => go(-1)}
            disabled={index === 0}
            aria-label="Tela anterior"
          >
            ‹
          </button>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => void deliver('share')}
            aria-disabled={busy}
          >
            Compartilhar card
          </button>
          <button type="button" className="btn" onClick={() => void deliver('download')} aria-disabled={busy}>
            Baixar PNG
          </button>
          <button
            type="button"
            className="story-icon-btn"
            onClick={() => go(1)}
            disabled={isLast}
            aria-label="Próxima tela"
          >
            ›
          </button>
        </div>
        <p className="story-status" role="status">
          {status}
        </p>
      </div>
    </div>,
    document.body,
  );
}
