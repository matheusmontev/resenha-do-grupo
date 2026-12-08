import { useCallback, useState } from 'react';
import type { Report } from '../../core/types.ts';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import type { ChatProcessor } from '../processing/useChatProcessor.ts';
import { Link } from '../router/Link.tsx';
import { isInternalClick } from '../router/router.ts';
import { Studio } from '../studio/Studio.tsx';
import { useSharedFile } from '../studio/useSharedFile.ts';
import { checkFile } from '../studio/validateFile.ts';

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
  useDocumentTitle('Estúdio');
  const { state, start, cancel, reset } = processor;
  const failed = state.status === 'error';
  // Arquivo vindo do "Compartilhar" do Android (share target): passa pela mesma conferência do seletor
  // (extensão e tamanho) e entra pelo mesmo `start`.
  const [sharedError, setSharedError] = useState<string | null>(null);
  const onSharedFile = useCallback(
    (file: File) => {
      const check = checkFile(file);
      if (check.ok) {
        setSharedError(null);
        start(file);
      } else {
        setSharedError(check.message);
      }
    },
    [start],
  );
  const shared = useSharedFile(onSharedFile);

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
        {shared === 'loading' && <p className="studio-shared">Abrindo o arquivo compartilhado…</p>}
        {sharedError && state.status === 'idle' && (
          <section className="studio-notice sticker" aria-labelledby="studio-shared-title">
            <h2 id="studio-shared-title">Esse arquivo compartilhado não serve</h2>
            <p>{sharedError}</p>
          </section>
        )}
        {shared === 'missing' && state.status === 'idle' && (
          <section className="studio-notice sticker" aria-labelledby="studio-shared-title">
            <h2 id="studio-shared-title">O arquivo compartilhado não chegou</h2>
            <p>
              Não encontramos uma conversa exportada (<code>.txt</code> ou <code>.zip</code>) no que foi
              compartilhado. Tente de novo pelo WhatsApp em <em>Exportar conversa</em>, ou escolha o arquivo
              aqui em cima.
            </p>
          </section>
        )}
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
