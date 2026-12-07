import { describe, expect, it } from 'vitest';
import { parseChat } from './parse.ts';

const LRM = String.fromCharCode(0x200e);
const NAMES = ['Ana Lima', 'Bruno', 'Carla 🌻', '+55 21 90000-1234', 'Davi', 'Eva', 'Fábio', 'Gabi'];
const BODIES = [
  'kkkkkk que isso',
  'bom dia, grupo! ☀️',
  'alguém vai hoje? horário: 19:30',
  '<Mídia oculta>',
  'Mensagem apagada',
  'vou ver e te falo <Mensagem editada>',
  'primeira linha\nsegunda linha\nterceira linha',
  'localização: https://maps.google.com/?q=-22.9,-43.2',
];

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Gera uma exportação sintética grande (Android ou iPhone) sem gravar arquivo no repositório. */
function generate(count: number, platform: 'android' | 'ios'): string {
  const out: string[] = [];
  let t = Date.UTC(2024, 0, 1, 8, 0, 0);
  for (let i = 0; i < count; i++) {
    t += ((i * 7919) % 600) * 1000;
    const d = new Date(t);
    const date = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
    const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    const author = NAMES[(i * 31) % NAMES.length] ?? 'Ana';
    const body = BODIES[i % BODIES.length] ?? '';
    if (platform === 'android') {
      out.push(`${date} ${time} - ${author}: ${body}`);
      if (i % 5000 === 0) out.push(`${date} ${time} - ${author} saiu`);
    } else {
      const content = body.startsWith('<') ? `${LRM}imagem ocultada` : body;
      out.push(`[${date}, ${time}:${pad(d.getUTCSeconds())}] ${author}: ${content}`);
    }
  }
  return out.join('\n');
}

describe('desempenho', () => {
  it.each(['android', 'ios'] as const)('100 mil mensagens (%s) em menos de 1 s', (platform) => {
    const text = generate(100_000, platform);
    // Aquecimento (JIT) com um pedaço, depois a medição de verdade.
    parseChat(text.slice(0, 200_000));
    const t0 = performance.now();
    const chat = parseChat(text);
    const ms = performance.now() - t0;
    console.info(`[desempenho] ${platform}: 100.000 mensagens em ${ms.toFixed(0)} ms`);
    expect(chat.messages).toHaveLength(100_000);
    expect(chat.participants).toHaveLength(NAMES.length);
    expect(ms).toBeLessThan(1000);
  });
});
