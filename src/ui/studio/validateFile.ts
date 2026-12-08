/**
 * Validação do arquivo escolhido no Estúdio, ANTES de ler o conteúdo.
 * Confere só extensão e tamanho; o formato da conversa é conferido pelo parser (Tarefas 2 e 6).
 */
import { formatNumber } from '../format.ts';

/** Extensões aceitas (a exportação do WhatsApp gera `.txt` no Android e `.zip` no iPhone). */
export const ACCEPTED_EXTENSIONS = ['.txt', '.zip'] as const;

/** Valor do atributo `accept` do `<input type="file">`. */
export const ACCEPT_ATTRIBUTE = '.txt,.zip,text/plain,application/zip';

/**
 * A partir daqui o Estúdio pede confirmação antes de ler: 100 MB. Uma exportação sem mídia com 100 mil
 * mensagens fica bem abaixo de 20 MB; acima disso quase sempre é uma exportação COM mídia (fotos e vídeos
 * dentro do `.zip`), que funciona, mas é lida inteira na memória do aparelho e pode deixá-lo lento.
 */
export const LARGE_FILE_BYTES = 100 * 1024 * 1024;

/**
 * Teto técnico: 1 GB (o mesmo `DEFAULT_MAX_FILE_BYTES` do leitor). Acima disso o navegador não costuma
 * conseguir carregar o arquivo na memória, nem com confirmação.
 */
export const MAX_FILE_BYTES = 1024 * 1024 * 1024;

export type FileCheck = { ok: true; large: boolean } | { ok: false; message: string };

/** Tamanho legível: "850 KB", "12,4 MB", "1,5 GB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${formatNumber(bytes)} bytes`;
  if (bytes < 1024 * 1024) return `${formatNumber(Math.round(bytes / 1024))} KB`;
  const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  if (bytes < 1024 * 1024 * 1024) return `${decimal.format(bytes / (1024 * 1024))} MB`;
  return `${decimal.format(bytes / (1024 * 1024 * 1024))} GB`;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
}

/**
 * Confere extensão (`.txt`/`.zip`, sem diferenciar maiúsculas) e tamanho (número finito, de 1 byte a
 * `MAX_FILE_BYTES`). `large` indica arquivo acima de `LARGE_FILE_BYTES`: o Estúdio pede confirmação.
 */
export function checkFile(file: { name: string; size: number }): FileCheck {
  const ext = extensionOf(file.name);
  // Shared exports may lose their extension; the parser validates the actual content.
  if (ext !== '' && !(ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      message: `"${file.name}" não é uma exportação do WhatsApp. Escolha o arquivo .txt ou .zip que o WhatsApp gera em "Exportar conversa".`,
    };
  }
  if (!Number.isFinite(file.size) || file.size < 0) {
    return {
      ok: false,
      message: `Não deu para ler o tamanho de "${file.name}". Exporte a conversa de novo e escolha o arquivo gerado.`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      message: `"${file.name}" está vazio. Exporte a conversa de novo e escolha o arquivo gerado.`,
    };
  }
  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      message: `"${file.name}" tem ${formatBytes(file.size)}, acima do limite de ${formatBytes(MAX_FILE_BYTES)}. Exporte de novo escolhendo "Sem mídia".`,
    };
  }
  return { ok: true, large: file.size > LARGE_FILE_BYTES };
}
