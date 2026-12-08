/**
 * Contrato de tipos da Resenha do Grupo.
 *
 * Este arquivo é a fonte da verdade compartilhada entre o parser (`src/core/parser`),
 * o motor de estatísticas (`src/core/stats`), troféus/perfis (`src/core/trophies`),
 * o link compartilhável (`src/core/share`) e a UI (`src/ui`). Mudanças aqui afetam todas
 * essas partes: discuta no PR antes de alterar.
 *
 * IMPORTANTE — regra dos timestamps:
 * todo timestamp `ts` (e todo campo numérico de data, como `firstMessageAt` ou `range.start`) é o
 * "horário de parede" da exportação codificado como UTC, isto é,
 * `Date.UTC(ano, mes - 1, dia, hora, min, seg)`. Use SEMPRE `getUTC*` (`getUTCHours`, `getUTCDay`…)
 * para ler hora/dia. Assim os resultados não dependem do fuso do navegador nem do CI.
 * Nunca use `getHours()`/`getDay()`/`toLocaleString()` sem `timeZone: 'UTC'` sobre esses valores.
 *
 * Datas em texto (`AAAA-MM-DD`, `AAAA-MM`) também seguem esse calendário "de parede".
 *
 * Regras de contrato (decisões 19 a 22 do plano; `src/core/invariants.ts` confere as que dá para conferir):
 * - **Mínimo de 2 pessoas (D2):** conversa em que menos de 2 pessoas mandaram mensagem é recusada pelo
 *   parser/pipeline com erro claro em pt-BR; nunca chega ao motor de estatísticas.
 * - **Resposta (D3):** uma mensagem é "resposta" quando o autor é diferente do autor da mensagem anterior
 *   **e** a pausa entre as duas é < 6 h. Pausa ≥ 6 h (ou a 1ª mensagem da conversa) é "início de conversa",
 *   nunca resposta. Timestamps iguais mantêm a ordem do arquivo.
 * - **Silêncio de 0 h (D4):** mensagens com o mesmo timestamp geram intervalo de 0 h, que é válido.
 * - **Link compartilhável (D1):** ver o JSDoc de `ChatStats`; palavras nunca vão para o link.
 */

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/** Tipo de conteúdo de uma mensagem de pessoa (não inclui mensagens de sistema). */
export type MessageKind =
  /** Texto comum (pode ter emojis e links). */
  | 'text'
  /** Foto/imagem (exportada sem mídia: "<Mídia oculta>" ou "imagem ocultada"). */
  | 'image'
  /** Vídeo. */
  | 'video'
  /** Áudio ou mensagem de voz. */
  | 'audio'
  /** Figurinha. */
  | 'sticker'
  /** GIF. */
  | 'gif'
  /** Documento/arquivo (PDF etc.). */
  | 'document'
  /** Cartão de contato compartilhado. */
  | 'contact'
  /** Localização (fixa ou em tempo real). */
  | 'location'
  /** Enquete. */
  | 'poll'
  /** "Mensagem apagada" / "Você apagou esta mensagem". */
  | 'deleted'
  /** Mídia de visualização única. */
  | 'view_once'
  /** Mídia cujo tipo não dá para saber (ex.: Android "<Mídia oculta>" sem detalhe). */
  | 'media_other';

/** Uma mensagem enviada por uma pessoa. */
export interface Message {
  /** Horário de parede da mensagem codificado como UTC (ver regra no topo do arquivo). */
  ts: number;
  /** Nome do autor como aparece na exportação (contato salvo ou telefone), já sem caracteres invisíveis. */
  author: string;
  /** Tipo de conteúdo. */
  kind: MessageKind;
  /**
   * Texto da mensagem, com linhas de continuação unidas por `\n`.
   * Vazio para mídia/apagada. Sem marcadores da exportação como `<Mensagem editada>` ou `<Mídia oculta>`.
   */
  text: string;
  /** `true` se a exportação marcou a mensagem como editada. */
  edited: boolean;
}

