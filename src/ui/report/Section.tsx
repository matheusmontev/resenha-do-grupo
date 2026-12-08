import type { ReactNode } from 'react';
import type { SectionId } from './helpers.ts';

export interface SectionProps {
  id: SectionId;
  title: string;
  /** Uma frase de abertura, opcional. */
  lead?: ReactNode;
  /** Variação de cor de fundo da seção. */
  tone?: 'plain' | 'violet' | 'sun';
  children: ReactNode;
}

/** Bloco de seção do relatório: `<section>` com título próprio, independente das outras (Tarefa 7). */
export function Section({ id, title, lead, tone = 'plain', children }: SectionProps) {
  const headingId = `secao-${id}`;
  return (
    <section className={`rsec rsec-${tone}`} data-section={id} aria-labelledby={headingId}>
      <header className="rsec-header">
        <h2 id={headingId} tabIndex={-1}>
          {title}
        </h2>
        {lead && <p className="rsec-lead">{lead}</p>}
      </header>
      {children}
    </section>
  );
}
