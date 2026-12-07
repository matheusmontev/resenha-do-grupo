import type { Report } from '../../../core/types.ts';
import { joinNames } from '../helpers.ts';
import { Section } from '../Section.tsx';

/** Troféus: um cartão por prêmio, com vencedor, empates, valor e frase. Some se não houver troféus. */
export function TrophiesSection({ report }: { report: Report }) {
  const { trophies } = report;
  if (trophies.length === 0) return null;

  return (
    <Section
      id="trofeus"
      title="Troféus"
      tone="violet"
      lead="A premiação que ninguém pediu. Reclamações com a organização (que não existe)."
    >
      <ul className="trophies">
        {trophies.map((t) => (
          <li key={t.id} className="trophy sticker" data-trophy={t.id}>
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
          </li>
        ))}
      </ul>
    </Section>
  );
}