/** Tipo de evento de sistema (linhas sem autor de mensagem). */
export type SystemEventKind =
  /** Alguém entrou (por link ou convite). */
  | 'joined'
  /** Alguém saiu. */
  | 'left'
  /** Alguém foi adicionado por outra pessoa. */
  | 'added'
  /** Alguém foi removido por outra pessoa. */
  | 'removed'
  /** Grupo criado. */
  | 'created'
  /** Nome do grupo alterado. */
  | 'renamed'
  /** Foto/ícone do grupo alterado. */
  | 'icon_changed'
  /** Descrição do grupo alterada. */
  | 'description_changed'
  /** Aviso de criptografia de ponta a ponta. */
  | 'encryption_notice'
  /** Código de segurança de alguém mudou. */
  | 'security_code_changed'
  /** Alguém mudou de número. */
  | 'number_changed'
  /** Mudança de administradores / configurações de admin. */
  | 'admin_changed'
  /** Qualquer outra linha de sistema reconhecida como tal. */
  | 'other';

/** Uma linha de sistema da exportação (entrou, saiu, mudou nome do grupo…). */
export interface SystemEvent {
  /** Horário de parede codificado como UTC. */
  ts: number;
  /** Tipo do evento. */
  kind: SystemEventKind;
  /** Quem fez a ação (ex.: quem adicionou/removeu/renomeou), quando identificável. */
  actor?: string;
  /** Quem sofreu a ação (ex.: quem foi adicionado/removido), quando identificável. */
  target?: string;
  /** Linha original (sem data/hora), para depuração. **Nunca vai para o link compartilhado** (D1). */
  raw: string;
}

/** Origem da exportação, detectada pelo formato das linhas. */
export type ExportPlatform = 'android' | 'ios';

