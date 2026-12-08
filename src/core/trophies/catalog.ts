/**
 * Catálogo oficial de troféus: regras, rótulos e frases (textos originais, escritos à mão).
 *
 * Privacidade (D1 / decisão 19): título, frase e `valueLabel` vão para o link compartilhável.
 * Por isso só podem interpolar **números, datas e expressões fixas** ("o grupo" / "a conversa").
 * Nunca use `topWords`, texto de mensagem ou `SystemEvent.raw` aqui.
 *
 * Cada troféu tem exatamente 3 frases, da mais leve (nível 0) para a mais intensa (nível 2);
 * `level` escolhe uma delas pelos números (faixas de valor ou proporção sobre o total). Nada de sorteio.
 */
import type { PersonStats } from '../types.ts';
import { pairCount, textMessages, type ChatContext, type ChatWords } from './context.ts';
import { formatDate, formatDecimal, formatInteger, formatMinutes, formatPercent, plural } from './format.ts';

/** Onde o troféu vale: só em grupo, só em conversa a dois ou nos dois. */
export type TrophyScope = 'grupo' | 'dupla' | 'ambos';

/** Dados disponíveis para montar a frase (só números e expressões fixas). */
export interface PhraseInput {
  words: ChatWords;
  value: number;
}

export type Phrase = (input: PhraseInput) => string;

export interface TrophyDef {
  id: string;
  emoji: string;
  title: string;
  scope: TrophyScope;
  /** `max` (padrão): ganha o maior valor. `min`: ganha o menor. */
  direction?: 'max' | 'min';
  /** Valor da pessoa; `null` = não concorre (ex.: poucas mensagens para a métrica fazer sentido). */
  metric: (p: PersonStats, ctx: ChatContext) => number | null;
  /** O valor vencedor é digno do troféu? (mínimo para `max`, máximo para `min`). */
  qualifies: (value: number, ctx: ChatContext) => boolean;
  /** Valor formatado em pt-BR. */
  label: (value: number) => string;
  /** Nível da frase (0, 1 ou 2) a partir dos números. */
  level: (value: number, ctx: ChatContext) => 0 | 1 | 2;
  /** Frases dos níveis 0, 1 e 2. */
  phrases: readonly [Phrase, Phrase, Phrase];
}

/** 0 abaixo de `low`, 1 entre `low` e `high`, 2 a partir de `high`. */
export const band = (x: number, low: number, high: number): 0 | 1 | 2 => (x < high ? (x < low ? 0 : 1) : 2);

/** Mínimo de mensagens para métricas de proporção (taxa de risada, média de palavras…). */
const MIN_MESSAGES_FOR_RATE = 20;
/** Mínimo de mensagens para concorrer em tempo de resposta. */
const MIN_MESSAGES_FOR_REPLY = 5;

/** Proporção do valor sobre o total, relativa à "parte justa" (1 = exatamente a média). */
const relativeShare = (value: number, total: number, n: number): number =>
  total > 0 ? (value / total) * n : 0;

/** Emojis de carinho (comparados sem o seletor de variação U+FE0F). */
const AFFECTION_EMOJIS = new Set([
  '❤',
  '🧡',
  '💛',
  '💚',
  '💙',
  '💜',
  '🤎',
  '🖤',
  '🤍',
  '🩷',
  '🩵',
  '🩶',
  '💕',
  '💞',
  '💓',
  '💗',
  '💖',
  '💘',
  '💝',
  '❣',
  '😍',
  '🥰',
  '😘',
  '😻',
  '💋',
  '🫶',
]);

/** Emojis de carinho entre os favoritos da pessoa (`topEmojis` traz só o top 5, então é um piso). */
export function affectionEmojis(p: PersonStats): number {
  return p.topEmojis
    .filter((c) => AFFECTION_EMOJIS.has(c.key.replaceAll('️', '')))
    .reduce((acc, c) => acc + c.count, 0);
}

