import { useId, useState, type CSSProperties } from 'react';
import type { Report } from '../../../core/types.ts';
import { peopleIndex, personColor, trophiesById } from '../helpers.ts';
import { Section } from '../Section.tsx';

const PROFILES_LIMIT = 12;

/** Perfis: um cartão por pessoa, com arquétipo, destaques e troféus. Grupos grandes começam recolhidos. */
export function ProfilesSection({ report }: { report: Report }) {
  const { profiles, trophies, stats } = report;
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  if (profiles.length === 0) return null;

  const index = peopleIndex(stats);
  const collapsible = profiles.length > PROFILES_LIMIT + 2;
  const shown = collapsible && !expanded ? profiles.slice(0, PROFILES_LIMIT) : profiles;

  return (
    <Section
      id="perfis"
      title={stats.isGroup ? 'Quem é quem' : 'Os dois'}
      lead="Cada pessoa ganhou um tipo. Concordar é opcional."
    >
      <ul id={listId} className="profiles">
        {shown.map((profile) => {
          const color = personColor(index.get(profile.name) ?? 0);
          const won = trophiesById(trophies, profile.trophyIds);
          return (
            <li
              key={profile.name}
              className="profile sticker"
              style={{ '--person-color': color } as CSSProperties}
            >
              <div className="profile-top">
                <span className="profile-avatar" aria-hidden="true">
                  {profile.archetype.emoji}
                </span>
                <div className="profile-id">
                  <h3 className="profile-name">{profile.name}</h3>
                  <p className="profile-archetype">{profile.archetype.title}</p>
                </div>
              </div>
              <p className="profile-description">{profile.archetype.description}</p>
              {profile.highlights.length > 0 && (
                <dl className="profile-highlights">
                  {profile.highlights.map((h) => (
                    <div key={h.label} className="profile-highlight">
                      <dt>{h.label}</dt>
                      <dd>{h.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {won.length > 0 && (
                <ul className="profile-trophies" aria-label={`Troféus de ${profile.name}`}>
                  {won.map((t) => (
                    <li key={t.id} className="chip">
                      <span aria-hidden="true">{t.emoji}</span> {t.title}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {collapsible && (
        <button
          type="button"
          className="btn btn-quiet rank-toggle"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Mostrar menos' : `Ver todos os perfis (${profiles.length})`}
        </button>
      )}
    </Section>
  );
}
