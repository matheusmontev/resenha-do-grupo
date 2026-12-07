import { useId, useState, type ChangeEvent, type DragEvent, type Ref } from 'react';
import { ACCEPT_ATTRIBUTE, checkFile } from './validateFile.ts';

export interface DropzoneProps {
  /** Chamado só com arquivo válido (extensão e tamanho conferidos). */
  onFile: (file: File) => void;
  disabled?: boolean;
  /** Ref do `<input type="file">`, para o Estúdio devolver o foco a ele. */
  inputRef?: Ref<HTMLInputElement>;
}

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
    onFile(file);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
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
          Aceita .txt ou .zip exportado do WhatsApp, até 100 MB.
        </span>
      </label>
      {error && (
        <p id={errorId} className="dropzone-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
