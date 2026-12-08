import { describe, expect, it } from 'vitest';
import { parseChat } from './parse.ts';

const LRM = String.fromCharCode(0x200e);
const NNBSP = String.fromCharCode(0x202f);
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
function generate(count: number, platform: Variant): string {
  const out: string[] = [];
  let t = Date.UTC(2024, 0, 1, 8, 0, 0);
  for (let i = 0; i < count; i++) {
    t += ((i * 7919) % 600) * 1000;
    const d = new Date(t);
    const date = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
    const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    const author = NAMES[(i * 31) % NAMES.length] ?? 'Ana';
    const body = BODIES[i % BODIES.length] ?? '';
    if (platform === 'android-12h') {
      const h = d.getUTCHours();
      const h12 = h % 12 === 0 ? 12 : h % 12;
      out.push(
        `${date} ${h12}:${pad(d.getUTCMinutes())}${NNBSP}${h < 12 ? 'AM' : 'PM'} - ${author}: ${body}`,
      );
    } else if (platform === 'ios-lrm') {
      out.push(`${LRM}[${date}, ${time}:${pad(d.getUTCSeconds())}] ${author}: ${LRM}imagem ocultada`);
    } else if (platform === 'android-prefix') {
      // Verificação do ciclo 3, item 7: mensagens e mil nomes de eventos com a mesma chave ("Equipe").
      const who = i % 2 === 0 ? 'Equipe' : 'Ana Lima';
      out.push(`${date} ${time} - ${who}: Departamento Comercial Unidade Regional Aviso do dia`);
      if (i % 100 === 0) {
        out.push(
          `${date} ${time} - Ana Lima adicionou Equipe: Departamento Comercial Unidade Regional ${i / 100}`,
        );
      }
    } else if (platform === 'android' || platform === 'android-colon') {
      out.push(`${date} ${time} - ${author}: ${body}`);
      if (i % 5000 === 0) out.push(`${date} ${time} - ${author} saiu`);
      // Item 8 do ciclo 3: mil eventos citando um nome com ": " (o mesmo nome repetido).
      if (platform === 'android-colon' && i % 100 === 0)
        out.push(`${date} ${time} - Ana Lima adicionou Equipe: Vendas`);
    } else {
      const content = body.startsWith('<') ? `${LRM}imagem ocultada` : body;
      out.push(`[${date}, ${time}:${pad(d.getUTCSeconds())}] ${author}: ${content}`);
    }
  }
  return out.join('\n');
}

type Variant = 'android' | 'ios' | 'android-12h' | 'ios-lrm' | 'android-colon' | 'android-prefix';

/**
 * Meta: 100 mil mensagens em < 1 s (medido e informado no log). O teste usa o MELHOR de 3 execuções e um
 * limite de 2 s para não ficar instável numa máquina de CI ocupada (P5).
 */
describe('desempenho', () => {
  it.each(['android', 'ios', 'android-12h', 'ios-lrm', 'android-colon', 'android-prefix'] as const)(
    '100 mil mensagens (%s): meta de 1 s, limite de 2 s no teste',
    (platform) => {
      const text = generate(100_000, platform);
      parseChat(text.slice(0, 2_000_000)); // aquecimento (JIT)
      let best = Infinity;
      let messages = 0;
      let participants = 0;
      for (let r = 0; r < 3; r++) {
        const t0 = performance.now();
        const chat = parseChat(text);
        best = Math.min(best, performance.now() - t0);
        messages = chat.messages.length;
        participants = chat.participants.length;
      }
      console.info(`[desempenho] ${platform}: melhor de 3 = ${best.toFixed(0)} ms (meta 1000 ms)`);
      expect(messages).toBe(100_000);
      expect(participants).toBe(platform === 'android-prefix' ? 2 : NAMES.length);
      expect(best).toBeLessThan(2000);
    },
    30_000,
  );
});
