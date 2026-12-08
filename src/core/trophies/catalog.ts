/**
 * Catálogo oficial de troféus: regras, rótulos e frases (textos originais, escritos à mão).
 *
 * Privacidade (D1 / decisão 19): título, frase e `valueLabel` vão para o link compartilhável.
 * Por isso só podem interpolar **números, datas e expressões fixas** ("o grupo" / "a conversa").
 * Nunca use `topWords`, texto de mensagem ou `SystemEvent.raw` aqui.
 *
 * Textos (decisão T5): servem para qualquer pessoa (sem gênero marcado) e para grupo e dupla; singular e
 * plural seguem o número **exibido**. Originalidade (decisão T6): nenhum título igual ou parecido com os de
 * outros sites/apps de retrospectiva.
 *
 * Dados completos (decisão T1): um troféu só usa dado completo. Por isso não há troféu sobre `topEmojis`
 * (só o top 5 por pessoa) e o "Ímã de Respostas" só sai quando `replyPairs` não foi cortada no top 20.
 *
 * Entrada fora do contrato (decisão T2): toda métrica passa os campos por `valid` (finito e ≥ 0, senão
 * `NaN`), e `computeTrophies` tira da disputa quem fica com valor não finito.
 *
 * Cada troféu tem exatamente 3 frases, da mais leve (nível 0) para a mais intensa (nível 2);
 * `level` escolhe uma delas pelos números (faixas de valor ou proporção sobre o total). Nada de sorteio.
 */
import type { PersonStats } from '../types.ts';
import {
  pairCount,
  perMessage,
  textMessages,
  validReplyMedian,
  validWords,
  type ChatContext,
  type ChatWords,
} from './context.ts';
import {
  formatDate,
  formatMinutes,
  formatPercent,
  isValidDate,
  plural,
  pluralDecimal,
  valid,
} from './format.ts';

/** Onde o troféu vale: só em grupo, só em conversa a dois ou nos dois. */
export type TrophyScope = 'grupo' | 'dupla' | 'ambos';

/** Dados disponíveis para montar a frase (só números e expressões fixas). */
export interface PhraseInput {
  words: ChatWords;
  value: number;
}

export type Phrase = (input: PhraseInput) => string;

/** Concorrentes válidos de uma disputa: soma dos valores e quantidade de pessoas. */
export interface ContenderPool {
  total: number;
  count: number;
}

export interface TrophyDef {
  id: string;
  emoji: string;
  title: string;
  scope: TrophyScope;
  /** `max` (padrão): ganha o maior valor. `min`: ganha o menor. */
  direction?: 'max' | 'min';
  /** `true` se o valor pode ser negativo (timestamps antes de 1970). Padrão: só valores ≥ 0 concorrem. */
  signed?: boolean;
  /** Valor da pessoa; `null` (ou não finito) = não concorre. */
  metric: (p: PersonStats, ctx: ChatContext) => number | null;
  /** O valor vencedor é digno do troféu? (mínimo para `max`, máximo para `min`). */
  qualifies: (value: number, ctx: ChatContext) => boolean;
  /** Valor formatado em pt-BR. */
  label: (value: number) => string;
  /**
   * Nível da frase (0, 1 ou 2) a partir dos números. `pool` traz só os **concorrentes válidos** desta
   * disputa (soma dos valores e quantidade): proporções nunca usam quem ficou de fora.
   */
  level: (value: number, ctx: ChatContext, pool: ContenderPool) => 0 | 1 | 2;
  /** Frases dos níveis 0, 1 e 2. */
  phrases: readonly [Phrase, Phrase, Phrase];
}

/** 0 abaixo de `low` (ou valor não finito), 1 entre `low` e `high`, 2 a partir de `high`. */
export const band = (x: number, low: number, high: number): 0 | 1 | 2 =>
  !Number.isFinite(x) || x < low ? 0 : x < high ? 1 : 2;

