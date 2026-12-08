import { describe, expect, it } from 'vitest';
import { titleFromFileName } from './title.ts';

describe('titleFromFileName', () => {
  it.each([
    ['Conversa do WhatsApp com Família Silva.txt', 'Família Silva'],
    ['Conversa do WhatsApp com Família Silva.zip', 'Família Silva'],
    ['Conversa do WhatsApp com Família Silva (1).zip', 'Família Silva'],
    ['WhatsApp Chat - Vôlei de Quinta.zip', 'Vôlei de Quinta'],
    ['WhatsApp Chat - Ana 🌻.zip', 'Ana 🌻'],
    ['Conversa do WhatsApp - Turma.zip', 'Turma'],
    ['WhatsApp Chat with Bia.txt', 'Bia'],
    ['C:\\Users\\alguem\\Downloads\\Conversa do WhatsApp com Bia.txt', 'Bia'],
    ['pasta/Conversa do WhatsApp com Bia.txt', 'Bia'],
  ])('%s → %s', (name, title) => {
    expect(titleFromFileName(name)).toBe(title);
  });

  it.each([undefined, '', '_chat.txt', 'export.zip', 'Conversa do WhatsApp com .txt'])(
    'sem título para %s',
    (name) => {
      expect(titleFromFileName(name)).toBeUndefined();
    },
  );
});
