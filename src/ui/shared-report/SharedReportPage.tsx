import { useEffect, useState } from 'react';
import { LinkError, decodeReport } from '../../core/share/link.ts';
import type { Report } from '../../core/types.ts';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { ReportView } from '../report/ReportView.tsx';
import { Link } from '../router/Link.tsx';
import '../pages/pages.css';
import './shared.css';

type Decoded = { hash: string; report: Report } | { hash: string; error: string };

const UNEXPECTED =
  'Não conseguimos abrir este link. Confira se ele foi copiado inteiro ou peça um link novo.';

export interface SharedReportPageProps {
  /** Fragmento atual (`#…`), de `useLocation().hash`. Só é usado para decodificar: nunca é logado. */
  hash: string;
}

/**
 * `/r#…`: abre uma resenha recebida por link, sem processar arquivo. O relatório vem do `#` (que o navegador
 * nunca manda ao servidor), decodificado por `decodeReport` (sem palavras, D1) e mostrado no `ReportView`.
 */
export function SharedReportPage({ hash }: SharedReportPageProps) {
  const [decoded, setDecoded] = useState<Decoded | null>(null);

  useEffect(() => {
    let alive = true;
    decodeReport(hash).then(
      (report) => {
        if (alive) setDecoded({ hash, report });
      },
      (error: unknown) => {
        // Só a mensagem do erro tipado vai para a tela; nada do link é registrado.
        if (alive) setDecoded({ hash, error: error instanceof LinkError ? error.message : UNEXPECTED });
      },
    );
    return () => {
      alive = false;
    };
  }, [hash]);

  // Resultado de outro `#` (o usuário trocou de link) ainda conta como carregando.
  const current = decoded?.hash === hash ? decoded : null;
  useDocumentTitle(
    !current ? 'Abrindo resenha' : 'report' in current ? 'Resenha compartilhada' : 'Link não abriu',
  );

  if (!current) {
    return (
      <p className="shared-loading" role="status">
        Abrindo a resenha…
      </p>
    );
  }

  if ('error' in current) {
    return (
      <section className="not-found" aria-labelledby="shared-error-title">
        <p className="not-found-code" aria-hidden="true">
          🔗
        </p>
        <h1 id="shared-error-title">Este link não abriu</h1>
        <p role="alert">{current.error}</p>
        <div className="not-found-actions">
          <Link to="/estudio" className="btn btn-primary">
            Montar uma resenha no Estúdio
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
      <aside className="example-banner" aria-label="Sobre esta resenha">
        <p>
          <strong>Resenha compartilhada por link.</strong> Traz só números, nomes e emojis: nenhuma mensagem
          da conversa veio junto.
        </p>
      </aside>
      <ReportView report={current.report} />
      <section className="example-cta sticker" aria-labelledby="shared-cta-title">
        <h2 id="shared-cta-title">Quer a resenha da sua conversa?</h2>
        <p>Leva menos de um minuto, e o arquivo não sai do seu aparelho.</p>
        <Link to="/estudio" className="btn btn-primary btn-big">
          Montar minha resenha
        </Link>
      </section>
    </div>
  );
}
