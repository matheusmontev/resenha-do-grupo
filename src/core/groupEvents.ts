/**
 * Evidência de grupo nos eventos de sistema (D2), compartilhada pelo parser e pela validação do motor.
 */
import type { SystemEvent, SystemEventKind } from './types.ts';

/** Eventos que só acontecem em grupo. */
export const GROUP_EVENTS: ReadonlySet<SystemEventKind> = new Set<SystemEventKind>([
  'created',
  'added',
  'removed',
  'renamed',
  'icon_changed',
  'description_changed',
  'admin_changed',
]);

/** Entrada/saída que cita o grupo explicitamente ("saiu do grupo", "entrou usando o link deste grupo"). */
const EXPLICIT_GROUP = /\b(?:saiu|entrou)\b.*\b(?:grupo|comunidade)\b/iu;

/** `true` se o evento prova que a conversa é de grupo. Entrada/saída sem citar o grupo continua ambígua. */
export function isGroupEvidence(event: Pick<SystemEvent, 'kind' | 'raw'>): boolean {
  if (GROUP_EVENTS.has(event.kind)) return true;
  return (event.kind === 'left' || event.kind === 'joined') && EXPLICIT_GROUP.test(event.raw);
}
