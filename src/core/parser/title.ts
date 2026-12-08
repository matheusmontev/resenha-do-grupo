import { cleanName } from './text.ts';

/*
 * Nomes de arquivo que o WhatsApp usa na exportação:
 * - Android: `Conversa do WhatsApp com Família Silva.txt` (ou `.zip`)
 * - iPhone:  `WhatsApp Chat - Família Silva.zip` (o `.txt` de dentro se chama `_chat.txt`)
 * Navegadores e sistemas costumam acrescentar " (1)", " (2)"… em downloads repetidos.
 */
const PREFIXES =
  /^(?:Conversa do WhatsApp com|Conversa do WhatsApp -|Conversa no WhatsApp com|WhatsApp Chat with|WhatsApp Chat -|WhatsApp Chat com)\s+(.+)$/i;

/** Título a partir do nome do arquivo; `undefined` se o nome não segue o padrão do WhatsApp. */
export function titleFromFileName(fileName: string | undefined): string | undefined {
  if (fileName === undefined) return undefined;
  const base = fileName.split(/[\\/]/).pop() ?? '';
  const noExt = base.replace(/\.(?:txt|zip)$/i, '');
  const noCopy = noExt.replace(/\s*\(\d{1,3}\)$/, '');
  const m = PREFIXES.exec(cleanName(noCopy));
  const title = m?.[1]?.trim();
  return title === undefined || title === '' ? undefined : title;
}
