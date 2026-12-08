/**
 * Monta o `Report` a partir do `ChatStats`.
 *
 * ADAPTADOR TEMPORÁRIO (decisão 30): enquanto a Tarefa 5 (`buildReport` em `src/core/trophies/`) não entra
 * na integração, o relatório sai sem troféus e com um perfil neutro por pessoa (passa em `checkReport`).
 * Quando a T5 entrar, este arquivo vira só `export { buildReport } from '../core/trophies/index.ts';`.
 */
import type { Archetype, ChatStats, Profile, Report } from '../core/types.ts';

const NEUTRAL_ARCHETYPE: Archetype = {
  id: 'na-resenha',
  emoji: '💬',
  title: 'Presença Confirmada',
  description: 'Fez parte da conversa e ajudou a escrever essa história.',
};

const numberFormat = new Intl.NumberFormat('pt-BR');

export function buildReport(stats: ChatStats): Report {
  const profiles: Profile[] = stats.people.map((person) => ({
    name: person.name,
    archetype: { ...NEUTRAL_ARCHETYPE },
    highlights: [
      { label: 'Mensagens', value: numberFormat.format(person.messages) },
      { label: 'Dias com mensagem', value: numberFormat.format(person.activeDays) },
    ],
    trophyIds: [],
  }));
  return { stats, trophies: [], profiles };
}