/** Resultado do parser: a conversa estruturada. */
export interface ParsedChat {
  /** Plataforma detectada. */
  platform: ExportPlatform;
  /** Título da conversa, se der para inferir (nome do arquivo ou do grupo). */
  title?: string;
  /** Mensagens de pessoas, em ordem cronológica (ordem do arquivo). */
  messages: Message[];
  /** Eventos de sistema, em ordem cronológica. */
  events: SystemEvent[];
  /**
   * Autores com pelo menos 1 mensagem, ordenados por número de mensagens (desc);
   * empate desempata por nome (`localeCompare` pt-BR) para o resultado ser determinístico.
   *
   * Sempre tem **pelo menos 2 nomes** (D2): se menos de 2 pessoas mandaram mensagem, o parser/pipeline
   * recusa a conversa com erro claro em vez de devolver um `ParsedChat`.
   */
  participants: string[];
  /**
   * `true` para grupo; `false` para conversa a dois (D2).
   *
   * É `true` se houver **mais de 2 autores** OU **algum evento de sistema típico de grupo**
   * (`created`, `added`, `removed`, `renamed`, `icon_changed`, `description_changed`, `admin_changed`).
   * Com `false`, `participants` tem exatamente 2 nomes.
   */
  isGroup: boolean;
  /** Avisos não fatais (ex.: linhas ignoradas), em pt-BR, para mostrar ao usuário. */
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Estatísticas
// ---------------------------------------------------------------------------

/** Par chave → contagem, usado em rankings (palavras, emojis, meses…). */
export interface Count<T extends string = string> {
  /** Chave (palavra, emoji, nome, mês `AAAA-MM`…). */
  key: T;
  /** Quantidade (ou valor numérico indicado no campo que usa o `Count`). */
  count: number;
}

/** Mídias enviadas por uma pessoa, por tipo. */
export interface MediaCounts {
  /** Fotos/imagens. */
  image: number;
  /** Vídeos. */
  video: number;
  /** Áudios. */
  audio: number;
  /** Figurinhas. */
  sticker: number;
  /** GIFs. */
  gif: number;
  /** Documentos. */
  document: number;
  /** Outras mídias: contato, localização, enquete, visualização única e `media_other`. */
  other: number;
}

/** Estatísticas de uma pessoa. */
export interface PersonStats {
  /** Nome como aparece na exportação. */
  name: string;
  /** Total de mensagens (todos os tipos, inclusive mídia e apagadas). */
  messages: number;
  /** Total de palavras nas mensagens de texto. */
  words: number;
  /** Total de caracteres nas mensagens de texto. */
  chars: number;
  /** Média de palavras por mensagem de texto (0 se não houver texto). */
  avgWordsPerMessage: number;
  /** Mídias enviadas, por tipo. */
  media: MediaCounts;
  /** Mensagens apagadas. */
  deleted: number;
  /**
   * Mensagens **de texto** editadas. Mídia marcada como editada (ex.: legenda editada) não conta, porque
   * `edited ≤ mensagens de texto` (conferido em `checkChatStats`).
   */
  edited: number;
  /** Mensagens com '?'. */
  questions: number;
  /** Mensagens com risada: kkk, rs, haha, hehe, ksks… */
  laughs: number;
  /** `laughs / messages` (0 a 1; 0 se não houver mensagens). */
  laughRate: number;
  /** Total de emojis enviados (cada ocorrência conta). */
  emojis: number;
  /**
   * Top 5 emojis da pessoa: `count` desc; empate → o que apareceu primeiro na conversa (ordem cronológica
   * estável). `key` é a chave canônica do emoji (ver `ChatStats.topEmojis`).
   */
  topEmojis: Count[];
  /**
   * Top 5 palavras da pessoa, sem stopwords: `count` desc; empate → a que apareceu primeiro na conversa
   * (ordem cronológica estável).
   * **Nunca vai para o link compartilhável** (D1): palavras vêm do texto das mensagens.
   */
  topWords: Count[];
  /**
   * Vezes em que mandou a 1ª mensagem depois de uma pausa ≥ 6 h na conversa
   * (a primeira mensagem da conversa inteira também conta).
   */
  conversationStarts: number;
  /**
   * Mediana, em minutos, do tempo das respostas desta pessoa; `null` se nunca respondeu.
   *
   * Usa TODAS as respostas desta pessoa pela regra D3 (autor diferente do da mensagem anterior e
   * pausa < 6 h) — a mesma regra que gera `ChatStats.replyPairs`, mas `replyPairs` guarda só o top 20 de
   * pares. Cada resposta vale a diferença, em minutos, entre a mensagem dela e a mensagem anterior.
   * Logo fica em `[0, 360)` e nunca passa de `longestSilence.hours × 60`; 0 é válido (mesmo timestamp).
   */
  medianReplyMinutes: number | null;
  /** Mensagens por hora do dia (24 posições, 0 = meia-noite). */
  byHour: number[];
  /** Mensagens por dia da semana (7 posições, 0 = domingo). */
  byWeekday: number[];
  /** Dias distintos com pelo menos 1 mensagem. */
  activeDays: number;
  /** Timestamp (UTC de parede) da primeira mensagem. */
  firstMessageAt: number;
  /** Timestamp (UTC de parede) da última mensagem. */
  lastMessageAt: number;
  /** Maior sequência de dias seguidos com mensagem. */
  longestStreakDays: number;
  /** Número de palavras da maior mensagem. */
  longestMessageWords: number;
  /** Maior sequência de mensagens seguidas sem outra pessoa no meio. */
  longestMonologue: number;
  /** Mensagens entre 0h e 4h59. */
  nightMessages: number;
  /** Mensagens entre 5h e 8h59. */
  earlyMessages: number;
}

/**
 * Métricas exclusivas de conversa a dois.
 *
 * `starts`, `goodMorning`, `goodNight` e `loveWords` têm **exatamente 1 entrada por pessoa** (2 entradas,
 * nomes de `ChatStats.people`, sem repetição; contagem 0 também entra).
 *
 * Respostas seguem D3 (ver topo do arquivo). Numa dupla, dentro de cada trecho entre pausas ≥ 6 h as
 * respostas alternam de direção; por isso `|respostas(A→B) − respostas(B→A)| ≤ 1 + soma dos
 * conversationStarts` (conferido em `checkChatStats`).
 */
export interface PairStats {
  /** Quem puxa conversa (após pausa ≥ 6 h), por pessoa (= `PersonStats.conversationStarts`). */
  starts: Count[];
  /** Mensagens de "bom dia" por pessoa. */
  goodMorning: Count[];
  /** Mensagens de "boa noite" por pessoa. */
  goodNight: Count[];
  /** Mensagens com palavras carinhosas ('te amo', 'saudade'…) por pessoa. */
  loveWords: Count[];
  /**
   * Tempo mediano de resposta por pessoa: `key` = nome, `count` = minutos (= `PersonStats.medianReplyMinutes`).
   * Tem exatamente as pessoas cujo `medianReplyMinutes` não é `null` (quem nunca respondeu fica de fora).
   */
  medianReplyMinutes: Count[];
  /** Maior intervalo sem mensagens, em horas (igual a `ChatStats.longestSilence.hours`). */
  longestCallOrSilenceHours: number;
}

/**
 * Estatísticas da conversa inteira.
 *
 * Só existe para conversas com **pelo menos 2 pessoas** que mandaram mensagem (D2): `people.length ≥ 2`,
 * cada pessoa com `messages ≥ 1`; numa dupla (`isGroup === false`), exatamente 2.
 *
 * **Link compartilhável (D1):** o link NÃO leva o `ChatStats` inteiro. A Tarefa 8 fará uma projeção com
 * **lista explícita de campos permitidos** e esquema versionado próprio. Ficam **fora** todas as palavras
 * (`ChatStats.topWords`, `PersonStats.topWords` e destaques de perfil derivados de palavras) e
 * `SystemEvent.raw`; entram números, nomes, emojis e título.
 */
export interface ChatStats {
  /** Versão do esquema de `ChatStats`; incremente ao mudar o formato (o esquema do link é separado, D1). */
  schemaVersion: 1;
  /** Título da conversa, se conhecido. */
  title?: string;
  /** `true` para grupo; `false` para conversa a dois. */
  isGroup: boolean;
  /** Período coberto: primeira e última mensagem (UTC de parede) e nº de dias corridos (inclusivo). */
  range: { start: number; end: number; days: number };
  /** Totais da conversa. Cada total é a soma do campo correspondente em `people`. */
  totals: {
    /** Total de mensagens. */
    messages: number;
    /** Total de palavras. */
    words: number;
    /** Total de mídias (soma de todos os campos de `PersonStats.media`). */
    media: number;
    /** Total de áudios. */
    audios: number;
    /** Total de figurinhas. */
    stickers: number;
    /** Total de mensagens apagadas. */
    deleted: number;
    /** Total de mensagens editadas. */
    edited: number;
    /** Total de mensagens com risada. */
    laughs: number;
    /** Total de emojis. */
    emojis: number;
    /** Dias distintos com pelo menos 1 mensagem (da conversa, não a soma das pessoas). */
    activeDays: number;
    /** Número de participantes com ≥ 1 mensagem (= `people.length`). */
    participants: number;
  };
  /** Estatísticas por pessoa, ordenadas por `messages` (desc; empate → nome, `localeCompare` pt-BR). */
  people: PersonStats[];
  /** Mensagens por mês (`key` = 'AAAA-MM'), em ordem cronológica, incluindo meses com 0. */
  byMonth: Count[];
  /** Mensagens por dia da semana (7 posições, 0 = domingo). */
  byWeekday: number[];
  /** Mapa de calor [7][24]: dia da semana (0 = domingo) × hora. Soma = `totals.messages`. */
  heatmap: number[][];
  /**
   * Top 30 palavras da conversa, sem stopwords: `count` desc; empate → a que apareceu primeiro na conversa
   * (ordem cronológica estável).
   * **Nunca vai para o link compartilhável** (D1): palavras vêm do texto das mensagens.
   */
  topWords: Count[];
  /**
   * Top 20 emojis da conversa: `count` desc; empate → o que apareceu primeiro na conversa (ordem
   * cronológica estável).
   *
   * `key` é a **chave canônica** do emoji (E1), a mesma figura sempre com a mesma chave:
   * - uma sequência inteira (ZWJ, tom de pele, bandeira, tecla) é 1 emoji e 1 chave, possivelmente com
   *   vários code points — trate como string, nunca como 1 code point;
   * - cada componente (partes separadas por ZWJ) fica sem `U+FE0E`/`U+FE0F`, exceto: componente sem tom de
   *   pele cuja base não tem apresentação de emoji por padrão ganha `U+FE0F` (ex.: coração), e tecla é
   *   base + `U+FE0F` + `U+20E3`;
   * - tom de pele é preservado (base + modificador, sem `U+FE0F`);
   * - tags (`U+E0020`–`U+E007F`) só aparecem nas 3 bandeiras de subdivisão válidas (Inglaterra, Escócia,
   *   País de Gales); nenhuma outra chave tem tags;
   * - sequência ZWJ só vira 1 chave com até 4 componentes (E7; família e beijo têm 4): acima disso cada
   *   componente conta separado, e nenhuma chave tem mais de 3 ZWJ.
   * Vai para o link (decisão 19); a projeção da Tarefa 8 pode revalidar as chaves.
   */
  topEmojis: Count[];
  /** Dia com mais mensagens. */
  busiestDay: {
    /** Data 'AAAA-MM-DD'. */
    date: string;
    /** Mensagens nesse dia. */
    count: number;
  };
  /** Maior sequência de dias seguidos com pelo menos 1 mensagem. */
  longestStreak: {
    /** Primeiro dia 'AAAA-MM-DD'. */
    start: string;
    /** Último dia 'AAAA-MM-DD'. */
    end: string;
    /** Duração em dias (inclusivo). */
    days: number;
  };
  /**
   * Maior intervalo entre duas mensagens consecutivas. 0 h é válido (mensagens com o mesmo timestamp, D4).
   * Com menos de 2 mensagens (não deve acontecer, por D2): `{ start: range.start, end: range.start, hours: 0 }`.
   * Se houver algum dia do período sem mensagem (`totals.activeDays < range.days`), `hours ≥ 24`.
   */
  longestSilence: {
    /** Timestamp da última mensagem antes do silêncio. */
    start: number;
    /** Timestamp da mensagem que quebrou o silêncio. */
    end: number;
    /** Duração em horas. */
    hours: number;
  };
  /**
   * Quem responde quem: `count` = número de respostas (D3) de `from` a uma mensagem de `to`, isto é,
   * `from` mandou a mensagem seguinte à de `to` com pausa < 6 h. Mesma regra de resposta usada em
   * `PersonStats.medianReplyMinutes` (que considera todas as respostas, não só as dos pares listados).
   * Top 20 pares com `count ≥ 1`, por `count` desc
   * (empate → `from`, depois `to`, `localeCompare` pt-BR).
   */
  replyPairs: { from: string; to: string; count: number }[];
  /** Contagem de eventos de sistema relevantes. */
  events: {
    /** Entradas (por link/convite). */
    joined: number;
    /** Saídas. */
    left: number;
    /** Adições por outra pessoa. */
    added: number;
    /** Remoções por outra pessoa. */
    removed: number;
    /** Mudanças de nome do grupo. */
    renamed: number;
  };
  /** Só em conversa a dois (`isGroup === false`). */
  pair?: PairStats;
}

// ---------------------------------------------------------------------------
// Troféus e perfis
// ---------------------------------------------------------------------------

/** Um troféu (prêmio) da retrospectiva. */
export interface Trophy {
  /** Identificador estável (ex.: 'tagarela'); usado no link e em `Profile.trophyIds`. */
  id: string;
  /** Emoji do troféu. */
  emoji: string;
  /** Título curto (ex.: "Tagarela Oficial"). */
  title: string;
  /** Nome do vencedor (um dos `PersonStats.name`). */
  winner: string;
  /** Empatados com o vencedor (vazio se não houve empate). */
  coWinners: string[];
  /** Valor numérico (finito) que decidiu o troféu. */
  value: number;
  /** Valor formatado em pt-BR (ex.: "32.481 mensagens"). */
  valueLabel: string;
  /** Frase bem-humorada do catálogo, escolhida pelos números. */
  phrase: string;
}

/** Arquétipo (personalidade) atribuído a uma pessoa. */
export interface Archetype {
  /** Identificador estável (ex.: 'coruja'). */
  id: string;
  /** Emoji do arquétipo. */
  emoji: string;
  /** Nome do arquétipo (ex.: "Coruja da Madrugada"). */
  title: string;
  /** Descrição curta e bem-humorada. */
  description: string;
}

/** Perfil individual de uma pessoa. */
export interface Profile {
  /** Nome (um dos `PersonStats.name`). */
  name: string;
  /** Arquétipo atribuído. */
  archetype: Archetype;
  /**
   * Destaques para o card do perfil (ex.: { label: 'Horário nobre', value: '23h' }).
   * Destaques derivados de palavras (ex.: "palavra favorita") **nunca vão para o link** (D1).
   */
  highlights: { label: string; value: string }[];
  /** IDs dos troféus que a pessoa ganhou (ou empatou). */
  trophyIds: string[];
}

/** Relatório completo exibido pela UI. */
export interface Report {
  /** Estatísticas. */
  stats: ChatStats;
  /** Troféus concedidos. */
  trophies: Trophy[];
  /** Um perfil por pessoa, na mesma ordem de `stats.people`. */
  profiles: Profile[];
}
