import type { Report } from '../../../core/types.ts';
import { formatNumber, formatPercent, plural, share } from '../../format.ts';
import { barPercent, finiteMax, MEDIA_KINDS, mediaByKind, personColor } from '../helpers.ts';
import { RankList } from '../RankList.tsx';
import { Section } from '../Section.tsx';

/** Tamanho da "nuvem" de palavras pela posição no ranking (1 = maior). */
function wordTier(rank: number): number {
  if (rank < 3) return 1;
  if (rank < 8) return 2;
  if (rank < 16) return 3;
  return 4;
}

/**
 * Conteúdo: palavras, emojis, mídias por tipo e risadas.
 * Palavras só aparecem se `topWords` tiver itens: o link compartilhável (Tarefa 8, D1) não leva palavras.
 */
export function ContentSection({ report }: { report: Report }) {
  const { stats } = report;
  const words = stats.topWords;
  const emojis = stats.topEmojis.slice(0, 12);
  const media = mediaByKind(stats.people);
  const mediaRows = MEDIA_KINDS.filter(({ kind }) => media[kind] > 0);
  const maxMedia = finiteMax(mediaRows.map(({ kind }) => media[kind]));
  const laughers = stats.people
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.laughs > 0)
    .sort((a, b) => b.p.laughs - a.p.laughs || a.i - b.i);

  return (
    <Section
      id="conteudo"
      title="Do que se fala por aqui"
      lead="O vocabulário, os emojis e tudo que não é texto."
    >
      {words.length > 0 && (
        <div className="rsec-block" data-block="palavras">
          <h3 className="rsec-subtitle">Palavras mais usadas</h3>
          <ol className="word-cloud" aria-label="Palavras mais usadas, da mais para a menos usada">
            {words.map((w, i) => (
              <li key={w.key} className={`word word-tier-${wordTier(i)}`}>
                <span className="word-text">{w.key}</span>
                <span className="word-count">{formatNumber(w.count)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {emojis.length > 0 && (
        <div className="rsec-block" data-block="emojis">
          <h3 className="rsec-subtitle">Emojis do coração</h3>
          <ol className="emoji-grid" aria-label="Emojis mais usados">
            {emojis.map((e, i) => (
              <li key={e.key} className={i === 0 ? 'emoji-cell emoji-cell-top' : 'emoji-cell'}>
                <span className="emoji-glyph">{e.key}</span>
                <span className="emoji-count">{formatNumber(e.count)}×</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="rsec-grid-2">
        <div className="rsec-block" data-block="midias">
          <h3 className="rsec-subtitle">Mídias por tipo</h3>
          {mediaRows.length === 0 ? (
            <p className="rsec-note">Ninguém mandou foto, áudio nem figurinha. Raiz: só texto.</p>
          ) : (
            <ul className="media-list">
              {mediaRows.map(({ kind, emoji, singular, plural: pluralName }) => (
                <li key={kind} className="media-row">
                  <span className="media-emoji" aria-hidden="true">
                    {emoji}
                  </span>
                  <span className="media-label">{plural(media[kind], singular, pluralName)}</span>
                  <span className="rank-track" aria-hidden="true">
                    <span className="rank-fill" style={{ width: `${barPercent(media[kind], maxMedia)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rsec-block" data-block="risadas">
          <h3 className="rsec-subtitle">Risadas</h3>
          <p className="big-stat">
            <span className="big-stat-value">{formatNumber(stats.totals.laughs)}</span>
            <span className="big-stat-label">
              {stats.totals.laughs === 1 ? 'mensagem com kkk, rs ou haha' : 'mensagens com kkk, rs ou haha'} (
              {formatPercent(share(stats.totals.laughs, stats.totals.messages))} do total)
            </span>
          </p>
          <RankList
            label="Quem mais ri"
            limit={5}
            items={laughers.map(({ p, i }) => ({
              id: p.name,
              name: p.name,
              value: p.laughs,
              valueLabel: plural(p.laughs, 'risada', 'risadas'),
              color: personColor(i),
            }))}
          />
        </div>
      </div>
    </Section>
  );
}
