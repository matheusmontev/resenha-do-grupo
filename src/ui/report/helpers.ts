/** Funções puras de apoio às seções do relatório (sem DOM; a Tarefa 7 pode reaproveitar). */
import type { ChatStats, Count, MediaCounts, PersonStats, Report, Trophy } from '../../core/types.ts';

const PALETTE_SIZE = 8;

/** Cor estável de uma pessoa pela posição em `stats.people` (paleta `--chart-1…8` do tema). */
export function personColor(index: number): string {
  const i = index >= 0 ? index % PALETTE_SIZE : 0;
  return `var(--chart-${i + 1})`;
}

/** Mapa nome → posição em `stats.people` (para cores). */
export function peopleIndex(stats: ChatStats): Map<string, number> {
  return new Map(stats.people.map((p, i) => [p.name, i]));
}

/** Contagem de `name` numa lista `Count` (0 se não estiver). */
export function countOf(list: readonly Count[] | undefined, name: string): number {
  return list?.find((c) => c.key === name)?.count ?? 0;
}

/** Título para exibir (o `title` é opcional no contrato). */
export function displayTitle(stats: ChatStats): string {
  const title = stats.title?.trim();
  if (title) return title;
  return stats.isGroup ? 'Grupo sem nome' : 'Conversa a dois';
}

export type MediaKind = keyof MediaCounts;

/** Tipos de mídia, na ordem de exibição, com emoji e nome no plural/singular. */
export const MEDIA_KINDS: { kind: MediaKind; emoji: string; singular: string; plural: string }[] = [
  { kind: 'audio', emoji: '🎙️', singular: 'áudio', plural: 'áudios' },
  { kind: 'sticker', emoji: '🃏', singular: 'figurinha', plural: 'figurinhas' },
  { kind: 'image', emoji: '📷', singular: 'foto', plural: 'fotos' },
  { kind: 'video', emoji: '🎬', singular: 'vídeo', plural: 'vídeos' },
  { kind: 'gif', emoji: '🌀', singular: 'GIF', plural: 'GIFs' },
  { kind: 'document', emoji: '📄', singular: 'documento', plural: 'documentos' },
  { kind: 'other', emoji: '📎', singular: 'outra mídia', plural: 'outras mídias' },
];

/** Soma das mídias de todas as pessoas, por tipo. */
export function mediaByKind(people: readonly PersonStats[]): MediaCounts {
  const total: MediaCounts = { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, other: 0 };
  for (const p of people) {
    for (const { kind } of MEDIA_KINDS) total[kind] += p.media[kind] ?? 0;
  }
  return total;
}

/** Soma por hora do dia a partir do mapa de calor [7][24]. */
export function hourTotals(heatmap: readonly (readonly number[])[]): number[] {
  return Array.from({ length: 24 }, (_, h) => heatmap.reduce((sum, row) => sum + (row[h] ?? 0), 0));
}

/** Troféus de uma pessoa (vencedor ou empatado), na ordem de `profile.trophyIds`. IDs desconhecidos são ignorados. */
export function trophiesById(trophies: readonly Trophy[], ids: readonly string[]): Trophy[] {
  const byId = new Map(trophies.map((t) => [t.id, t]));
  return ids.flatMap((id) => {
    const t = byId.get(id);
    return t ? [t] : [];
  });
}

/** Lista "A, B e C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** Seções que o relatório mostra para este `Report` (usado pelo sumário e pela Tarefa 7). */
export type SectionId =
  'capa' | 'podio' | 'frente-a-frente' | 'ritmo' | 'conteudo' | 'interacao' | 'marcos' | 'trofeus' | 'perfis';

export const SECTION_TITLES: Record<SectionId, string> = {
  capa: 'Capa',
  podio: 'Pódio',
  'frente-a-frente': 'Frente a frente',
  ritmo: 'Ritmo',
  conteudo: 'Conteúdo',
  interacao: 'Interação',
  marcos: 'Marcos',
  trofeus: 'Troféus',
  perfis: 'Perfis',
};

/** Ordem das seções visíveis: a dupla troca pódio/interação por "frente a frente"; listas vazias somem. */
export function visibleSections(report: Report): SectionId[] {
  const { stats } = report;
  const ids: SectionId[] = ['capa'];
  if (stats.isGroup) ids.push('podio');
  else ids.push('frente-a-frente');
  ids.push('ritmo', 'conteudo');
  if (stats.isGroup) ids.push('interacao');
  ids.push('marcos');
  if (report.trophies.length > 0) ids.push('trofeus');
  if (report.profiles.length > 0) ids.push('perfis');
  return ids;
}
