import type { Report } from '../../core/types.ts';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { ReportView } from '../report/ReportView.tsx';
import { Link } from '../router/Link.tsx';
import './pages.css';

export interface ReportPageProps {
  /** Relatório montado no Estúdio. Fica só em memória: `null` depois de recarregar ou ao abrir direto. */
  report: Report | null;
}

/** `/relatorio`: a resenha real. Sem relatório em memória, explica e leva de volta ao Estúdio. */
export function ReportPage({ report }: ReportPageProps) {
  useDocumentTitle(report ? 'Sua resenha' : 'Nenhuma resenha aberta');

  if (!report) {
    return (
      <section className="not-found" aria-labelledby="report-missing-title">
        <p className="not-found-code" aria-hidden="true">
          📭
        </p>
        <h1 id="report-missing-title">Nenhuma resenha aberta</h1>
        <p>
          A resenha fica só na memória deste aparelho, então some quando a página recarrega ou o endereço é
          aberto direto. Entregue a conversa de novo no Estúdio: leva poucos segundos.
        </p>
        <div className="not-found-actions">
          <Link to="/estudio" className="btn btn-primary">
            Ir para o Estúdio
          </Link>
          <Link to="/exemplo" className="btn">
            Ver um exemplo
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="example">
      <ReportView report={report} />
      <section className="example-cta sticker" aria-labelledby="report-again-title">
        <h2 id="report-again-title">Mais uma rodada?</h2>
        <p>Dá para montar a resenha de outra conversa. Esta aqui some quando a página recarrega.</p>
        <Link to="/estudio" className="btn btn-primary btn-big">
          Montar outra resenha
        </Link>
      </section>
    </div>
  );
}
