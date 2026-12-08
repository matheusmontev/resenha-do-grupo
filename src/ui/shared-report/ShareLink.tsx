import { useId, useRef, useState } from 'react';
import { LONG_LINK_CHARS, LinkError, decodeReport, encodeReport } from '../../core/share/link.ts';
import type { Report } from '../../core/types.ts';
import './shared.css';

type State =
  | { step: 'idle' }
  | { step: 'confirm' }
  | { step: 'working' }
  | { step: 'copied'; url: string }
  | { step: 'manual'; url: string }
  | { step: 'failed'; reason: 'too_large' | 'other' };

export interface ShareLinkProps {
  report: Report;
}

/** Endereço completo do link: `/r#v1.…` na origem atual. */
function sharedReportUrl(hash: string): string {
  return `${window.location.origin}/r#${hash}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * "Copiar link" do `/relatorio`. Antes de copiar, avisa que os nomes aparecem no link (e que mensagens e
 * palavras não vão). Copia com `navigator.clipboard`; se não der (permissão, navegador antigo, página sem
 * HTTPS), mostra o link num campo para copiar à mão.
 */
export function ShareLink({ report }: ShareLinkProps) {
  const [state, setState] = useState<State>({ step: 'idle' });
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const noticeId = useId();

  async function confirm() {
    setState({ step: 'working' });
    let url: string;
    try {
      const hash = await encodeReport(report);
      // Confere com o mesmo decodificador da rota `/r`: nunca confirma a cópia de um link que não abriria.
      await decodeReport(hash);
      url = sharedReportUrl(hash);
    } catch (error) {
      setState({
        step: 'failed',
        reason: error instanceof LinkError && error.code === 'too_large' ? 'too_large' : 'other',
      });
      return;
    }
    if (await copyText(url)) setState({ step: 'copied', url });
    else {
      setState({ step: 'manual', url });
      // Seleciona o texto para facilitar o "copiar" do sistema.
      queueMicrotask(() => fieldRef.current?.select());
    }
  }

  const url = state.step === 'copied' || state.step === 'manual' ? state.url : null;

  return (
    <section className="share-link sticker" aria-labelledby={titleId}>
      <h2 id={titleId}>Mandar por link</h2>
      <p>Quem abrir o link vê esta resenha no navegador, sem precisar do arquivo da conversa.</p>

      {state.step === 'idle' && (
        <button type="button" className="btn btn-primary" onClick={() => setState({ step: 'confirm' })}>
          Copiar link
        </button>
      )}

      {(state.step === 'confirm' || state.step === 'working') && (
        <div className="share-link-confirm" role="group" aria-describedby={noticeId}>
          <p id={noticeId} className="share-link-notice">
            <strong>Atenção: os nomes das pessoas aparecem no link.</strong> Ele leva números, nomes, emojis e
            o título da conversa. Mensagens e palavras ficam de fora. Mande só para quem já está na conversa.
          </p>
          <div className="share-link-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void confirm()}
              disabled={state.step === 'working'}
            >
              {state.step === 'working' ? 'Gerando o link…' : 'Entendi, copiar link'}
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => setState({ step: 'idle' })}
              disabled={state.step === 'working'}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {state.step === 'copied' && (
        <p role="status" className="share-link-done">
          Link copiado! É só colar na conversa.
        </p>
      )}

      {state.step === 'manual' && (
        <div className="share-link-manual">
          <p role="status">Não deu para copiar sozinho. Copie o link abaixo:</p>
          <textarea
            ref={fieldRef}
            className="share-link-field"
            readOnly
            value={state.url}
            aria-label="Link da resenha"
            rows={3}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}

      {state.step === 'failed' && (
        <p role="alert">
          {state.reason === 'too_large'
            ? 'Esta resenha tem dados demais para caber num link. Mande os cards de imagem no lugar.'
            : 'Não conseguimos gerar um link que abra esta resenha. Mande os cards de imagem no lugar.'}
        </p>
      )}

      {url !== null && url.length > LONG_LINK_CHARS && (
        <p className="share-link-long">
          Este link ficou comprido ({url.length.toLocaleString('pt-BR')} caracteres) e alguns apps podem
          cortá-lo. Se não abrir do outro lado, mande os cards de imagem.
        </p>
      )}
    </section>
  );
}
