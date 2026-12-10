import { useEffect, useRef, type ReactNode } from 'react';
import type { ProcessingStage } from '../../worker/protocol.ts';
import { STAGE_LABELS } from './stageLabels.ts';
import { Dropzone } from './Dropzone.tsx';
import { EXPORT_GUIDE_HEADING_ID, ExportGuide } from './ExportGuide.tsx';
import './studio.css';

/** Estado visual do Estúdio. Quem controla é o componente pai (na Tarefa 6, o worker). */
export type StudioStatus = 'idle' | 'processing' | 'error';

export interface StudioProps {
  /** `idle`: esperando arquivo · `processing`: lendo (barra + cancelar) · `error`: mensagem + tentar de novo. */
  status: StudioStatus;
  /** Progresso de 0 a 100 (usado em `processing`; valores fora da faixa são limitados). */
  progress: number;
  /**
   * Etapa real do processamento (vinda do worker). Quando informada, a legenda segue a etapa; sem ela, a
   * legenda é estimada pelo percentual.
   */
  stage?: ProcessingStage | null;
  /** Mensagem de erro em pt-BR (usada em `error`). */
  error?: string | null;
  /** Nome do arquivo em processamento, para mostrar na tela (opcional). */
  fileName?: string;
  /** Arquivo `.txt`/`.zip` válido escolhido (extensão e tamanho já conferidos pelo Estúdio). */
  onFile: (file: File) => void;
  /** Botão "Cancelar" durante o processamento. */
  onCancel: () => void;
  /** Botão "Tentar de novo" no erro: o pai deve voltar para `idle`. */
  onRetry: () => void;
  /** Conteúdo extra abaixo da área de envio (ex.: avisos). */
  children?: ReactNode;
}

/** Leva ao guia de exportação, sem mexer no `#` da URL, e põe o foco no título dele. */
function goToGuide() {
  const heading = document.getElementById(EXPORT_GUIDE_HEADING_ID);
  heading?.scrollIntoView?.({ block: 'start' });
  heading?.focus({ preventScroll: true });
}

/** Legenda estimada pelo percentual (só quando a etapa não é informada). */
function stageText(progress: number): string {
  if (progress < 15) return STAGE_LABELS.reading;
  if (progress < 75) return STAGE_LABELS.parsing;
  if (progress < 92) return STAGE_LABELS.stats;
  return STAGE_LABELS.trophies;
}

/**
 * Estúdio: onde a pessoa entrega a conversa.
 * Componente controlado: não lê arquivo nem guarda estado de processamento; só mostra o `status`.
 */
export function Studio({
  status,
  progress,
  stage,
  error,
  fileName,
  onFile,
  onCancel,
  onRetry,
  children,
}: StudioProps) {
  const pct = Math.round(Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0)));
  const statusRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousStatus = useRef(status);

  // Foco acompanha o estado (o botão focado some a cada troca):
  // processando/erro → painel; de volta a idle (cancelar, tentar de novo) → seletor de arquivo.
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = status;
    if (previous === status) return;
    if (status === 'idle') inputRef.current?.focus();
    else statusRef.current?.focus();
  }, [status]);

  // Montar já em processando/erro (ex.: a Tarefa 6 restaurando o estado) também leva o foco ao painel.
  useEffect(() => {
    if (previousStatus.current !== 'idle') statusRef.current?.focus();
  }, []);

  return (
    <div className="studio">
      <header className="studio-intro">
        <h1>Criar resenha</h1>
        <p>
          Escolha o arquivo exportado do WhatsApp e a resenha fica pronta aqui mesmo. A conversa é lida no seu
          aparelho e não vai para lugar nenhum.
        </p>
      </header>

      {status === 'idle' && (
        <div className="studio-pick">
          <Dropzone onFile={onFile} inputRef={inputRef} />
          <button type="button" className="btn btn-quiet dropzone-guide-link" onClick={goToGuide}>
            Ainda não tem o arquivo? Veja como exportar
          </button>
        </div>
      )}

      {status === 'processing' && (
        <div
          className="studio-panel sticker"
          ref={statusRef}
          tabIndex={-1}
          aria-labelledby="studio-processing"
        >
          <h2 id="studio-processing" className="studio-panel-title">
            Montando a resenha
          </h2>
          {fileName && <p className="studio-file">{fileName}</p>}
          <div
            className="progress"
            role="progressbar"
            aria-label="Progresso da leitura"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-valuetext={`${pct}%`}
          >
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <p className="progress-label">
            <span className="progress-pct">{pct}%</span> {stage ? STAGE_LABELS[stage] : stageText(pct)}
          </p>
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      )}

      {status === 'error' && (
        <div
          className="studio-panel studio-panel-error sticker"
          ref={statusRef}
          tabIndex={-1}
          aria-labelledby="studio-error"
        >
          <h2 id="studio-error" className="studio-panel-title">
            Não deu para ler esse arquivo
          </h2>
          <p role="alert" className="studio-error-message">
            {error ||
              'Algo deu errado durante a leitura. Confira se é a exportação do WhatsApp e tente de novo.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Tentar de novo
          </button>
        </div>
      )}

      {children}

      <ExportGuide />

      <ul className="studio-promises" aria-label="Garantias">
        <li>
          <span aria-hidden="true">🔒</span> Nada é enviado: sem servidor, sem cadastro.
        </li>
        <li>
          <span aria-hidden="true">📵</span> Exporte “Sem mídia”: fotos e vídeos não fazem falta.
        </li>
        <li>
          <span aria-hidden="true">👥</span> Funciona com grupo e com conversa a dois.
        </li>
      </ul>
    </div>
  );
}
