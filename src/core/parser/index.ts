/**
 * Parser das exportações do WhatsApp (Tarefa 2). API pública usada pelo Web Worker (Tarefa 6):
 * `readExport(file)` → `{ text, sourceName }` e `parseChat(text, { sourceName, onProgress })` → `ParsedChat`.
 * Erros: `ParseError` com `code` estável e `message` em pt-BR pronta para o usuário.
 */
export { ParseError, PARSE_ERROR_MESSAGES } from './errors.ts';
export type { ParseErrorCode } from './errors.ts';
export { parseChat } from './parse.ts';
export type { ParseOptions } from './parse.ts';
export { readExport } from './read.ts';
export type { ExportFile, ExportText } from './read.ts';
export { titleFromFileName } from './title.ts';
