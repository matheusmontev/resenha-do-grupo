import type { ReactNode } from 'react';
import type { Report } from '../../core/types.ts';
import { ErrorBoundary } from '../layout/ErrorBoundary.tsx';
import { SECTION_TITLES, visibleSections, type SectionId } from './helpers.ts';
import { ActivitySection } from './sections/ActivitySection.tsx';
import { ContentSection } from './sections/ContentSection.tsx';
import { CoverSection } from './sections/CoverSection.tsx';
import { InteractionSection } from './sections/InteractionSection.tsx';
import { MilestonesSection } from './sections/MilestonesSection.tsx';
import { PairSection } from './sections/PairSection.tsx';
import { PodiumSection } from './sections/PodiumSection.tsx';
import { ProfilesSection } from './sections/ProfilesSection.tsx';
import { TrophiesSection } from './sections/TrophiesSection.tsx';
import './report.css';

/** Componente de cada seção. Cada um recebe só o `Report` e funciona sozinho (a Tarefa 7 reaproveita). */
const SECTIONS: Record<SectionId, (props: { report: Report }) => ReactNode> = {
  capa: CoverSection,
  podio: PodiumSection,
  'frente-a-frente': PairSection,
  ritmo: ActivitySection,
  conteudo: ContentSection,
  interacao: InteractionSection,
  marcos: MilestonesSection,
  trofeus: TrophiesSection,
  perfis: ProfilesSection,
};

function goToSection(id: SectionId) {
  const section = document.querySelector<HTMLElement>(`[data-section="${id}"]`);
  // Rola sem mexer no `#` da URL: em `/r#…` (Tarefa 8) o fragmento guarda o relatório.
  section?.scrollIntoView?.({ block: 'start' });
  document.getElementById(`secao-${id}`)?.focus({ preventScroll: true });
}

/** Chave estável por objeto `Report`: um relatório novo recomeça as seções que tinham dado erro. */
const reportKeys = new WeakMap<Report, number>();
let lastReportKey = 0;
function reportKey(report: Report): number {
  let key = reportKeys.get(report);
  if (key === undefined) {
    key = ++lastReportKey;
    reportKeys.set(report, key);
  }
  return key;
}

/**
 * No lugar de uma seção que quebrou: as outras continuam aparecendo. Tem as mesmas âncoras da seção
 * (`data-section` e o título `secao-<id>` focalizável), então o botão do sumário continua levando até ela.
 */
function SectionError({ id }: { id: SectionId }) {
  const headingId = `secao-${id}`;
  return (
    <section
      className="rsec rsec-error"
      data-section={id}
      data-section-error={id}
      aria-labelledby={headingId}
    >
      <h2 id={headingId} tabIndex={-1} className="rsec-error-title">
        {SECTION_TITLES[id]}
      </h2>
      <p>
        Não deu para mostrar <strong>{SECTION_TITLES[id]}</strong> com estes dados. O resto do relatório
        continua aqui embaixo.
      </p>
    </section>
  );
}

export interface ReportViewProps {
  report: Report;
}

/**
 * Relatório completo. Sem estado global: recebe o `Report` pronto, venha ele do worker (Tarefa 6),
 * do link compartilhável (Tarefa 8) ou dos mocks (`/exemplo`).
 * Grupo (`isGroup`) mostra pódio e interação; conversa a dois mostra "frente a frente".
 */
export function ReportView({ report }: ReportViewProps) {
  const ids = visibleSections(report).filter((id) => id !== 'capa');
  const rk = reportKey(report);
  return (
    <article className="report" data-kind={report.stats.isGroup ? 'grupo' : 'dupla'}>
      <ErrorBoundary key={`${rk}-capa`} fallback={<SectionError id="capa" />}>
        <CoverSection report={report} />
      </ErrorBoundary>
      <nav className="report-toc" aria-label="Seções do relatório">
        <ul>
          {ids.map((id) => (
            <li key={id}>
              <button type="button" className="chip chip-button" onClick={() => goToSection(id)}>
                {SECTION_TITLES[id]}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {ids.map((id) => {
        const Component = SECTIONS[id];
        // Um boundary por seção: um dado estranho derruba só aquela seção, nunca a página inteira.
        return (
          <ErrorBoundary key={`${rk}-${id}`} fallback={<SectionError id={id} />}>
            <Component report={report} />
          </ErrorBoundary>
        );
      })}
    </article>
  );
}
