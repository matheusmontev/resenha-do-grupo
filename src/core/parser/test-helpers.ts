import type { ParsedChat, SystemEventKind } from '../types.ts';

/** Invisíveis que nunca podem sobrar em nomes (inclui espaços duros). */
const INVISIBLE = new RegExp('[\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF\\u202F\\u00A0]');
const INVISIBLE_GLOBAL = new RegExp(INVISIBLE.source, 'g');
/** Marcas de direção/BOM que não podem sobrar no `raw` dos eventos. */
const BIDI = new RegExp('[\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]');
/** Marcador que sobrou no FIM do texto (no meio, é texto que a pessoa escreveu). */
const EDITED_MARKER = /<(?:Mensagem editada|Esta mensagem foi editada)\.?>\s*$/;
const GROUP_EVENTS: ReadonlySet<SystemEventKind> = new Set([
  'created',
  'added',
  'removed',
  'renamed',
  'icon_changed',
  'description_changed',
  'admin_changed',
]);

function nameProblem(name: string): string | null {
  if (name.replace(INVISIBLE_GLOBAL, '').trim() === '') return 'vazio ou só com invisíveis';
  if (name !== name.trim()) return 'com espaço nas pontas';
  if (INVISIBLE.test(name)) return 'com caractere invisível';
  if (/\s{2}/.test(name)) return 'com espaços repetidos';
  return null;
}

/** Confere as garantias do `ParsedChat` (as mesmas que a Tarefa 3 pode assumir). Devolve os problemas. */
export function checkParsedChat(chat: ParsedChat): string[] {
  const problems: string[] = [];
  const counts = new Map<string, number>();

  let prevTs = -Infinity;
  for (const m of chat.messages) {
    counts.set(m.author, (counts.get(m.author) ?? 0) + 1);
    if (!Number.isFinite(m.ts)) problems.push(`ts inválido em mensagem de ${m.author}`);
    if (m.ts < prevTs) problems.push(`mensagem fora de ordem cronológica: ${m.ts} < ${prevTs}`);
    prevTs = m.ts;
    const bad = nameProblem(m.author);
    if (bad !== null) problems.push(`autor ${bad}: "${m.author}"`);
    if (m.kind !== 'text' && m.text !== '') problems.push(`mídia com texto: ${m.kind}`);
    if (EDITED_MARKER.test(m.text)) problems.push('marcador de edição no texto');
  }

  prevTs = -Infinity;
  for (const e of chat.events) {
    if (!Number.isFinite(e.ts)) problems.push(`ts inválido em evento ${e.kind}`);
    if (e.ts < prevTs) problems.push(`evento fora de ordem cronológica: ${e.ts} < ${prevTs}`);
    prevTs = e.ts;
    for (const who of [e.actor, e.target]) {
      if (who === undefined) continue;
      const bad = nameProblem(who);
      if (bad !== null) problems.push(`pessoa ${bad} em evento ${e.kind}: "${who}"`);
    }
    if (BIDI.test(e.raw)) problems.push(`raw com caractere invisível em ${e.kind}`);
  }

  if (chat.participants.length < 2) problems.push('menos de 2 participantes (D2)');
  if (new Set(chat.participants).size !== chat.participants.length) problems.push('participante repetido');
  for (const p of chat.participants) {
    if (!counts.has(p)) problems.push(`participante sem mensagem: ${p}`);
    const bad = nameProblem(p);
    if (bad !== null) problems.push(`participante ${bad}: "${p}"`);
  }
  for (const a of counts.keys()) {
    if (!chat.participants.includes(a)) problems.push(`autor fora de participants: ${a}`);
  }
  const collator = new Intl.Collator('pt-BR');
  for (let i = 1; i < chat.participants.length; i++) {
    const a = chat.participants[i - 1] ?? '';
    const b = chat.participants[i] ?? '';
    const ca = counts.get(a) ?? 0;
    const cb = counts.get(b) ?? 0;
    if (ca < cb || (ca === cb && collator.compare(a, b) > 0)) {
      problems.push(`ordem errada: ${a} antes de ${b}`);
    }
  }
  const expectedGroup = chat.participants.length > 2 || chat.events.some((e) => GROUP_EVENTS.has(e.kind));
  if (chat.isGroup !== expectedGroup) problems.push(`isGroup = ${chat.isGroup}, esperado ${expectedGroup}`);
  if (!chat.isGroup && chat.participants.length !== 2) problems.push('dupla sem exatamente 2 pessoas');
  return problems;
}
