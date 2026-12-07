import { describe, expect, it } from 'vitest';
import {
  classifyContent,
  isCallRecord,
  isEnglishMessageMarker,
  isEnglishSystemLine,
  kindFromFileName,
  stripEdited,
} from './content.ts';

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
    // Ciclo 2, item 5: marcador só vale como frase inteira; texto parecido continua texto.
    ['Mensagem apagada sem querer, pode reenviar?', 'text'],
    ['Esta mensagem foi apagada por engano kkk', 'text'],
    ['Enquete: pizza ou sushi?', 'text'],
    ['ENQUETE: pizza ou sushi?', 'text'],
    ['Cadê o documento omitido', 'text'],
    ['Contas.xlsx documento omitido', 'document'],
    ['meu-sticker.jpg (arquivo anexado)', 'image'],
    ['Arquivo.torrent (arquivo anexado)', 'document'],
    ['LEIAME (arquivo anexado)', 'document'],
    ['Projeto final.sketchbook (arquivo anexado)', 'document'],
    ['<mídia oculta>', 'text'],
    ['<Mídia omitida>', 'media_other'],
    ['Localização: perto da padaria', 'text'],
    ['Localização: https://maps.google.com/?q=1,2', 'location'],
    ['Localização em tempo real encerrada', 'location'],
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
    ['00000015-STICKER-2026-01-01-10-00-00.webp', 'sticker'],
    ['meu-sticker.jpg', 'image'],
    ['VID-20260101-WA0001-GIF-.mp4', 'gif'],
    ['gif-engracado.mp4', 'video'],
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

describe('marcadores em inglês / chamadas', () => {
  it('corpo inteiro em inglês conta; citação no meio da frase não', () => {
    for (const m of [
      '<Media omitted>',
      'image omitted',
      'This message was deleted',
      'IMG-20260101-WA0001.jpg (file attached)',
      '<attached: 00000012-PHOTO-2026-01-01-10-00-00.jpg>',
      'oi <This message was edited>',
    ]) {
      expect(isEnglishMessageMarker(m)).toBe(true);
    }
    expect(isEnglishMessageMarker('Exemplo do aviso <Media omitted> no meio')).toBe(false);
    expect(isEnglishMessageMarker('<Mídia oculta>')).toBe(false);
    expect(isEnglishMessageMarker('olá')).toBe(false);
  });

  it('linhas de sistema em inglês', () => {
    expect(isEnglishSystemLine('Messages and calls are end-to-end encrypted. Tap to learn more.')).toBe(true);
    expect(isEnglishSystemLine("Sam joined using this group's invite link")).toBe(true);
    expect(isEnglishSystemLine('Alice added Bob')).toBe(true);
    expect(isEnglishSystemLine('Bob left')).toBe(true);
    expect(isEnglishSystemLine('Ana saiu')).toBe(false);
  });

  it('reconhece registros de chamada', () => {
    expect(isCallRecord('Chamada de voz perdida')).toBe(true);
    expect(isCallRecord('Chamada de vídeo')).toBe(true);
    expect(isCallRecord('Chamada de voz perdida, me liga')).toBe(false);
  });
});
