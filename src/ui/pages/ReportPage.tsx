import type { Report } from '../../core/types.ts';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { ReportView } from '../report/ReportView.tsx';
import { Link } from '../router/Link.tsx';
import { StoryButton } from '../story/StoryButton.tsx';
import { ShareLink } from '../shared-report/ShareLink.tsx';
import './pages.css';

export interface ReportPageProps {
  /** Relatório montado no Estúdio. Fica só em memória: `null` depois de recarregar ou ao abrir direto. */
  report: Report | null;
  /**
   * Avisos da leitura do arquivo (ex.: linhas ignoradas, arquivo fora de UTF-8). Só contagens e texto fixo
   * do parser; ficam fora do `Report` e não vão para o link nem para os cards.
   */
  warnings?: readonly string[];
}

/** `/relatorio`: a resenha real. Sem relatório em memória, explica e leva de volta ao Estúdio. */
export function ReportPage({ report, warnings = [] }: ReportPageProps) {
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
          aberto direto. Escolha a conversa de novo: leva poucos segundos.
        </p>
        <div className="not-found-actions">
          <Link to="/estudio" className="btn btn-primary">
            Criar resenha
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
      {warnings.length > 0 && (
        <aside className="example-banner report-warnings" aria-labelledby="report-warnings-title">
          <h2 id="report-warnings-title" className="report-warnings-title">
            Avisos da leitura
          </h2>
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <p>
            A resenha foi montada mesmo assim. Se algum número parecer estranho, exporte a conversa de novo
            pelo WhatsApp (Mais opções → Exportar conversa → Sem mídia) e escolha o arquivo novo em “Criar
            resenha”.
          </p>
        </aside>
      )}
      <ReportView
        report={report}
        afterCover={
          <div className="story-launch">
            <StoryButton report={report} />
          </div>
        }
      />
      <ShareLink report={report} />
      <section className="example-cta sticker" aria-labelledby="report-again-title">
        <h2 id="report-again-title">Mais uma rodada?</h2>
        <p>Dá para montar a resenha de outra conversa. Esta aqui some quando a página recarrega.</p>
        <Link to="/estudio" className="btn btn-primary btn-big">
          Criar outra resenha
        </Link>
      </section>
    </div>
  );
}