/** Mínimo de mensagens para a taxa de risada e o fim de semana. */
const MIN_MESSAGES_FOR_RATE = 20;
/** Mínimo de mensagens **de texto** para as médias de palavras (mídia não conta, item 3 do ciclo 1). */
const MIN_TEXTS_FOR_AVERAGE = 20;
/** Mínimo de mensagens para concorrer em tempo de resposta. */
const MIN_MESSAGES_FOR_REPLY = 5;

/** Proporção do valor sobre o total, relativa à "parte justa" (1 = exatamente a média). */
const relativeShare = (value: number, total: number, n: number): number =>
  // Multiplica antes de dividir: 13 × 9 / 90 dá 1,3 exato (13 / 90 × 9 dá 1,2999…).
  total > 0 && n > 0 ? (value * n) / total : 0;

/** Proporção do valor sobre os concorrentes válidos da disputa (1 = exatamente a média deles). */
const poolShare = (value: number, pool: ContenderPool): number =>
  relativeShare(value, pool.total, pool.count);

/** Contagem válida de uma pessoa (atalho para `valid`). */
const v = valid;

/** Média de palavras por mensagem de texto, só com amostra suficiente de textos. */
function averageWords(p: PersonStats): number | null {
  const texts = textMessages(p);
  if (!(texts >= MIN_TEXTS_FOR_AVERAGE)) return null;
  return validWords(p) / texts;
}

/**
 * Proporção de mensagens no sábado + domingo. Exige `byWeekday` completo (7 dias válidos) e proporção
 * entre 0 e 1: um array truncado não vira 0 em silêncio.
 */
function weekendShare(p: PersonStats): number | null {
  const messages = v(p.messages);
  if (!(messages >= MIN_MESSAGES_FOR_RATE)) return null;
  if (p.byWeekday.length !== 7 || !p.byWeekday.every((d) => Number.isFinite(v(d)))) return Number.NaN;
  const share = (v(p.byWeekday[0]!) + v(p.byWeekday[6]!)) / messages;
  return share <= 1 ? share : Number.NaN;
}

/** Mediana de resposta válida (≥ 0, finita) de quem tem mensagens suficientes. */
const replyMedian = (p: PersonStats): number | null =>
  v(p.messages) >= MIN_MESSAGES_FOR_REPLY ? validReplyMedian(p) : null;

const wordsPerText = (n: number) => `${pluralDecimal(n, 'palavra', 'palavras')} por mensagem`;

