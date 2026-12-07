import { useState } from 'react';
import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { Link } from '../router/Link.tsx';
import { Studio, type StudioStatus } from '../studio/Studio.tsx';
import { formatBytes } from '../studio/validateFile.ts';

/**
 * `/estudio`. NESTA ETAPA o processamento é um stub: ao receber o arquivo, mostra um aviso.
 *
 * Tarefa 6: troque o stub pelo worker. Mantenha `Studio` controlado:
 * - `onFile` → inicia o worker (`status: 'processing'`, `progress` vindo das mensagens do worker);
 * - `onCancel` → `worker.terminate()` e volta para `idle`;
 * - erro do worker → `status: 'error'` + mensagem em pt-BR; `onRetry` volta para `idle`;
 * - sucesso → guarda o `Report` no estado do `App` e navega para `/relatorio`.
 */
export function StudioPage() {
  useDocumentTitle('Estúdio');
  const [status, setStatus] = useState<StudioStatus>('idle');
  const [received, setReceived] = useState<{ name: string; size: number } | null>(null);

  // U2: cancelar e tentar de novo limpam tudo (estado, arquivo recebido). Manter o estado do Estúdio
  // entre navegações (sair e voltar para /estudio) fica para a Tarefa 6, junto com o worker.
  function reset() {
    setStatus('idle');
    setReceived(null);
  }

  return (
    <Studio
      status={status}
      progress={0}
      error={null}
      onFile={(file) => setReceived({ name: file.name, size: file.size })}
      onCancel={reset}
      onRetry={reset}
    >
      <div aria-live="polite">
        {received && (
          <section className="studio-notice sticker" aria-labelledby="studio-notice-title">
            <h2 id="studio-notice-title">Arquivo recebido</h2>
            <p>
              <strong>{received.name}</strong> ({formatBytes(received.size)}) passou na conferência. A leitura
              da conversa chega na próxima etapa do projeto; por enquanto, dá para ver como a resenha vai
              ficar.
            </p>
            <Link to="/exemplo" className="btn btn-primary">
              Ver o exemplo
            </Link>
          </section>
        )}
      </div>
    </Studio>
  );
}
