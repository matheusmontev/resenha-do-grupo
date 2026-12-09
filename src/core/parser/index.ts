/**
 * Parser das exportações do WhatsApp (Tarefa 2). API pública usada pelo Web Worker (Tarefa 6):
 * `readExport(file)` → `{ text, sourceName, encoding, warnings }` e
 * `parseChat(text, { sourceName, warnings, onProgress })` → `ParsedChat` (mensagens e eventos em ordem de `ts`).
 * Erros: `ParseError` com `code` estável e `message` em pt-BR pronta para o usuário.
 */
export { ParseError, PARSE_ERROR_MESSAGES } from './errors.ts';
export type { ParseErrorCode } from './errors.ts';
export { parseChat, UNNAMED_CONTACT } from './parse.ts';
export type { ParseOptions } from './parse.ts';
export { READ_CHUNK_BYTES, readExport } from './read.ts';
export { DEFAULT_MAX_FILE_BYTES, DEFAULT_MAX_TEXT_BYTES } from './read.ts';
export type { ExportFile, ExportText, ReadLimits, ReadOptions, TextEncoding } from './read.ts';
export { titleFromFileName } from './title.ts';
