/**
 * Arquétipos e troféus de EXEMPLO, usados só pelos mocks.
 * O catálogo oficial (com regras e várias frases por troféu) é da Tarefa 5 (`src/core/trophies`).
 * Textos originais: não copiar de outros sites/apps.
 */
import type { Archetype } from '../core/types.ts';
import { formatNumber, type TrophySpec } from './build.ts';

export const ARCHETYPES = {
  tagarela: {
    id: 'tagarela',
    emoji: '🗣️',
    title: 'Motor da Resenha',
    description: 'Se o grupo está vivo, é porque essa pessoa não deixou morrer. Nem por um dia.',
  },
  locutor: {
    id: 'locutor',
    emoji: '🎙️',
    title: 'Locutor de Plantão',
    description: 'Digitar é para os fracos. Por que escrever uma linha se dá para mandar 4 minutos de áudio?',
  },
  figurinheira: {
    id: 'figurinheira',
    emoji: '🃏',
    title: 'Curadora de Figurinhas',
    description: 'Tem uma figurinha para cada situação da vida, inclusive para as que ainda não aconteceram.',
  },
  filosofo: {
    id: 'filosofo',
    emoji: '🧠',
    title: 'Filósofo do Rolê',
    description: 'Transforma "onde vai ser o churrasco?" num debate de 40 mensagens sobre a natureza do ser.',
  },
  coruja: {
    id: 'coruja',
    emoji: '🦉',
    title: 'Coruja da Madrugada',
    description:
      'O grupo dorme, mas essa pessoa vigia. As melhores (e piores) ideias saem depois da meia-noite.',
  },
  madrugador: {
    id: 'madrugador',
    emoji: '🌅',
    title: 'Despertador Humano',
    description: 'Manda bom dia antes do sol nascer e ainda cobra resposta.',
  },
  risonha: {
    id: 'risonha',
    emoji: '😂',
    title: 'Plateia Garantida',
    description: 'Ri de tudo, de todos e de si mesma. Qualquer piada ruim ganha um kkkkk de cortesia.',
  },
  comentarista: {
    id: 'comentarista',
    emoji: '📣',
    title: 'Comentarista Esportivo',
    description: 'Só aparece em dia de jogo, mas quando aparece narra lance por lance.',
  },
  fotografa: {
    id: 'fotografa',
    emoji: '📸',
    title: 'Fotógrafa Oficial',
    description: 'Se não tem foto no grupo, não aconteceu. Ela garante o registro histórico.',
  },
  sumido: {
    id: 'sumido',
    emoji: '🫥',
    title: 'Sumido de Carteirinha',
    description: 'Lê tudo, responde "kkk" uma vez por semana e confirma presença em cima da hora.',
  },
  visitante: {
    id: 'visitante',
    emoji: '🧳',
    title: 'Visita Ilustre',
    description: 'Aparece de vez em quando, deixa um "saudade de vocês" e some de novo. Faz falta.',
  },
  fantasma: {
    id: 'fantasma',
    emoji: '👻',
    title: 'Fantasma do Grupo',
    description: 'Ninguém sabe quem adicionou. Ninguém tem coragem de perguntar.',
  },
  romantica: {
    id: 'romantica',
    emoji: '💘',
    title: 'Coração Mole',
    description: 'Um "te amo" por dia é pouco. Tem estoque de declaração para o ano inteiro.',
  },
  pragmatico: {
    id: 'pragmatico',
    emoji: '🧭',
    title: 'Pé no Chão',
    description: 'Responde rápido, resolve o jantar e ainda lembra de comprar o pão.',
  },
} satisfies Record<string, Archetype>;

const plural = (n: number, singular: string, pluralForm: string) =>
  `${formatNumber(n)} ${n === 1 ? singular : pluralForm}`;

export const TROPHY_TAGARELA: TrophySpec = {
  id: 'tagarela',
  emoji: '🏆',
  title: 'Tagarela Oficial',
  phrase: 'Se cada mensagem fosse um real, já dava para bancar o churrasco do ano inteiro.',
  metric: (p) => p.messages,
  label: (v) => plural(v, 'mensagem', 'mensagens'),
};

export const TROPHY_LOCUTOR: TrophySpec = {
  id: 'locutor',
  emoji: '🎙️',
  title: 'Podcast Não Autorizado',
  phrase: 'Já dava para lançar uma temporada inteira. Ninguém ouviu em 2x? Ninguém admite.',
  metric: (p) => p.media.audio,
  label: (v) => plural(v, 'áudio', 'áudios'),
};

