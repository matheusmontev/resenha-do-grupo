/**
 * Conversas **sintéticas** para os testes do link (nada aqui é conversa real).
 * Só para testes: não importe no app.
 */
import { parseChat } from '../parser/index.ts';
import { computeStats } from '../stats/index.ts';
import { buildReport } from '../trophies/index.ts';
import type { Report } from '../types.ts';

/** Palavras inventadas que aparecem MUITO nas mensagens: viram `topWords` e nunca podem ir para o link. */
export const SECRET_WORDS = ['zorbaquix', 'plimbotar', 'quenzivel', 'farolbunda'] as const;
/** Frase inventada usada como texto de mensagem. */
export const SECRET_PHRASE = 'xilofrenia trombuzal';

const EMOJIS = ['😂', '❤️', '👍🏽', '🎉', '🔥', '👨‍👩‍👧‍👦', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '1️⃣', '🙏'];
/** Cinco pessoas unidas por ZWJ: o motor separa (E7), nunca vira uma chave com mais de 3 ZWJ. */
const LONG_ZWJ = ['👨', '👩', '👧', '👦', '👶'].join('‍');

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
function header(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Texto de exportação Android de um grupo sintético com `people` pessoas. */
export function syntheticGroupChat(people: number, messages: number, seed = 8): string {
  const random = mulberry32(seed);
  const names = Array.from({ length: people }, (_, i) => `Pessoa ${pad(i + 1)} Sintética de Teste`);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  let t = Date.UTC(2025, 0, 1, 8, 0, 0);
  const out = [`${header(t)} - ${names[0]} criou o grupo "Grupo Sintético"`];
  for (let i = 0; i < messages; i++) {
    const r = random();
    t += (r < 0.9 ? Math.floor(random() * 30) : r < 0.99 ? 60 + Math.floor(random() * 900) : 2000) * 60_000;
    // Todo mundo fala pelo menos uma vez; depois, uns falam bem mais que outros.
    const author = i < people ? names[i]! : names[Math.floor(random() ** 2 * people)]!;
    const k = random();
    const body =
      k < 0.08
        ? '<Mídia oculta>'
        : k < 0.1
          ? 'Mensagem apagada'
          : k < 0.12
            ? `${SECRET_PHRASE} ${LONG_ZWJ}`
            : `${pick(SECRET_WORDS)} ${pick(SECRET_WORDS)} kkk ${pick(EMOJIS)} ${random() < 0.3 ? '?' : ''}`;
    out.push(`${header(t)} - ${author}: ${body}`);
  }
  return out.join('\n');
}

/** Relatório real (parser → estatísticas → troféus) de um grupo sintético. */
export function syntheticGroupReport(people: number, messages = people * 300, seed = 8): Report {
  return buildReport(computeStats(parseChat(syntheticGroupChat(people, messages, seed))));
}

/** Relatório real de uma conversa a dois sintética. */
export function syntheticPairReport(): Report {
  const random = mulberry32(2);
  const names = ['Alice Teste', 'Beto Teste'];
  let t = Date.UTC(2025, 2, 1, 7, 0, 0);
  const out: string[] = [];
  for (let i = 0; i < 600; i++) {
    t += (random() < 0.92 ? Math.floor(random() * 40) : 500 + Math.floor(random() * 900)) * 60_000;
    const body = random() < 0.1 ? 'bom dia ❤️' : `${pick2(random)} te amo ${SECRET_PHRASE} 😂`;
    out.push(`${header(t)} - ${names[i % 3 === 0 ? 1 : i % 2]}: ${body}`);
  }
  return buildReport(computeStats(parseChat(out.join('\n'))));
}

function pick2(random: () => number): string {
  return SECRET_WORDS[Math.floor(random() * SECRET_WORDS.length)]!;
}

/** Descompacta o fragmento do link e devolve o JSON cru (para procurar campos proibidos). */
export async function rawLinkJson(fragment: string): Promise<string> {
  const body = fragment
    .replace(/^#?v\d+\./, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const binary = atob(body + '='.repeat((4 - (body.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  // Os 4 primeiros bytes são o CRC32 do JSON.
  const stream = new Blob([bytes.subarray(4)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}
