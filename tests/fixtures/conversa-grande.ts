/**
 * Gerador de uma conversa **sintética** grande (exportação Android pt-BR, grupo), para testes de desempenho
 * e QA manual. Tudo é inventado: nomes, frases e horários saem de listas fixas e de um gerador com semente.
 *
 * O texto gerado nunca é gravado no repositório: os testes geram em memória e o script
 * `scripts/gerar-fixture-grande.ts` grava num arquivo `*.local.txt` (ignorado pelo git).
 */

const NAMES = [
  'Ana Lima',
  'Bruno',
  'Carla 🌻',
  '‪+55 21 90000-1234‬',
  'Davi',
  'Eva Souza',
  'Fábio',
  'Gabi',
  'Heitor',
  'Íris',
  'João Pedro',
  'Kátia',
];

const BODIES = [
  'kkkkkkkk não acredito',
  'bom dia, grupo! ☀️',
  'alguém vai hoje? horário: 19:30',
  '<Mídia oculta>',
  'Mensagem apagada',
  'vou ver e te falo <Mensagem editada>',
  'primeira linha\nsegunda linha\nterceira linha',
  'olha isso: https://example.com/receita-de-bolo',
  'boa noite, gente 🌙',
  'quem leva o carvão no sábado? 🔥🔥',
  'hahaha verdade',
  'tô chegando, 5 min 🚗',
  'parabéns!!! 🎉🎂❤️',
  'alguém viu meu guarda-chuva? ☔',
  'concordo 👍🏽',
  'que saudade de vocês',
  'figurinha omitida',
  'áudio ocultado',
  'amanhã cedo eu passo aí',
  'rsrs pode deixar',
];

/** Gerador pseudoaleatório determinístico (mulberry32). */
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

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export interface LargeChatOptions {
  /** Número de mensagens de pessoas (padrão: 100 mil). */
  messages?: number;
  /** Semente do gerador (padrão: 2026). */
  seed?: number;
}

/**
 * Gera o texto de uma exportação Android (24 h, `dd/mm/aaaa hh:mm - Nome: texto`) com `messages` mensagens,
 * eventos de sistema de grupo (criação, entradas, saídas, renomear) e pausas longas de vez em quando.
 * Os horários são de parede codificados como UTC e lidos com `getUTC*`.
 */
export function generateLargeChat(options: LargeChatOptions = {}): string {
  const total = options.messages ?? 100_000;
  const random = mulberry32(options.seed ?? 2026);
  const out: string[] = [];
  let t = Date.UTC(2024, 0, 1, 8, 0, 0);

  const header = (ts: number) => {
    const d = new Date(ts);
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  };

  out.push(
    `${header(t)} - As mensagens e as ligações são protegidas com a criptografia de ponta a ponta e ficam somente entre você e os participantes desta conversa. Nem mesmo o WhatsApp pode ler ou ouvir. Toque para saber mais.`,
  );
  out.push(`${header(t)} - Ana Lima criou o grupo "Resenha Sintética"`);
  out.push(`${header(t)} - Ana Lima adicionou Bruno, Carla 🌻 e Davi`);

  for (let i = 0; i < total; i++) {
    const r = random();
    // Quase sempre poucos minutos; às vezes horas (vira "início de conversa"); raramente mais de um dia.
    const gapMinutes =
      r < 0.9 ? Math.floor(random() * 15) : r < 0.995 ? 60 + Math.floor(random() * 600) : 1500;
    t += gapMinutes * 60_000;
    const author = NAMES[Math.floor(random() * NAMES.length)] ?? 'Ana Lima';
    const body = BODIES[Math.floor(random() * BODIES.length)] ?? 'oi';
    out.push(`${header(t)} - ${author}: ${body}`);
    if (i > 0 && i % 20_000 === 0) out.push(`${header(t)} - Fábio saiu`);
    if (i > 0 && i % 25_000 === 0)
      out.push(`${header(t)} - Gabi entrou usando o link de convite deste grupo`);
    if (i > 0 && i % 33_333 === 0)
      out.push(`${header(t)} - Ana Lima mudou o nome do grupo para "Resenha ${i}"`);
  }
  return out.join('\n');
}
