import { useId, useState } from 'react';
import type { Report } from '../../../core/types.ts';
import { formatMinutes, plural } from '../../format.ts';
import { barPercent, finiteMax, joinNames, peopleIndex, personColor } from '../helpers.ts';
import { RankList } from '../RankList.tsx';
import { Section } from '../Section.tsx';

const PAIRS_LIMIT = 8;

/** Interação (grupo): quem puxa conversa, quem responde quem e tempo de resposta. */
export function InteractionSection({ report }: { report: Report }) {
  const { stats } = report;
  const index = peopleIndex(stats);
  const pairsId = useId();
  const [allPairs, setAllPairs] = useState(false);

  const starters = stats.people
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.conversationStarts > 0)
    .sort((a, b) => b.p.conversationStarts - a.p.conversationStarts || a.i - b.i);

  const repliers = stats.people
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.medianReplyMinutes !== null)
    .sort((a, b) => a.p.medianReplyMinutes! - b.p.medianReplyMinutes! || a.i - b.i);
  const neverReplied = stats.people.filter((p) => p.medianReplyMinutes === null).map((p) => p.name);

  const pairs = stats.replyPairs;
  const pairsCollapsible = pairs.length > PAIRS_LIMIT + 2;
  const shownPairs = pairsCollapsible && !allPairs ? pairs.slice(0, PAIRS_LIMIT) : pairs;
  const maxPair = finiteMax(pairs.map((r) => r.count));

  return (
    <Section
      id="interacao"
      title="Quem conversa com quem"
      lead="Quem quebra o silêncio, quem responde quem e quem demora."
    >
      <div className="rsec-grid-2">
        <div className="rsec-block">
          <h3 className="rsec-subtitle">Quem puxa conversa</h3>
          <p className="rsec-note">Primeira mensagem depois de 6 horas ou mais de silêncio.</p>
          {starters.length > 0 ? (
            <RankList
              label="Quem mais puxa conversa"
              limit={5}
              items={starters.map(({ p, i }) => ({
                id: p.name,
                name: p.name,
                value: p.conversationStarts,
                valueLabel: plural(p.conversationStarts, 'vez', 'vezes'),
                color: personColor(i),
              }))}
            />
          ) : (
            <p className="rsec-note">
              Ninguém precisou quebrar um silêncio de 6 horas. O papo nunca esfriou.
            </p>
          )}
        </div>

        <div className="rsec-block">
          <h3 className="rsec-subtitle">Tempo de resposta</h3>
          <p className="rsec-note">Mediana do tempo até responder alguém. Quanto menor, mais rápido.</p>
          {repliers.length > 0 ? (
            <RankList
              label="Tempo mediano de resposta, do mais rápido ao mais lento"
              limit={5}
              items={repliers.map(({ p, i }) => ({
                id: p.name,
                name: p.name,
                value: p.medianReplyMinutes!,
                valueLabel: formatMinutes(p.medianReplyMinutes!),
                color: personColor(i),
              }))}
            />
          ) : (
            <p className="rsec-note">Ninguém respondeu ninguém por aqui. Cada um no seu monólogo.</p>
          )}
          {neverReplied.length > 0 && (
            <p className="rsec-note rsec-note-small">
              {neverReplied.length <= 5
                ? `Sem resposta registrada: ${joinNames(neverReplied)}.`
                : `${plural(neverReplied.length, 'pessoa nunca respondeu', 'pessoas nunca responderam')} ninguém.`}
            </p>
          )}
        </div>
      </div>

      {pairs.length > 0 && (
        <div className="rsec-block">
          <h3 className="rsec-subtitle">Quem responde quem</h3>
          <ol id={pairsId} className="pair-list" aria-label="Duplas que mais trocam respostas">
            {shownPairs.map((r) => (
              <li key={JSON.stringify([r.from, r.to])} className="pair-row">
                <span className="pair-names">
                  <span className="pair-from" style={{ borderColor: personColor(index.get(r.from) ?? 0) }}>
                    {r.from}
                  </span>
                  <span className="pair-arrow">
                    <span aria-hidden="true">↪</span>
                    <span className="sr-only"> respondeu </span>
                  </span>
                  <span className="pair-to" style={{ borderColor: personColor(index.get(r.to) ?? 0) }}>
                    {r.to}
                  </span>
                </span>
                <span className="pair-count">{plural(r.count, 'resposta', 'respostas')}</span>
                <span className="rank-track" aria-hidden="true">
                  <span className="rank-fill" style={{ width: `${barPercent(r.count, maxPair)}%` }} />
                </span>
              </li>
            ))}
          </ol>
          {pairsCollapsible && (
            <button
              type="button"
              className="btn btn-quiet rank-toggle"
              aria-expanded={allPairs}
              aria-controls={pairsId}
              onClick={() => setAllPairs((v) => !v)}
            >
              {allPairs ? 'Mostrar menos' : `Ver todas (${pairs.length})`}
            </button>
          )}
        </div>
      )}
    </Section>
  );
}
