/**
 * Variações dos relatórios de exemplo para testar casos de borda da UI.
 * Só para testes: não importe em páginas.
 */
import type { PersonStats, Profile, Report } from '../../core/types.ts';

/** Cópia profunda (os mocks são objetos simples). */
export function cloneReport(report: Report): Report {
  return JSON.parse(JSON.stringify(report)) as Report;
}

/** Como o link compartilhável (Tarefa 8, D1): sem palavras em lugar nenhum. */
export function withoutWords(report: Report): Report {
  const r = cloneReport(report);
  r.stats.topWords = [];
  for (const p of r.stats.people) p.topWords = [];
  for (const profile of r.profiles) {
    profile.highlights = profile.highlights.filter((h) => !/palavra/i.test(h.label));
  }
  return r;
}

/** Grupo com `n` pessoas, de nomes longos, clonadas das pessoas do exemplo. */
export function bigGroup(base: Report, n: number): Report {
  const r = cloneReport(base);
  const people: PersonStats[] = [];
  const profiles: Profile[] = [];
  for (let i = 0; i < n; i++) {
    const src = base.stats.people[i % base.stats.people.length]!;
    const srcProfile = base.profiles[i % base.profiles.length]!;
    const name = `Pessoa Número ${i + 1} da Silva Sauro Albuquerque`;
    people.push({ ...src, name, messages: Math.max(1, 5000 - i * 90) });
    profiles.push({ ...srcProfile, name, trophyIds: [] });
  }
  r.stats.people = people;
  r.stats.totals.participants = n;
  r.stats.totals.messages = people.reduce((s, p) => s + p.messages, 0);
  r.stats.replyPairs = people.slice(0, 20).map((p, i) => ({
    from: p.name,
    to: people[(i + 1) % n]!.name,
    count: 100 - i,
  }));
  r.profiles = profiles;
  r.trophies = r.trophies.map((t, i) => ({ ...t, winner: people[i % n]!.name, coWinners: [] }));
  return r;
}
