import { useId, useState } from 'react';
import type { Report } from '../../../core/types.ts';
import { InsightPdfButton } from '../InsightPdfButton.tsx';
import { joinNames } from '../helpers.ts';
import { Section } from '../Section.tsx';

/**
 * Troféus: um cartão por prêmio, com vencedor, empates, valor e frase. Cada um pode ser baixado como PDF
 * (um card 9:16), e há um botão para baixar todos num PDF só. Some se não houver troféus.
 */
const TROPHIES_LIMIT = 6;

export function TrophiesSection({ report }: { report: Report }) {
  const { trophies } = report;
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  if (trophies.length === 0) return null;
  // Os primeiros aparecem; o resto fica no DOM, escondido, até a pessoa pedir (só esconde se sobrarem 3+).
  const collapsible = trophies.length > TROPHIES_LIMIT + 2;

  return (
    <Section
      id="trofeus"
      title="Troféus"
      tone="violet"
      lead="A premiação que ninguém pediu. Reclamações com a organização (que não existe)."
    >
      <div className="insight-pdf-all">
        <InsightPdfButton report={report} label="todos os troféus" />
      </div>
      <ul id={listId} className="trophies">
        {trophies.map((t, index) => (
          <li
            key={t.id}
            className="trophy sticker"
            data-trophy={t.id}
            hidden={collapsible && !expanded && index >= TROPHIES_LIMIT}
          >
            <span className="trophy-emoji" aria-hidden="true">
              {t.emoji}
            </span>
            <h3 className="trophy-title">{t.title}</h3>
            <p className="trophy-winner">
              {t.coWinners.length > 0 ? (
                <>
                  Empate entre <strong>{joinNames([t.winner, ...t.coWinners])}</strong>
                </>
              ) : (
                <strong>{t.winner}</strong>
              )}
            </p>
            <p className="trophy-value">{t.valueLabel}</p>
            <p className="trophy-phrase">{t.phrase}</p>
            <InsightPdfButton report={report} index={index} label={t.title} />
          </li>
        ))}
      </ul>
      {collapsible && (
        <button
          type="button"
          className="btn btn-quiet rank-toggle trophies-toggle"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Mostrar menos' : `Ver todos os troféus (${trophies.length})`}
        </button>
      )}
    </Section>
  );
}