export const TROPHIES: readonly TrophyDef[] = [
  {
    id: 'tagarela',
    emoji: '🏆',
    title: 'Tagarela Oficial',
    scope: 'ambos',
    metric: (p) => v(p.messages),
    qualifies: (value) => value >= 1,
    label: (value) => plural(value, 'mensagem', 'mensagens'),
    level: (value, _ctx, pool) => band(poolShare(value, pool), 1.25, 2),
    phrases: [
      () => 'Liderou por pouco, mas liderou. Cada mensagem contou nessa disputa apertada.',
      () => 'Se cada mensagem valesse um real, já dava para bancar o churrasco do ano inteiro.',
      ({ words }) => `Praticamente uma rádio 24 horas. Sem essa pessoa, ${words.o} virava um eco.`,
    ],
  },
  {
    id: 'fantasma',
    emoji: '👻',
    title: 'Aparição Rara',
    scope: 'grupo',
    direction: 'min',
    metric: (p) => v(p.messages),
    // Só vale com 3+ pessoas e se a pessoa manda até 1/3 da média (conta em inteiros: sem arredondamento).
    qualifies: (value, ctx) =>
      ctx.sums.messagesPeople >= 3 && value * 3 * ctx.sums.messagesPeople <= ctx.sums.messages,
    label: (value) => `só ${plural(value, 'mensagem', 'mensagens')}`,
    level: (value) => (value <= 2 ? 2 : value <= 10 ? 1 : 0),
    phrases: [
      () => 'Aparece pouco, mas aparece. Cada mensagem é quase um evento oficial.',
      () => 'Lê tudo, responde de vez em quando e some de novo. Discrição em nível profissional.',
      () => 'Dizem que mandou mensagem uma vez. Tem gente que jura que é lenda.',
    ],
  },
  {
    id: 'locutor',
    emoji: '🎙️',
    title: 'Podcast Não Autorizado',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.media.audio),
    qualifies: (value) => value >= 3,
    label: (value) => plural(value, 'áudio', 'áudios'),
    level: (value) => band(value, 20, 100),
    phrases: [
      () => 'Trocou a digitação pela voz algumas vezes. O microfone agradece a preferência.',
      () => 'Já dava para lançar uma temporada inteira. Ninguém ouviu em 2x? Ninguém admite.',
      ({ value }) =>
        `Com ${plural(value, 'áudio', 'áudios')}, isso deixou de ser conversa e virou rádio com grade fixa.`,
    ],
  },
  {
    id: 'figurinha',
    emoji: '🃏',
    title: 'Álbum Completo',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.media.sticker),
    qualifies: (value) => value >= 3,
    label: (value) => plural(value, 'figurinha', 'figurinhas'),
    level: (value) => band(value, 20, 100),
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
    metric: (p) => perMessage(p, v(p.media.image) + v(p.media.video)),
    qualifies: (value) => value >= 3,
    label: (value) => plural(value, 'foto ou vídeo', 'fotos e vídeos'),
    level: (value) => band(value, 20, 100),
    phrases: [
      () => 'Registrou alguns momentos. Pouca foto, mas com curadoria.',
      () => 'Se não tem foto, não aconteceu. Essa pessoa garante o registro histórico.',
      ({ words }) => `A galeria ${words.do} é praticamente um acervo pessoal. O museu já pediu empréstimo.`,
    ],
  },
  {
    id: 'gif',
    emoji: '🎞️',
    title: 'Acervo de GIFs',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.media.gif),
    qualifies: (value) => value >= 3,
    label: (value) => plural(value, 'GIF', 'GIFs'),
    level: (value) => band(value, 10, 50),
    phrases: [
      () => 'Usa GIF com moderação, mas sempre no momento exato.',
      () => 'Por que descrever uma reação se dá para mandar a reação em movimento?',
      () => 'Tem uma biblioteca de GIFs mais completa que muita plataforma por aí.',
    ],
  },
  {
    id: 'risada',
    emoji: '😂',
    title: 'Risada Fácil',
    scope: 'ambos',
    metric: (p) => {
      const messages = v(p.messages);
      const laughs = perMessage(p, p.laughs);
      const rate = v(p.laughRate);
      return messages >= MIN_MESSAGES_FOR_RATE && laughs >= 5 && rate <= 1 ? rate : null;
    },
    qualifies: (value) => value >= 0.05,
    label: (value) => `${formatPercent(value)} das mensagens com risada`,
    level: (value) => band(value, 0.15, 0.35),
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
    metric: (p) => perMessage(p, p.nightMessages),
    qualifies: (value) => value >= 3,
    label: (value) => `${plural(value, 'mensagem', 'mensagens')} entre 0h e 5h`,
    level: (value) => band(value, 20, 100),
    phrases: [
      () => 'De vez em quando aparece depois da meia-noite. Insônia ou fofoca urgente?',
      () => 'Enquanto todo mundo dormia, alguém estava aqui digitando. Hora de dormir, viu?',
      () => 'A madrugada tem companhia fixa. Já pensou em cobrar adicional noturno?',
    ],
  },
  {
    id: 'galo',
    emoji: '🌄',
    title: 'Turno da Manhã',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.earlyMessages),
    qualifies: (value) => value >= 3,
    label: (value) => `${plural(value, 'mensagem', 'mensagens')} entre 5h e 9h`,
    level: (value) => band(value, 20, 100),
    phrases: [
      () => 'Às vezes acorda cedo e já sai mandando mensagem. Café primeiro, quem sabe?',
      () => 'Chega antes de todo mundo, quando ninguém falou nada ainda. E puxa papo mesmo assim.',
      () => 'Despertador nenhum compete: antes das 9h essa pessoa já resolveu metade do dia.',
    ],
  },
  {
    id: 'puxa-assunto',
    emoji: '🔔',
    title: 'Fim do Silêncio',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.conversationStarts),
    qualifies: (value) => value >= 2,
    label: (value) => plural(value, 'conversa iniciada', 'conversas iniciadas'),
    level: (value, _ctx, pool) => band(poolShare(value, pool), 1.3, 2),
    phrases: [
      () => 'Volta e meia é quem quebra o silêncio. Sem pressão, só um "e aí?" estratégico.',
      () => 'O silêncio nunca dura muito: chega com um "viu isso?" e pronto, assunto para a tarde toda.',
      ({ words }) =>
        `Quase todo recomeço ${words.do} passa por essa pessoa. Sem esse empurrão, o papo morria na praia.`,
    ],
  },
  {
    id: 'relampago',
    emoji: '⚡',
    title: 'Resposta Relâmpago',
    scope: 'ambos',
    direction: 'min',
    metric: replyMedian,
    qualifies: (value) => value <= 30,
    label: (value) => `${formatMinutes(value)} para responder (mediana)`,
    level: (value) => (value <= 1 ? 2 : value <= 5 ? 1 : 0),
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
    metric: replyMedian,
    qualifies: (value) => value >= 15,
    label: (value) => `${formatMinutes(value)} para responder (mediana)`,
    level: (value) => band(value, 60, 180),
    phrases: [
      () => 'Responde no próprio ritmo. Pensar bem antes também é uma virtude.',
      () => 'A resposta chega, isso é certo. Quando? Aí já é outra história.',
      () => 'Responde com tanta calma que a mensagem chega com cara de carta registrada.',
    ],
  },
  {
    id: 'apagador',
    emoji: '🫣',
    title: 'Arquivo Secreto',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.deleted),
    qualifies: (value) => value >= 2,
    label: (value) => plural(value, 'mensagem apagada', 'mensagens apagadas'),
    level: (value) => band(value, 10, 50),
    phrases: [
      () => 'Sumiu com umas mensagens por aí. Arrependimento ou erro de digitação? Fica o mistério.',
      () => '"Mensagem apagada" virou assinatura. O que tinha ali? Nunca saberemos.',
      ({ words }) => `Apaga tanto que ${words.o} já merecia um arquivo morto só para essa pessoa.`,
    ],
  },
  {
    id: 'editor',
    emoji: '✏️',
    title: 'Revisão Final',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.edited),
    qualifies: (value) => value >= 2,
    label: (value) => plural(value, 'mensagem editada', 'mensagens editadas'),
    level: (value) => band(value, 10, 50),
    phrases: [
      () => 'Corrige uma coisinha aqui, outra ali. Detalhista na medida certa.',
      () => 'Manda, relê, edita, relê de novo. Revisão é um estilo de vida.',
      () => 'Cada mensagem passa por mais revisões que contrato de aluguel.',
    ],
  },
  {
    id: 'curioso',
    emoji: '🤔',
    title: 'Interrogatório Aberto',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.questions),
    qualifies: (value) => value >= 5,
    label: (value) => plural(value, 'pergunta', 'perguntas'),
    level: (value) => band(value, 30, 200),
    phrases: [
      () => 'Faz as perguntas certas na hora certa. Alguém precisava organizar as coisas.',
      () => 'Que horas? Onde? Quem vai? Leva o quê? Um formulário em forma de gente.',
      ({ value }) =>
        `Com ${plural(value, 'pergunta', 'perguntas')}, já dava para apresentar um programa de entrevistas.`,
    ],
  },
  {
    id: 'textao',
    emoji: '📜',
    title: 'Mensagem com Capítulos',
    scope: 'ambos',
    metric: (p) => v(p.longestMessageWords),
    qualifies: (value) => value >= 50,
    label: (value) => `${plural(value, 'palavra', 'palavras')} numa mensagem só`,
    level: (value) => band(value, 100, 300),
    phrases: [
      () => 'Mandou um parágrafo caprichado. Quem leu até o fim merece um biscoito.',
      () => 'Escreveu uma mensagem tão longa que faltou só o índice e o sumário.',
      ({ value }) =>
        `${plural(value, 'palavra', 'palavras')} numa mensagem só. A editora já ligou pedindo os direitos do livro.`,
    ],
  },
  {
    id: 'monologo',
    emoji: '🎤',
    title: 'Palestra Sem Intervalo',
    scope: 'ambos',
    metric: (p) => perMessage(p, p.longestMonologue),
    qualifies: (value) => value >= 8,
    label: (value) => plural(value, 'mensagem seguida', 'mensagens seguidas'),
    level: (value) => band(value, 15, 40),
    phrases: [
      () => 'Mandou várias seguidas sem respirar. Ninguém conseguiu interromper.',
      () => 'Quando engata, ninguém segura: é mensagem atrás de mensagem, sem dar a vez.',
      ({ value }) =>
        `${plural(value, 'mensagem seguida', 'mensagens seguidas')} sem ninguém no meio. Isso não é conversa, é palestra.`,
    ],
  },
  {
    id: 'maratona',
    emoji: '📅',
    title: 'Presença Garantida',
    scope: 'ambos',
    metric: (p) => v(p.longestStreakDays),
    qualifies: (value) => value >= 5,
    label: (value) => plural(value, 'dia seguido', 'dias seguidos'),
    level: (value) => band(value, 15, 60),
    phrases: [
      () => 'Apareceu vários dias seguidos sem falhar. Constância é tudo.',
      () => 'Bate o ponto todo dia, faça chuva ou faça sol.',
      ({ value }) =>
        `${plural(value, 'dia seguido', 'dias seguidos')} sem faltar. Nem a academia recebe tanta dedicação.`,
    ],
  },
  {
    id: 'emoji',
    emoji: '🤩',
    title: 'Chuva de Emojis',
    scope: 'ambos',
    metric: (p) => v(p.emojis),
    qualifies: (value) => value >= 10,
    label: (value) => plural(value, 'emoji', 'emojis'),
    level: (value) => band(value, 100, 1000),
    phrases: [
      () => 'Usa emoji para dar aquele tempero nas mensagens. Na medida certa.',
      () => 'Por que usar palavras se dá para dizer tudo com carinhas?',
      ({ value }) =>
        `Com ${plural(value, 'emoji', 'emojis')}, o teclado já abre na aba de carinhas quando essa pessoa pega o celular.`,
    ],
  },
  {
    id: 'prosa',
    emoji: '🖋️',
    title: 'Prosa Longa',
    scope: 'ambos',
    metric: averageWords,
    qualifies: (value) => value >= 8,
    label: (value) => `${wordsPerText(value)} (média)`,
    level: (value) => band(value, 12, 20),
    phrases: [
      () => 'Nada de "ok" seco: cada mensagem vem com contexto, explicação e conclusão.',
      () => 'Escreve como quem manda carta: começo, meio e fim em toda mensagem.',
      ({ value }) => `Média de ${wordsPerText(value)}. Isso não é chat, é redação de vestibular.`,
    ],
  },
  {
    id: 'direto-ao-ponto',
    emoji: '🤏',
    title: 'Modo Telegrama',
    scope: 'grupo',
    direction: 'min',
    // Média 0 (textos só com emoji) também concorre: é o caso mais econômico de todos.
    metric: averageWords,
    qualifies: (value) => value <= 4,
    label: (value) => `${wordsPerText(value)} (média)`,
    level: (value) => (value <= 2 ? 2 : value <= 3 ? 1 : 0),
    phrases: [
      () => 'Fala pouco e diz muito. Por que usar dez palavras se três resolvem?',
      () => '"Ok." "Bora." "Fechou." Economia de palavras em nível profissional.',
      ({ value }) => `Média de ${wordsPerText(value)}. Perto disso, telegrama é romance.`,
    ],
  },
  {
    id: 'abre-alas',
    emoji: '🚩',
    title: 'Abre-Alas',
    scope: 'grupo',
    direction: 'min',
    signed: true,
    metric: (p) => (isValidDate(p.firstMessageAt) ? p.firstMessageAt : null),
    qualifies: () => true,
    label: (value) => `desde ${formatDate(value)}`,
    level: (_value, ctx) => band(v(ctx.stats.range.days), 90, 365),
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
    // Só com a lista de pares completa (decisão T1): com o corte no top 20, a soma pode premiar a pessoa
    // errada.
    // Quem tem algum par inválido fica de fora: a soma dele estaria incompleta.
    metric: (p, ctx) =>
      ctx.replyPairsComplete && !ctx.invalidReplyTargets.has(p.name)
        ? (ctx.repliesReceived.get(p.name) ?? 0)
        : null,
    qualifies: (value) => value >= 5,
    label: (value) => plural(value, 'resposta recebida', 'respostas recebidas'),
    level: (value, _ctx, pool) => band(poolShare(value, pool), 1.3, 2),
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
    metric: weekendShare,
    qualifies: (value) => value >= 0.4,
    label: (value) => `${formatPercent(value)} das mensagens no fim de semana`,
    level: (value) => band(value, 0.5, 0.65),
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
    metric: (p, ctx) => perMessage(p, pairCount(ctx.stats, 'loveWords', p.name)),
    qualifies: (value) => value >= 3,
    label: (value) => plural(value, 'mensagem carinhosa', 'mensagens carinhosas'),
    level: (value) => band(value, 20, 100),
    phrases: [
      () => 'Solta um carinho aqui e ali. Pouco, mas sincero.',
      () => 'Um "te amo" por dia é pouco: tem estoque de declaração para o ano inteiro.',
      ({ value }) =>
        `${plural(value, 'mensagem carinhosa', 'mensagens carinhosas')}. Isso já é praticamente um livro de poesia.`,
    ],
  },
  {
    id: 'bom-dia',
    emoji: '☀️',
    title: 'Bom Dia de Plantão',
    scope: 'dupla',
    metric: (p, ctx) => perMessage(p, pairCount(ctx.stats, 'goodMorning', p.name)),
    qualifies: (value) => value >= 3,
    label: (value) => plural(value, 'bom-dia', 'bons-dias'),
    level: (value) => band(value, 20, 100),
    phrases: [
      () => 'De vez em quando abre o dia com um bom-dia. Começo de dia com mais charme.',
      () => 'O dia só começa oficialmente depois do bom-dia dessa pessoa.',
      ({ value }) => `${plural(value, 'bom-dia', 'bons-dias')}. Nem o despertador é tão pontual.`,
    ],
  },
  {
    id: 'boa-noite',
    emoji: '🌙',
    title: 'Encerra o Expediente',
    scope: 'dupla',
    metric: (p, ctx) => perMessage(p, pairCount(ctx.stats, 'goodNight', p.name)),
    qualifies: (value) => value >= 3,
    label: (value) => plural(value, 'boa-noite', 'boas-noites'),
    level: (value) => band(value, 20, 100),
    phrases: [
      () => 'Às vezes fecha o dia com um boa-noite caprichado.',
      () => 'Ninguém vai dormir sem antes receber o boa-noite oficial.',
      ({ value }) => `${plural(value, 'boa-noite', 'boas-noites')}. Funciona melhor que chá de camomila.`,
    ],
  },
];
