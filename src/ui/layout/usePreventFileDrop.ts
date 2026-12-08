import { useEffect } from 'react';

function carriesFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/**
 * Impede que soltar um arquivo FORA da área de envio faça o navegador abrir o arquivo na aba (o que
 * descartaria o relatório em memória e o processamento em andamento).
 *
 * Só age quando ninguém tratou o evento antes: a área de envio do Estúdio (`Dropzone`) chama
 * `preventDefault` no próprio `dragover`/`drop`, então continua funcionando normalmente.
 * Fora dela, o cursor mostra "não pode soltar aqui" (`dropEffect = 'none'`).
 */
export function usePreventFileDrop(): void {
  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      if (event.defaultPrevented || !carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
    };
    const onDrop = (event: DragEvent) => {
      if (event.defaultPrevented || !carriesFiles(event)) return;
      event.preventDefault();
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
}
