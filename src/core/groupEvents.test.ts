import { describe, expect, it } from 'vitest';
import { isGroupEvidence } from './groupEvents.ts';
import { parseChat } from './parser/index.ts';

describe('QA final (T10): entrada/saída que cita o grupo é evidência de grupo (D2)', () => {
  it.each([
    ['Android, saiu do grupo', '01/02/2026 21:03 - Caio saiu do grupo'],
    ['Android, entrou pelo link', '01/02/2026 21:03 - Caio entrou usando o link de convite deste grupo'],
    ['iPhone, saiu do grupo', '[01/02/2026 21:03:00] Resenha da turma: ‎Caio saiu do grupo.'],
  ])('%s → grupo com 2 autores', (_, line) => {
    const android = line.startsWith('01/');
    const head = android
      ? '01/02/2026 21:01 - Ana: teste do grupo\n01/02/2026 21:02 - Bia: oi turma\n'
      : '[01/02/2026 21:01:00] Ana: teste do grupo\n[01/02/2026 21:02:00] Bia: oi turma\n';
    const chat = parseChat(head + line, { sourceName: 'Conversa do WhatsApp com Resenha da turma.txt' });
    expect(chat.participants).toEqual(['Ana', 'Bia']);
    expect(chat.isGroup).toBe(true);
  });

  it('saída sem citar o grupo continua ambígua (dupla)', () => {
    expect(isGroupEvidence({ kind: 'left', raw: 'Caio saiu' })).toBe(false);
    expect(isGroupEvidence({ kind: 'left', raw: 'Caio saiu do grupo' })).toBe(true);
    expect(isGroupEvidence({ kind: 'added', raw: 'Ana adicionou Caio' })).toBe(true);
  });
});
