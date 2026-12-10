import { useEffect, useId, useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import type { Report } from '../../../core/types.ts';
import { peopleIndex, personColor, trophiesById } from '../helpers.ts';
import { Section } from '../Section.tsx';

const PROFILES_LIMIT = 6;
/** Rola até o cartão da pessoa e põe o foco no nome dela. */
function showProfile(listId: string, index: number) {
  const card = document.getElementById(profileId(listId, index));
  card?.scrollIntoView?.({ block: 'start' });
  card?.querySelector<HTMLElement>('.profile-name')?.focus({ preventScroll: true });
}

/** A partir de quantas pessoas vale oferecer o "Encontrar pessoa". */
const FINDER_MIN = 4;

function profileId(listId: string, index: number): string {
  return `${listId}-perfil-${index}`;
}

/** Perfis: um cartão por pessoa, com arquétipo, destaques e troféus. Grupos grandes começam recolhidos. */
export function ProfilesSection({ report }: { report: Report }) {
  const { profiles, trophies, stats } = report;
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  // Pessoa escolhida no "Encontrar pessoa" que ainda estava recolhida: rola até ela depois que a lista abrir.
  const pending = useRef<number | null>(null);
  useEffect(() => {
    if (pending.current === null) return;
    showProfile(listId, pending.current);
    pending.current = null;
  }, [expanded, listId]);
  if (profiles.length === 0) return null;

  const index = peopleIndex(stats);
  const collapsible = profiles.length > PROFILES_LIMIT + 2;
  const shown = collapsible && !expanded ? profiles.slice(0, PROFILES_LIMIT) : profiles;

  function find(event: ChangeEvent<HTMLSelectElement>) {
    const index = Number(event.target.value);
    event.target.value = '';
    if (!Number.isInteger(index) || index < 0) return;
    if (index < shown.length) {
      showProfile(listId, index);
      return;
    }
    pending.current = index;
    setExpanded(true);
  }

  return (
    <Section
      id="perfis"
      title={stats.isGroup ? 'Quem é quem' : 'Os dois'}
      lead="Cada pessoa ganhou um tipo. Concordar é opcional."
    >
      {profiles.length >= FINDER_MIN && (
        <label className="profile-finder">
          <span>Encontrar pessoa</span>
          <select defaultValue="" onChange={find} name="encontrar-pessoa" autoComplete="off">
            <option value="" disabled>
              Escolha um nome
            </option>
            {profiles.map((p, i) => (
              <option key={p.name} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul id={listId} className="profiles">
        {shown.map((profile, i) => {
          const color = personColor(index.get(profile.name) ?? 0);
          const won = trophiesById(trophies, profile.trophyIds);
          return (
            <li
              key={profile.name}
              id={profileId(listId, i)}
              className="profile sticker"
              style={{ '--person-color': color } as CSSProperties}
            >
              <div className="profile-top">
                <span className="profile-avatar" aria-hidden="true">
                  {profile.archetype.emoji}
                </span>
                <div className="profile-id">
                  <h3 className="profile-name" tabIndex={-1}>
                    {profile.name}
                  </h3>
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
