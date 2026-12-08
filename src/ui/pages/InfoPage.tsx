import type { ReactNode } from 'react';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { Link } from '../router/Link.tsx';
import './pages.css';

export interface InfoPageProps {
  /** Título da aba e do `<h1>`. */
  title: string;
  /** Linha de apoio abaixo do título. */
  lead: string;
  /** Data da última revisão do texto, por extenso (ex.: "8 de dezembro de 2026"). */
  updated?: string;
  children: ReactNode;
}

/** Moldura das páginas institucionais (Privacidade, Termos, FAQ): título, texto corrido e atalhos. */
export function InfoPage({ title, lead, updated, children }: InfoPageProps) {
  useDocumentTitle(title);
  return (
    <article className="info" aria-labelledby="info-title">
      <header className="info-header">
        <h1 id="info-title">{title}</h1>
        <p className="info-lead">{lead}</p>
        {updated && <p className="info-updated">Atualizado em {updated}.</p>}
      </header>
      <div className="info-body">{children}</div>
      <nav className="info-nav" aria-label="Outras páginas">
        <Link to="/estudio" className="btn btn-primary">
          Montar minha resenha
        </Link>
        <Link to="/" className="btn btn-quiet">
          Voltar para o início
        </Link>
      </nav>
    </article>
  );
}
