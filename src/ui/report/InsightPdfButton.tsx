import { useState } from 'react';
import { buildTrophyCards } from '../../core/share/insights.ts';
import { fileSlug } from '../../core/share/image.ts';
import type { Report } from '../../core/types.ts';
import { downloadBlob, renderCardsPdf } from '../story/renderCard.ts';

export interface InsightPdfButtonProps {
  report: Report;
  /** Índice do troféu no relatório. Sem índice, o botão baixa todos os insights num PDF só. */
  index?: number;
  /** Rótulo para leitores de tela (ex.: título do troféu). */
  label: string;
}

/**
 * Baixa o PDF de um insight (um card 9:16) ou de todos (uma página por card). Tudo acontece no aparelho.
 * Mostra "Gerando PDF…" enquanto desenha e uma mensagem se o navegador não conseguir.
 */
export function InsightPdfButton({ report, index, label }: InsightPdfButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const single = index !== undefined;
  const text = single ? 'Baixar PDF' : 'Baixar todos os insights (PDF)';

  async function handleClick() {
    setBusy(true);
    setError(null);
    try {
      const cards = buildTrophyCards(report);
      const chosen = single ? cards.filter((_, i) => i === index) : cards;
      if (chosen.length === 0) throw new Error('Sem insights para baixar.');
      const blob = await renderCardsPdf(chosen);
      const slug = fileSlug(report.stats.title);
      const name = single
        ? `resenha-${slug}-${index + 1}-${report.trophies[index]?.id ?? 'trofeu'}.pdf`
        : `resenha-${slug}-insights.pdf`;
      downloadBlob(blob, name);
    } catch {
      setError('Não deu para gerar o PDF neste navegador.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="insight-pdf">
      <button
        type="button"
        className="btn btn-quiet insight-pdf-button"
        onClick={handleClick}
        disabled={busy}
        aria-label={single ? `${text}: ${label}` : undefined}
      >
        {busy ? 'Gerando PDF…' : text}
      </button>
      {error && (
        <p role="alert" className="insight-pdf-error">
          {error}
        </p>
      )}
    </div>
  );
}
