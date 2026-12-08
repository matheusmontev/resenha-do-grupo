import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { formatBytes } from './validateFile.ts';

export interface LargeFileDialogProps {
  file: { name: string; size: number };
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmação para arquivos grandes (acima de `LARGE_FILE_BYTES`). Tudo é lido no aparelho, então um
 * `.zip` com mídia pode deixar o navegador lento ou travar: a pessoa decide se quer seguir.
 * Modal acessível: foco começa em "Cancelar", Tab circula entre os botões e Esc cancela.
 */
export function LargeFileDialog({ file, onConfirm, onCancel }: LargeFileDialogProps) {
  const titleId = useId();
  const textId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const buttons = Array.from(dialogRef.current.querySelectorAll<HTMLButtonElement>('button'));
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="large-file-backdrop" onClick={onCancel}>
      <div
        ref={dialogRef}
        className="large-file-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        onKeyDown={handleKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="large-file-title">
          <span aria-hidden="true">🐘 </span>Arquivo pesadão
        </h2>
        <div id={textId}>
          <p>
            <strong>“{file.name}”</strong> tem <strong>{formatBytes(file.size)}</strong>, mais de 100 MB.
          </p>
          <p>
            A leitura acontece toda aqui no seu aparelho, então pode demorar bastante e o navegador pode ficar
            lento ou até travar no meio. Quer continuar mesmo assim?
          </p>
          <p className="large-file-tip">
            Dica: exportando a conversa “Sem mídia”, o arquivo fica leve e a resenha sai igualzinha.
          </p>
        </div>
        <div className="large-file-actions">
          <button ref={cancelRef} type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={onConfirm}>
            Continuar mesmo assim
          </button>
        </div>
      </div>
    </div>
  );
}
