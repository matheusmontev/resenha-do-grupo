import type { Report } from '../../core/types.ts';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { ReportView } from '../report/ReportView.tsx';
import { Link } from '../router/Link.tsx';
import { StoryButton } from '../story/StoryButton.tsx';
import './pages.css';

export interface ExamplePageProps {
  variant: 'grupo' | 'dupla';
  report: Report;
}

/** `/exemplo` e `/exemplo/dupla`: relatório com dados inventados (mocks), com aviso e troca de variante. */
export function ExamplePage({ variant, report }: ExamplePageProps) {
  useDocumentTitle(variant === 'grupo' ? 'Exemplo de grupo' : 'Exemplo de conversa a dois');
  return (
    <div className="example">
      <aside className="example-banner" aria-label="Sobre este exemplo">
        <p>
          <strong>Exemplo com dados inventados.</strong> Pessoas e números são fictícios: é só para você ver
          como fica.
        </p>
        <nav className="example-switch" aria-label="Tipo de exemplo">
          <Link
            to="/exemplo"
            className="chip chip-button"
            aria-current={variant === 'grupo' ? 'page' : undefined}
          >
            Grupo
          </Link>
          <Link
            to="/exemplo/dupla"
            className="chip chip-button"
            aria-current={variant === 'dupla' ? 'page' : undefined}
          >
            Conversa a dois
          </Link>
        </nav>
      </aside>
      <div className="story-launch">
        <StoryButton report={report} />
      </div>
      <ReportView report={report} />
      <section className="example-cta sticker" aria-labelledby="example-cta-title">
        <h2 id="example-cta-title">Agora com a sua conversa</h2>
        <p>Leva menos de um minuto, e o arquivo não sai do seu aparelho.</p>
        <Link to="/estudio" className="btn btn-primary btn-big">
          Montar minha resenha
        </Link>
      </section>
    </div>
  );
}
