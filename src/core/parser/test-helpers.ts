import type { ParsedChat } from '../types.ts';

const INVISIBLE = new RegExp('[\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF\\u202F\\u00A0]');

/** Confere as garantias do `ParsedChat` (as mesmas que a Tarefa 3 pode assumir). Devolve os problemas. */
export function checkParsedChat(chat: ParsedChat): string[] {
  const problems: string[] = [];
  const counts = new Map<string, number>();
  for (const m of chat.messages) {
    counts.set(m.author, (counts.get(m.author) ?? 0) + 1);
    if (!Number.isFinite(m.ts)) problems.push(`ts inválido em mensagem de ${m.author}`);
    if (m.author === '' || m.author !== m.author.trim()) problems.push(`autor mal formado: "${m.author}"`);
    if (INVISIBLE.test(m.author)) problems.push(`autor com caractere invisível: "${m.author}"`);
    if (m.kind !== 'text' && m.text !== '') problems.push(`mídia com texto: ${m.kind}`);
    if (/<(?:Mensagem editada|Esta mensagem foi editada)>/.test(m.text))
      problems.push('marcador de edição no texto');
  }
  for (const e of chat.events) {
    if (!Number.isFinite(e.ts)) problems.push(`ts inválido em evento ${e.kind}`);
  }
  if (chat.participants.length < 2) problems.push('menos de 2 participantes (D2)');
  if (new Set(chat.participants).size !== chat.participants.length) problems.push('participante repetido');
  if (chat.participants.length !== counts.size) problems.push('participants ≠ autores das mensagens');
  const collator = new Intl.Collator('pt-BR');
  for (let i = 1; i < chat.participants.length; i++) {
    const a = chat.participants[i - 1] ?? '';
    const b = chat.participants[i] ?? '';
    const ca = counts.get(a) ?? 0;
    const cb = counts.get(b) ?? 0;
    if (ca < cb || (ca === cb && collator.compare(a, b) > 0))
      problems.push(`ordem errada: ${a} antes de ${b}`);
  }
  if (!chat.isGroup && chat.participants.length !== 2) problems.push('dupla sem exatamente 2 pessoas');
  if (chat.participants.length > 2 && !chat.isGroup) problems.push('mais de 2 pessoas e isGroup = false');
  return problems;
}