const weekendShare = (p: PersonStats): number =>
  p.messages > 0 ? ((p.byWeekday[0] ?? 0) + (p.byWeekday[6] ?? 0)) / p.messages : 0;

export const TROPHIES: readonly TrophyDef[] = [
  {
    id: 'tagarela',
    emoji: '🏆',
    title: 'Tagarela Oficial',
    scope: 'ambos',
    metric: (p) => p.messages,
    qualifies: (v) => v >= 1,
    label: (v) => plural(v, 'mensagem', 'mensagens'),
    level: (v, ctx) => band(relativeShare(v, ctx.sums.messages, ctx.n), 1.25, 2),
    phrases: [
      () => 'Liderou por pouco, mas liderou. Cada mensagem contou nessa disputa apertada.',
      () => 'Se cada mensagem valesse um real, já dava para bancar o churrasco do ano inteiro.',
      ({ words }) => `Praticamente uma rádio 24 horas. Sem essa pessoa, ${words.o} virava um eco.`,
    ],
  },
  {
    id: 'fantasma',
    emoji: '👻',
    title: 'Fantasma do Grupo',
    scope: 'grupo',
    direction: 'min',
    metric: (p) => p.messages,
    // Só vale com 3+ pessoas e se a pessoa manda bem menos que a média (até 1/3 dela).
    qualifies: (v, ctx) => ctx.n >= 3 && v * 3 <= ctx.sums.messages / ctx.n,
    label: (v) => `só ${plural(v, 'mensagem', 'mensagens')}`,
    level: (v) => (v <= 2 ? 2 : v <= 10 ? 1 : 0),
    phrases: [
      () => 'Aparece pouco, mas aparece. Cada mensagem é quase um evento oficial.',
      () => 'Lê tudo, responde de vez em quando e some de novo. Discrição nível profissional.',
      () => 'Dizem que mandou mensagem uma vez. Tem gente que jura que foi lenda.',
    ],
  },
  {
    id: 'locutor',
    emoji: '🎙️',
    title: 'Podcast Não Autorizado',
    scope: 'ambos',
    metric: (p) => p.media.audio,
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'áudio', 'áudios'),
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'Trocou a digitação pela voz algumas vezes. O microfone agradece a preferência.',
      () => 'Já dava para lançar uma temporada inteira. Ninguém ouviu em 2x? Ninguém admite.',
      ({ value }) =>
        `Com ${formatInteger(value)} áudios, isso deixou de ser conversa e virou rádio com grade fixa.`,
    ],
  },
  {
    id: 'figurinha',
    emoji: '🃏',
    title: 'Álbum Completo',
    scope: 'ambos',
    metric: (p) => p.media.sticker,
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'figurinha', 'figurinhas'),
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'Começou a coleção: poucas figurinhas, mas sempre na hora certa.',
      () => 'Responder com palavras? Jamais. A figurinha certa diz tudo.',
      () => 'Tem figurinha para cada situação da vida, inclusive para as que ainda nem aconteceram.',
    ],
  },
  {
    id: 'paparazzi',
    emoji: '📸',
    title: 'Paparazzi Oficial',
    scope: 'ambos',
    metric: (p) => p.media.image + p.media.video,
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'foto ou vídeo', 'fotos e vídeos'),
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'Registrou alguns momentos. Pouca foto, mas com curadoria.',
      () => 'Se não tem foto, não aconteceu. Essa pessoa garante o registro histórico.',
      ({ words }) => `A galeria ${words.do} é praticamente um acervo pessoal. O museu já pediu empréstimo.`,
    ],
  },
  {
    id: 'gif',
    emoji: '🎞️',
    title: 'Central do GIF',
    scope: 'ambos',
    metric: (p) => p.media.gif,
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'GIF', 'GIFs'),
    level: (v) => band(v, 10, 50),
    phrases: [
      () => 'Usa GIF com moderação, mas sempre no momento exato.',
      () => 'Por que descrever uma reação se dá para mandar ela em movimento?',
      () => 'Tem uma biblioteca de GIFs mais completa que muita plataforma por aí.',
    ],
  },
  {
    id: 'risada',
    emoji: '😂',
    title: 'Risada Fácil',
    scope: 'ambos',
    metric: (p) => (p.messages >= MIN_MESSAGES_FOR_RATE && p.laughs >= 5 ? p.laughRate : null),
    qualifies: (v) => v >= 0.05,
    label: (v) => `${formatPercent(v)} das mensagens com risada`,
    level: (v) => band(v, 0.15, 0.35),
    phrases: [
      () => 'Não ri de qualquer coisa. Quando ri, todo mundo sabe que a piada foi boa.',
      () => 'Teclado com a tecla K gasta de fábrica. Ri até de áudio que ainda não ouviu.',
      ({ value }) => `${formatPercent(value)} das mensagens têm risada. Plateia mais garantida não existe.`,
    ],
  },
  {
    id: 'coruja',
    emoji: '🦉',
    title: 'Turno da Madrugada',
    scope: 'ambos',
    metric: (p) => p.nightMessages,
    qualifies: (v) => v >= 3,
    label: (v) => `${plural(v, 'mensagem', 'mensagens')} entre 0h e 5h`,
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'De vez em quando aparece depois da meia-noite. Insônia ou fofoca urgente?',
      () => 'Enquanto todo mundo dormia, alguém estava aqui digitando. Vai dormir, criatura!',
      () => 'A madrugada tem dono. Já pensou em cobrar adicional noturno?',
    ],
  },
  {
    id: 'galo',
    emoji: '🐓',
    title: 'Galo de Plantão',
    scope: 'ambos',
    metric: (p) => p.earlyMessages,
    qualifies: (v) => v >= 3,
    label: (v) => `${plural(v, 'mensagem', 'mensagens')} entre 5h e 9h`,
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'Às vezes acorda cedo e já sai mandando mensagem. Café primeiro, quem sabe?',
      ({ words }) => `Acorda antes de todo mundo só para ver ${words.o} parado. E puxa papo mesmo assim.`,
      () => 'Despertador nenhum compete: antes das 9h essa pessoa já resolveu metade do dia.',
    ],
  },
  {
    id: 'puxa-assunto',
    emoji: '🔔',
    title: 'Puxa-Assunto',
    scope: 'ambos',
    metric: (p) => p.conversationStarts,
    qualifies: (v) => v >= 2,
    label: (v) => plural(v, 'conversa iniciada', 'conversas iniciadas'),
    level: (v, ctx) => band(relativeShare(v, ctx.sums.starts, ctx.n), 1.3, 2),
    phrases: [
      () => 'Volta e meia é quem quebra o silêncio. Sem pressão, só um "e aí?" estratégico.',
      () => 'O silêncio nunca dura muito: chega com um "viu isso?" e pronto, assunto para a tarde toda.',
      ({ words }) =>
        `Quase todo recomeço ${words.do} passa por essa pessoa. Sem ela, o papo morria na praia.`,
    ],
  },
  {
    id: 'relampago',
    emoji: '⚡',
    title: 'Resposta Relâmpago',
    scope: 'ambos',
    direction: 'min',
    metric: (p) => (p.messages >= MIN_MESSAGES_FOR_REPLY ? p.medianReplyMinutes : null),
    qualifies: (v) => v <= 30,
    label: (v) => `${formatMinutes(v)} para responder (mediana)`,
    level: (v) => (v <= 1 ? 2 : v <= 5 ? 1 : 0),
    phrases: [
      () => 'Não é instantâneo, mas é confiável: a resposta chega antes de o assunto esfriar.',
      () => 'Responde antes de você terminar de digitar. Celular colado na mão.',
      () => 'Responde em menos tempo do que leva para ler a mensagem. Tem certeza que leu?',
    ],
  },
  {
    id: 'sem-pressa',
    emoji: '🐢',
    title: 'Sem Pressa Nenhuma',
    scope: 'ambos',
    metric: (p) => (p.messages >= MIN_MESSAGES_FOR_REPLY ? p.medianReplyMinutes : null),
    qualifies: (v) => v >= 15,
    label: (v) => `${formatMinutes(v)} para responder (mediana)`,
    level: (v) => band(v, 60, 180),
    phrases: [
      () => 'Responde no próprio ritmo. Pensa bem antes, e isso também é uma virtude.',
      () => 'A resposta chega, isso é certo. Quando? Aí já é outra história.',
      () => 'Responde com tanta calma que a mensagem chega com cara de carta registrada.',
    ],
  },
  {
    id: 'apagador',
    emoji: '🫣',
    title: 'Apagador Profissional',
    scope: 'ambos',
    metric: (p) => p.deleted,
    qualifies: (v) => v >= 2,
    label: (v) => plural(v, 'mensagem apagada', 'mensagens apagadas'),
    level: (v) => band(v, 10, 50),
    phrases: [
      () => 'Apagou umas mensagens por aí. Arrependimento ou erro de digitação? Fica o mistério.',
      () => '"Mensagem apagada" virou assinatura. O que tinha ali? Nunca saberemos.',
      ({ words }) => `Apaga tanto que ${words.o} já devia ter um arquivo morto só para essa pessoa.`,
    ],
  },
  {
    id: 'editor',
    emoji: '✏️',
    title: 'Editor-Chefe',
    scope: 'ambos',
    metric: (p) => p.edited,
    qualifies: (v) => v >= 2,
    label: (v) => plural(v, 'mensagem editada', 'mensagens editadas'),
    level: (v) => band(v, 10, 50),
    phrases: [
      () => 'Corrige uma coisinha aqui, outra ali. Detalhista na medida certa.',
      () => 'Manda, relê, edita, relê de novo. Revisão é um estilo de vida.',
      () => 'Cada mensagem passa por mais revisões que contrato de aluguel.',
    ],
  },
  {
    id: 'curioso',
    emoji: '🤔',
    title: 'Pergunta Tudo',
    scope: 'ambos',
    metric: (p) => p.questions,
    qualifies: (v) => v >= 5,
    label: (v) => plural(v, 'pergunta', 'perguntas'),
    level: (v) => band(v, 30, 200),
    phrases: [
      () => 'Faz as perguntas certas na hora certa. Alguém precisava organizar as coisas.',
      () => 'Que horas? Onde? Quem vai? Leva o quê? Um formulário em forma de gente.',
      ({ value }) =>
        `Com ${formatInteger(value)} perguntas, já dava para apresentar um programa de entrevistas.`,
    ],
  },
  {
    id: 'textao',
    emoji: '📜',
    title: 'Autor de Textão',
    scope: 'ambos',
    metric: (p) => p.longestMessageWords,
    qualifies: (v) => v >= 50,
    label: (v) => `${plural(v, 'palavra', 'palavras')} numa mensagem só`,
    level: (v) => band(v, 100, 300),
    phrases: [
      () => 'Mandou um parágrafo caprichado. Quem leu até o fim merece um biscoito.',
      () => 'Escreveu uma mensagem tão longa que faltou só o índice e o sumário.',
      ({ value }) =>
        `${formatInteger(value)} palavras numa mensagem só. A editora já ligou pedindo os direitos do livro.`,
    ],
  },
  {
    id: 'monologo',
    emoji: '🎤',
    title: 'Monólogo Sem Intervalo',
    scope: 'ambos',
    metric: (p) => p.longestMonologue,
    qualifies: (v) => v >= 8,
    label: (v) => plural(v, 'mensagem seguida', 'mensagens seguidas'),
    level: (v) => band(v, 15, 40),
    phrases: [
      () => 'Mandou várias seguidas sem respirar. Ninguém conseguiu interromper.',
      () => 'Quando engata, ninguém segura: é mensagem atrás de mensagem, sem dar a vez.',
      ({ value }) =>
        `${formatInteger(value)} mensagens seguidas sem ninguém no meio. Isso não é conversa, é palestra.`,
    ],
  },
  {
    id: 'maratona',
    emoji: '📅',
    title: 'Presença Garantida',
    scope: 'ambos',
    metric: (p) => p.longestStreakDays,
    qualifies: (v) => v >= 5,
    label: (v) => plural(v, 'dia seguido', 'dias seguidos'),
    level: (v) => band(v, 15, 60),
    phrases: [
      () => 'Apareceu vários dias seguidos sem falhar. Constância é tudo.',
      () => 'Bate o ponto todo dia, faça chuva ou faça sol.',
      ({ value }) =>
        `${formatInteger(value)} dias seguidos sem faltar. Nem a academia recebe tanta dedicação.`,
    ],
  },
  {
    id: 'emoji',
    emoji: '🤩',
    title: 'Chuva de Emojis',
    scope: 'ambos',
    metric: (p) => p.emojis,
    qualifies: (v) => v >= 10,
    label: (v) => plural(v, 'emoji', 'emojis'),
    level: (v) => band(v, 100, 1000),
    phrases: [
      () => 'Usa emoji para dar aquele tempero nas mensagens. Na medida certa.',
      () => 'Por que usar palavras se dá para dizer tudo com carinhas?',
      ({ value }) =>
        `Com ${formatInteger(value)} emojis, o teclado já abre na aba de carinhas quando essa pessoa pega o celular.`,
    ],
  },
  {
    id: 'prosa',
    emoji: '🖋️',
    title: 'Prosa Longa',
    scope: 'ambos',
    metric: (p) =>
      p.messages >= MIN_MESSAGES_FOR_RATE && textMessages(p) > 0 && p.words > 0 ? p.avgWordsPerMessage : null,
    qualifies: (v) => v >= 8,
    label: (v) => `${formatDecimal(v)} palavras por mensagem (média)`,
    level: (v) => band(v, 12, 20),
    phrases: [
      () => 'Nada de "ok" seco: cada mensagem vem com contexto, explicação e conclusão.',
      () => 'Escreve como quem manda carta: começo, meio e fim em toda mensagem.',
      ({ value }) =>
        `Média de ${formatDecimal(value)} palavras por mensagem. Isso não é chat, é redação de vestibular.`,
    ],
  },
  {
    id: 'direto-ao-ponto',
    emoji: '🤏',
    title: 'Direto ao Ponto',
    scope: 'grupo',
    direction: 'min',
    metric: (p) =>
      p.messages >= MIN_MESSAGES_FOR_RATE && textMessages(p) > 0 && p.words > 0 ? p.avgWordsPerMessage : null,
    qualifies: (v) => v <= 4,
    label: (v) => `${formatDecimal(v)} palavras por mensagem (média)`,
    level: (v) => (v <= 2 ? 2 : v <= 3 ? 1 : 0),
    phrases: [
      () => 'Fala pouco e diz muito. Por que usar dez palavras se três resolvem?',
      () => '"Ok." "Bora." "Fechou." Economia de palavras em nível profissional.',
      ({ value }) =>
        `Média de ${formatDecimal(value)} palavras por mensagem. Perto disso, telegrama é romance.`,
    ],
  },
  {
    id: 'abre-alas',
    emoji: '🚩',
    title: 'Abre-Alas',
    scope: 'grupo',
    direction: 'min',
    metric: (p) => p.firstMessageAt,
    qualifies: () => true,
    label: (v) => `desde ${formatDate(v)}`,
    level: (_v, ctx) => band(ctx.stats.range.days, 90, 365),
    phrases: [
      () => 'Estava lá desde a primeira mensagem. Quem chegou depois pegou a festa já começada.',
      ({ words }) => `Viu ${words.o} nascer e crescer. Merece uma placa de fundação.`,
      ({ words }) => `Testemunha de mais de um ano de história ${words.do}. Patrimônio histórico tombado.`,
    ],
  },
  {
    id: 'ima',
    emoji: '🧲',
    title: 'Ímã de Respostas',
    scope: 'grupo',
    metric: (p, ctx) => ctx.repliesReceived.get(p.name) ?? 0,
    qualifies: (v) => v >= 5,
    label: (v) => plural(v, 'resposta recebida', 'respostas recebidas'),
    level: (v, ctx) => band(relativeShare(v, ctx.repliesListed, ctx.n), 1.3, 2),
    phrases: [
      () => 'Quando fala, alguém responde. Sempre. Isso é ter moral.',
      ({ words }) => `Basta mandar uma mensagem que ${words.o} inteiro corre para responder.`,
      ({ words }) => `Fala e ${words.o} para tudo. Ninguém gera tanta resposta quanto essa pessoa.`,
    ],
  },
  {
    id: 'fim-de-semana',
    emoji: '🎉',
    title: 'Alma do Fim de Semana',
    scope: 'ambos',
    metric: (p) => (p.messages >= MIN_MESSAGES_FOR_RATE ? weekendShare(p) : null),
    qualifies: (v) => v >= 0.4,
    label: (v) => `${formatPercent(v)} das mensagens no fim de semana`,
    level: (v) => band(v, 0.5, 0.65),
    phrases: [
      () => 'Durante a semana dá uma sumida; no sábado e no domingo, ninguém segura.',
      () => 'De segunda a sexta é modo avião. Chegou o fim de semana, chegou o assunto.',
      () => 'Se dependesse dessa pessoa, a semana teria cinco sábados.',
    ],
  },
  // --- Só conversa a dois ---------------------------------------------------
  {
    id: 'carinho',
    emoji: '💘',
    title: 'Coração Mole',
    scope: 'dupla',
    metric: (p, ctx) => pairCount(ctx.stats, 'loveWords', p.name),
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'mensagem carinhosa', 'mensagens carinhosas'),
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'Solta um carinho aqui e ali. Pouco, mas sincero.',
      () => 'Um "te amo" por dia é pouco: tem estoque de declaração para o ano inteiro.',
      ({ value }) =>
        `${formatInteger(value)} mensagens carinhosas. Isso já é praticamente um livro de poesia.`,
    ],
  },
  {
    id: 'bom-dia',
    emoji: '☀️',
    title: 'Bom Dia de Plantão',
    scope: 'dupla',
    metric: (p, ctx) => pairCount(ctx.stats, 'goodMorning', p.name),
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'bom-dia', 'bons-dias'),
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'De vez em quando abre o dia com um bom-dia. Começo de dia com mais charme.',
      () => 'O dia só começa oficialmente depois do bom-dia dessa pessoa.',
      ({ value }) => `${formatInteger(value)} bons-dias. Nem o despertador é tão pontual.`,
    ],
  },
  {
    id: 'boa-noite',
    emoji: '🌙',
    title: 'Encerra o Expediente',
    scope: 'dupla',
    metric: (p, ctx) => pairCount(ctx.stats, 'goodNight', p.name),
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'boa-noite', 'boas-noites'),
    level: (v) => band(v, 20, 100),
    phrases: [
      () => 'Às vezes fecha o dia com um boa-noite caprichado.',
      () => 'Ninguém vai dormir sem antes receber o boa-noite oficial.',
      ({ value }) => `${formatInteger(value)} boas-noites. Funciona melhor que chá de camomila.`,
    ],
  },
  {
    id: 'emoji-carinho',
    emoji: '🥰',
    title: 'Carinho em Emoji',
    scope: 'dupla',
    metric: (p) => affectionEmojis(p),
    qualifies: (v) => v >= 3,
    label: (v) => plural(v, 'emoji de carinho', 'emojis de carinho'),
    level: (v) => band(v, 30, 200),
    phrases: [
      () => 'Um coraçãozinho aqui, outro ali. Carinho discreto, mas presente.',
      () => 'Quase toda mensagem vem com um coração junto. É o tempero da conversa.',
      ({ value }) =>
        `${formatInteger(value)} emojis de carinho. O estoque de corações do teclado está em risco.`,
    ],
  },
];
