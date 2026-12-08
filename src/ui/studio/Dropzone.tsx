import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent, type Ref } from 'react';
import { LargeFileDialog } from './LargeFileDialog.tsx';
import { ACCEPT_ATTRIBUTE, checkFile } from './validateFile.ts';

export interface DropzoneProps {
  /** Chamado só com arquivo válido (extensão e tamanho conferidos; acima de 100 MB, depois de confirmar). */
  onFile: (file: File) => void;
  disabled?: boolean;
  /** Ref do `<input type="file">`, para o Estúdio devolver o foco a ele. */
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Quanto esperar, depois que o seletor fecha, para mostrar "Recebendo o arquivo…". Abaixo disso o arquivo
 * costuma chegar na hora e o aviso só piscaria.
 */
export const RECEIVING_DELAY_MS = 800;

/** `true` se algum item solto é uma pasta (Chrome, Edge, Firefox e Safari expõem `webkitGetAsEntry`). */
function hasDirectory(items: DataTransferItemList | undefined): boolean {
  if (!items) return false;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item?.kind === 'file' && item.webkitGetAsEntry?.()?.isDirectory) return true;
  }
  return false;
}

/**
 * Área de arrastar e soltar. Por baixo é um `<input type="file">` de verdade (focável por Tab,
 * abre com Enter/Espaço e funciona com leitores de tela); a área inteira é o `<label>` dele.
 */
export function Dropzone({ onFile, disabled = false, inputRef }: DropzoneProps) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Arquivo grande esperando a confirmação da pessoa. */
  const [pending, setPending] = useState<File | null>(null);
  /**
   * O seletor fechou e o arquivo ainda não chegou. No celular, um arquivo que está só na nuvem (Google Drive
   * etc.) é baixado inteiro antes de o navegador entregá-lo à página, e nesse meio-tempo não chega evento
   * nenhum: sem este aviso a tela ficava parada, como se nada tivesse acontecido.
   */
  const [receiving, setReceiving] = useState(false);
  /** O seletor foi aberto e ainda não houve `change` nem `cancel`. */
  const pickingRef = useRef(false);
  const receivingTimer = useRef<number | undefined>(undefined);

  function stopWaiting() {
    pickingRef.current = false;
    window.clearTimeout(receivingTimer.current);
    setReceiving(false);
  }

  useEffect(() => {
    const input = document.getElementById(inputId);
    // Voltar do seletor devolve o foco à janela (e, no celular, a visibilidade à página).
    function handleReturn() {
      if (!pickingRef.current || document.visibilityState === 'hidden') return;
      window.clearTimeout(receivingTimer.current);
      receivingTimer.current = window.setTimeout(() => {
        if (pickingRef.current) setReceiving(true);
      }, RECEIVING_DELAY_MS);
    }
    // Navegadores atuais avisam quando o seletor fecha sem arquivo.
    function handleCancel() {
      pickingRef.current = false;
      window.clearTimeout(receivingTimer.current);
      setReceiving(false);
    }
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    input?.addEventListener('cancel', handleCancel);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
      input?.removeEventListener('cancel', handleCancel);
      window.clearTimeout(receivingTimer.current);
    };
  }, [inputId]);

  function accept(files: FileList | null, from: 'picker' | 'drop') {
    if (!files || files.length === 0) {
      // Fechar o seletor sem escolher nada não é erro; soltar algo que não é arquivo (texto, link) é.
      if (from === 'drop') {
        setError('Isso não é um arquivo. Solte o .txt ou o .zip exportado do WhatsApp.');
      }
      return;
    }
    if (files.length > 1) {
      setError('Solte um arquivo só: a exportação de uma conversa por vez.');
      return;
    }
    const file = files[0]!;
    const check = checkFile(file);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError(null);
    if (check.large) {
      setPending(file);
      return;
    }
    onFile(file);
  }

  function confirmLarge() {
    const file = pending;
    setPending(null);
    if (file) onFile(file);
  }

  function cancelLarge() {
    setPending(null);
    document.getElementById(inputId)?.focus();
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    stopWaiting();
    accept(event.target.files, 'picker');
    // Permite escolher o mesmo arquivo de novo depois de um erro.
    event.target.value = '';
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    if (disabled) return;
    event.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    if (hasDirectory(event.dataTransfer.items)) {
      setError(
        'Isso é uma pasta. Solte só o arquivo .txt ou .zip da conversa (o .zip não precisa ser aberto).',
      );
      return;
    }
    accept(event.dataTransfer.files, 'drop');
  }

  return (
    <div className="dropzone-wrap">
      <input
        ref={inputRef}
        id={inputId}
        className="dropzone-input"
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        aria-label="Escolher o arquivo da conversa"
        disabled={disabled}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        aria-invalid={error ? true : undefined}
        onChange={handleChange}
        onClick={() => {
          pickingRef.current = true;
        }}
      />
      <label
        htmlFor={inputId}
        className="dropzone"
        data-dragging={dragging || undefined}
        data-disabled={disabled || undefined}
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <span className="dropzone-icon" aria-hidden="true">
          📥
        </span>
        <span className="dropzone-title">
          {dragging ? 'Pode soltar!' : 'Solte aqui o arquivo da conversa'}
        </span>
        <span className="dropzone-action">ou toque para escolher</span>
        <span id={hintId} className="dropzone-hint">
          Aceita .txt ou .zip exportado do WhatsApp. Sem mídia fica bem mais leve.
        </span>
      </label>
      {error && (
        <p id={errorId} className="dropzone-error" role="alert">
          {error}
        </p>
      )}
      {receiving && (
        <div className="dropzone-receiving" role="status">
          <span className="dropzone-spinner" aria-hidden="true" />
          <div className="dropzone-receiving-body">
            <p className="dropzone-receiving-title">Recebendo o arquivo…</p>
            <p>
              Se ele está no Google Drive ou em outra nuvem, o celular baixa o arquivo inteiro antes de
              entregar para cá. Com fotos e vídeos dentro, isso pode levar alguns minutos: deixe esta tela
              aberta.
            </p>
            <button type="button" className="btn btn-quiet" onClick={stopWaiting}>
              Não escolhi nenhum arquivo
            </button>
          </div>
        </div>
      )}
      {pending && <LargeFileDialog file={pending} onConfirm={confirmLarge} onCancel={cancelLarge} />}
    </div>
  );
}
