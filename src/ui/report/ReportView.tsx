import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  /** Logo depois da capa, antes do sumário (ex.: o botão do modo story). */
  afterCover?: ReactNode;
}

/**
 * Seção que está na faixa de leitura da tela (logo abaixo do sumário fixo), para o sumário marcar onde a
 * pessoa está. Sem `IntersectionObserver` (navegador antigo, testes), nada fica marcado.
 */
function useCurrentSection(ids: readonly SectionId[]): SectionId | null {
  const [current, setCurrent] = useState<SectionId | null>(null);
  const key = ids.join(' ');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const visible = new Set<SectionId>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.section as SectionId;
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        // A primeira, na ordem do relatório, entre as que cruzam a faixa.
        setCurrent((key.split(' ').find((id) => visible.has(id as SectionId)) as SectionId | null) ?? null);
      },
      { rootMargin: '-20% 0px -70% 0px' },
    );
    for (const id of key.split(' ')) {
      const el = document.querySelector(`[data-section="${id}"]`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [key]);
  return current;
}

/**
 * Relatório completo. Sem estado global: recebe o `Report` pronto, venha ele do worker (Tarefa 6),
 * do link compartilhável (Tarefa 8) ou dos mocks (`/exemplo`).
 * Grupo (`isGroup`) mostra pódio e interação; conversa a dois mostra "frente a frente".
 */
export function ReportView({ report, afterCover }: ReportViewProps) {
  const ids = visibleSections(report).filter((id) => id !== 'capa');
  const rk = reportKey(report);
  const current = useCurrentSection(ids);
  const tocRef = useRef<HTMLUListElement>(null);

  // Mantém o botão da seção atual à vista na faixa do sumário (que rola na horizontal no celular).
  useEffect(() => {
    const list = tocRef.current;
    const chip = current && list?.querySelector<HTMLElement>(`[data-toc="${current}"]`);
    if (!list || !chip) return;
    const left = chip.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo?.({ left: Math.max(0, left - 16) });
    }
  }, [current]);

  return (
    <article className="report" data-kind={report.stats.isGroup ? 'grupo' : 'dupla'}>
      <ErrorBoundary key={`${rk}-capa`} fallback={<SectionError id="capa" />}>
        <CoverSection report={report} />
      </ErrorBoundary>
      {afterCover}
      <nav className="report-toc" aria-label="Seções do relatório">
        <ul ref={tocRef}>
          {ids.map((id) => (
            <li key={id}>
              <button
                type="button"
                className="chip chip-button"
                data-toc={id}
                aria-current={current === id ? 'true' : undefined}
                onClick={() => goToSection(id)}
              >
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
