/** Constantes do motor de estatísticas. */

/** 1 minuto em ms. */
export const MINUTE_MS = 60_000;
/** 1 hora em ms. */
export const HOUR_MS = 3_600_000;
/** 1 dia em ms. */
export const DAY_MS = 86_400_000;

/**
 * Pausa que separa conversas (D3): uma mensagem depois de uma pausa **≥ 6 h** (ou a 1ª da conversa) é
 * "início de conversa"; com pausa **< 6 h** e autor diferente do anterior, é "resposta".
 */
export const CONVERSATION_GAP_MS = 6 * HOUR_MS;

/** Tamanhos dos rankings definidos no contrato (`src/core/types.ts`). */
export const TOP_LIMITS = {
  /** `ChatStats.topWords`. */
  chatWords: 30,
  /** `ChatStats.topEmojis`. */
  chatEmojis: 20,
  /** `PersonStats.topWords` e `PersonStats.topEmojis`. */
  person: 5,
  /** `ChatStats.replyPairs`. */
  replyPairs: 20,
} as const;
