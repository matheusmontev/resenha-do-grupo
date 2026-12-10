import type { Report } from '../../core/types.ts';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import type { ChatProcessor } from '../processing/useChatProcessor.ts';
import { Link } from '../router/Link.tsx';
import { isInternalClick } from '../router/router.ts';
import { Studio } from '../studio/Studio.tsx';

export interface StudioPageProps {
  /** Processador do `App` (vive acima das rotas: o processamento continua se a pessoa sair do Estúdio). */
  processor: ChatProcessor;
  /** Último relatório pronto (só em memória), para oferecer "ver a resenha" de novo. */
  report: Report | null;
}

/**
 * `/estudio`: entrega do arquivo e processamento no Web Worker.
 * - `onFile` → `processing` com o progresso e a etapa reais do worker; `onCancel` → `worker.terminate()` e `idle`;
 * - erro → `error` com a mensagem em pt-BR; `onRetry` → `idle`;
 * - sucesso → o `App` guarda o `Report` e navega para `/relatorio`.
 * Um relatório anterior continua disponível (link) se o novo processamento falhar.
 */
export function StudioPage({ processor, report }: StudioPageProps) {
  useDocumentTitle('Criar resenha');
  const { state, start, cancel, reset } = processor;
  const failed = state.status === 'error';

  return (
    <Studio
      status={state.status}
      progress={state.progress}
      stage={state.stage}
      error={state.error?.message ?? null}
      fileName={state.fileName ?? undefined}
      onFile={start}
      onCancel={cancel}
      onRetry={reset}
    >
      <div aria-live="polite">
        {state.status !== 'processing' && report && (
          <section className="studio-notice sticker" aria-labelledby="studio-ready-title">
            <h2 id="studio-ready-title">
              {failed ? 'A resenha anterior continua aberta' : 'Sua resenha está pronta'}
            </h2>
            <p>
              {report.stats.title ? (
                <>
                  A resenha de <strong>{report.stats.title}</strong> continua aberta neste aparelho.
                </>
              ) : (
                'A última resenha continua aberta neste aparelho.'
              )}{' '}
              {failed
                ? 'O arquivo novo não deu certo, mas ela não se perdeu.'
                : 'Para montar outra, é só entregar um novo arquivo acima.'}
            </p>
            {/*
              Abrir a resenha anterior NESTA aba encerra o erro: ao voltar, o Estúdio está pronto para outro
              arquivo. Ctrl/⌘/Shift+clique ou botão do meio (nova aba/janela) mantêm o erro aqui.
            */}
            <Link
              to="/relatorio"
              className="btn btn-primary"
              onClick={failed ? (event) => isInternalClick(event) && reset() : undefined}
            >
              {failed ? 'Ver a resenha anterior' : 'Ver a resenha'}
            </Link>
          </section>
        )}
      </div>
    </Studio>
  );
}
