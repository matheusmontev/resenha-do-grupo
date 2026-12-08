import type { ProcessingStage } from '../../worker/protocol.ts';

/** Legenda de cada etapa do worker. A última não fala em troféus: ela só monta o relatório. */
export const STAGE_LABELS: Readonly<Record<ProcessingStage, string>> = {
  reading: 'Abrindo o arquivo…',
  parsing: 'Lendo mensagem por mensagem…',
  stats: 'Fazendo as contas de quem fala mais…',
  trophies: 'Montando a resenha…',
};
