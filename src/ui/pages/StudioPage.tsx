import type { Report } from '../../core/types.ts';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import type { ChatProcessor } from '../processing/useChatProcessor.ts';
import { Link } from '../router/Link.tsx';
import { Studio } from '../studio/Studio.tsx';

export interface StudioPageProps {
  /** Processador do `App` (vive acima das rotas: o processamento continua se a pessoa sair do Estúdio). */
  processor: ChatProcessor;
  /** Último relatório pronto (só em memória), para oferecer "ver a resenha" de novo. */
  report: Report | null;
}

/**
 * `/estudio`: entrega do arquivo e processamento no Web Worker.
 * - `onFile` → `processing` com o progresso do worker; `onCancel` → `worker.terminate()` e `idle`;
 * - erro → `error` com a mensagem em pt-BR; `onRetry` → `idle`;
 * - sucesso → o `App` guarda o `Report` e navega para `/relatorio`.
 */
export function StudioPage({ processor, report }: StudioPageProps) {
  useDocumentTitle('Estúdio');
  const { state, start, cancel, reset } = processor;

  return (
    <Studio
      status={state.status}
      progress={state.progress}
      error={state.error?.message ?? null}
      fileName={state.fileName ?? undefined}
      onFile={start}
      onCancel={cancel}
      onRetry={reset}
    >
      <div aria-live="polite">
        {state.status === 'idle' && report && (
          <section className="studio-notice sticker" aria-labelledby="studio-ready-title">
            <h2 id="studio-ready-title">Sua resenha está pronta</h2>
            <p>
              {report.stats.title ? (
                <>
                  A resenha de <strong>{report.stats.title}</strong> continua aberta neste aparelho.
                </>
              ) : (
                'A última resenha continua aberta neste aparelho.'
              )}{' '}
              Para montar outra, é só entregar um novo arquivo acima.
            </p>
            <Link to="/relatorio" className="btn btn-primary">
              Ver a resenha
            </Link>
          </section>
        )}
      </div>
    </Studio>
  );
}
