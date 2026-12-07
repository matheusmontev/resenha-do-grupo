import { describe, expect, it } from 'vitest';
import { classifyContent, isCallRecord, isEnglishMarker, kindFromFileName, stripEdited } from './content.ts';

describe('classifyContent', () => {
  it.each([
    ['oi tudo bem?', 'text'],
    ['', 'text'],
    ['<b>negrito</b>', 'text'],
    ['<Mídia oculta>', 'media_other'],
    ['<Arquivo de mídia oculto>', 'media_other'],
    ['imagem ocultada', 'image'],
    ['foto omitida', 'image'],
    ['vídeo omitido', 'video'],
    ['áudio ocultado', 'audio'],
    ['figurinha omitida', 'sticker'],
    ['GIF omitido', 'gif'],
    ['documento omitido', 'document'],
    ['Plano.pdf • 4 páginas documento omitido', 'document'],
    ['Cartão do contato omitido', 'contact'],
    ['cartão de contato omitido', 'contact'],
    ['Mensagem apagada', 'deleted'],
    ['Esta mensagem foi apagada.', 'deleted'],
    ['Você apagou esta mensagem.', 'deleted'],
    ['localização: https://maps.google.com/?q=1,2', 'location'],
    ['Localização em tempo real compartilhada', 'location'],
    ['ENQUETE:', 'poll'],
    ['<Mídia de visualização única oculta>', 'view_once'],
    ['foto de visualização única omitida', 'view_once'],
    ['manda a foto em visualização única por favor', 'text'],
    ['IMG-20260101-WA0001.jpg (arquivo anexado)', 'image'],
    ['<anexado: 00000012-PHOTO-2026-12-07-14-05-33.jpg>', 'image'],
    ['<anexado: 00000013-VIDEO-2026-12-07-14-05-33.mp4>', 'video'],
    ['<anexado: 00000014-AUDIO-2026-12-07-14-05-33.opus>', 'audio'],
    ['<anexado: 00000015-STICKER-2026-12-07-14-05-33.webp>', 'sticker'],
    ['<anexado: 00000016-GIF-2026-12-07-14-05-33.mp4>', 'gif'],
    ['Plano.pdf • 4 páginas <anexado: 00000017-Plano.pdf>', 'document'],
    ['<anexado: 00000018-Bia.vcf>', 'contact'],
    ['o arquivo (arquivo anexado)', 'text'],
  ])('%s → %s', (input, kind) => {
    expect(classifyContent(input)).toBe(kind);
  });
});

describe('kindFromFileName', () => {
  it.each([
    ['IMG-1.jpeg', 'image'],
    ['foto.PNG', 'image'],
    ['foto.heic', 'image'],
    ['VID-1.mov', 'video'],
    ['VID-1.3gp', 'video'],
    ['PTT-1.opus', 'audio'],
    ['AUD-1.mp3', 'audio'],
    ['STK-1.webp', 'sticker'],
    ['animacao.gif', 'gif'],
    ['contato.vcf', 'contact'],
    ['planilha.xlsx', 'document'],
    ['sem-extensao', 'document'],
  ])('%s → %s', (name, kind) => {
    expect(kindFromFileName(name)).toBe(kind);
  });
});

describe('stripEdited', () => {
  it('remove o marcador do Android e do iPhone', () => {
    expect(stripEdited('oi <Mensagem editada>')).toEqual({ text: 'oi', edited: true });
    expect(stripEdited('oi <Esta mensagem foi editada>')).toEqual({ text: 'oi', edited: true });
    expect(stripEdited('<Mensagem editada>')).toEqual({ text: '', edited: true });
    expect(stripEdited('oi')).toEqual({ text: 'oi', edited: false });
    expect(stripEdited('<Mensagem editada> no meio')).toEqual({
      text: '<Mensagem editada> no meio',
      edited: false,
    });
  });
});

describe('isEnglishMarker / isCallRecord', () => {
  it('reconhece marcadores em inglês', () => {
    expect(isEnglishMarker('<Media omitted>')).toBe(true);
    expect(isEnglishMarker('image omitted')).toBe(true);
    expect(isEnglishMarker('This message was deleted')).toBe(true);
    expect(isEnglishMarker("Ana joined using this group's invite link")).toBe(true);
    expect(isEnglishMarker('<Mídia oculta>')).toBe(false);
    expect(isEnglishMarker('olá')).toBe(false);
  });

  it('reconhece registros de chamada', () => {
    expect(isCallRecord('Chamada de voz perdida')).toBe(true);
    expect(isCallRecord('Chamada de vídeo')).toBe(true);
    expect(isCallRecord('Chamada de voz perdida, me liga')).toBe(false);
  });
});