export const TROPHY_FIGURINHA: TrophySpec = {
  id: 'figurinha',
  emoji: '🃏',
  title: 'Álbum Completo',
  phrase: 'Responder com palavras? Jamais. A figurinha certa diz tudo.',
  metric: (p) => p.media.sticker,
  label: (v) => plural(v, 'figurinha', 'figurinhas'),
};

export const TROPHY_CORUJA: TrophySpec = {
  id: 'coruja',
  emoji: '🦉',
  title: 'Turno da Madrugada',
  phrase: 'Enquanto o Brasil dormia, alguém estava aqui digitando. Vai dormir, criatura!',
  metric: (p) => p.nightMessages,
  label: (v) => `${plural(v, 'mensagem', 'mensagens')} entre 0h e 5h`,
};

export const TROPHY_MADRUGADOR: TrophySpec = {
  id: 'madrugador',
  emoji: '🐓',
  title: 'Galo do Grupo',
  phrase: 'Acorda antes de todo mundo só para ver o grupo vazio. E manda bom dia mesmo assim.',
  metric: (p) => p.earlyMessages,
  label: (v) => `${plural(v, 'mensagem', 'mensagens')} antes das 9h`,
};

export const TROPHY_RISADA: TrophySpec = {
  id: 'risada',
  emoji: '😂',
  title: 'Risada Fácil',
  phrase: 'Teclado com a tecla K gasta de fábrica. Ri até de áudio que ainda não ouviu.',
  metric: (p) => (p.messages >= 100 ? p.laughRate : null),
  label: (v) => `${Math.round(v * 100)}% das mensagens com risada`,
};

export const TROPHY_APAGADOR: TrophySpec = {
  id: 'apagador',
  emoji: '🫣',
  title: 'Apagador Profissional',
  phrase: '"Mensagem apagada" virou assinatura. O que será que tinha ali? Nunca saberemos.',
  metric: (p) => p.deleted,
  label: (v) => plural(v, 'mensagem apagada', 'mensagens apagadas'),
};

export const TROPHY_PUXA_ASSUNTO: TrophySpec = {
  id: 'puxa-assunto',
  emoji: '🔔',
  title: 'Puxa-Assunto',
  phrase: 'O silêncio nunca dura muito. Essa pessoa chega com um "gente, vocês viram isso?" e pronto.',
  metric: (p) => p.conversationStarts,
  label: (v) => plural(v, 'conversa iniciada', 'conversas iniciadas'),
};

export const TROPHY_CURIOSO: TrophySpec = {
  id: 'curioso',
  emoji: '🤔',
  title: 'Pergunta Tudo',
  phrase: 'Que horas? Onde? Quem vai? Leva o quê? Um verdadeiro formulário em forma de gente.',
  metric: (p) => p.questions,
  label: (v) => plural(v, 'pergunta', 'perguntas'),
};

export const TROPHY_TEXTAO: TrophySpec = {
  id: 'textao',
  emoji: '📜',
  title: 'Autor de Textão',
  phrase: 'Escreveu uma mensagem tão grande que o WhatsApp pediu para dividir em capítulos.',
  metric: (p) => p.longestMessageWords,
  label: (v) => `${plural(v, 'palavra', 'palavras')} numa mensagem só`,
};

export const TROPHY_EDITOR: TrophySpec = {
  id: 'editor',
  emoji: '✏️',
  title: 'Editor-Chefe',
  phrase: 'Manda, relê, edita, relê de novo. Revisão ortográfica é um estilo de vida.',
  metric: (p) => p.edited,
  label: (v) => plural(v, 'mensagem editada', 'mensagens editadas'),
};

export const TROPHY_FANTASMA: TrophySpec = {
  id: 'fantasma',
  emoji: '👻',
  title: 'Fantasma do Grupo',
  phrase: 'Está no grupo, lê tudo, mas aparece menos que eclipse. Pisque e perdeu.',
  metric: (p) => p.messages,
  pick: 'min',
  label: (v) => `só ${plural(v, 'mensagem', 'mensagens')}`,
};

export const TROPHY_RELAMPAGO: TrophySpec = {
  id: 'relampago',
  emoji: '⚡',
  title: 'Resposta Relâmpago',
  phrase: 'Responde antes de você terminar de digitar. Celular colado na mão, sem pausa.',
  metric: (p) => p.medianReplyMinutes,
  pick: 'min',
  label: (v) => `${formatNumber(v)} min para responder (mediana)`,
};
