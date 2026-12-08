import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** O jsdom não aplica CSS: confere a regra do palco direto no arquivo (achado do ciclo 1, tela 375 × 667). */
describe('story.css', () => {
  const css = readFileSync(new URL('./story.css', import.meta.url), 'utf8');
  const rule = (selector: string) => {
    // Bloco exato do seletor (sem pegar `.story-screen--animate` etc.).
    const start = css.indexOf(`\n${selector} {`);
    if (start < 0) return '';
    return css.slice(start, css.indexOf('}', start));
  };

  it('o palco rola na vertical quando o conteúdo não cabe (nada fica escondido no celular)', () => {
    const stage = rule('.story-stage');
    expect(stage).toMatch(/overflow-y:\s*auto/);
    expect(stage).not.toMatch(/overflow:\s*hidden/);
  });

  it('a tela não força altura fixa (o conteúdo cresce e o palco rola)', () => {
    expect(rule('.story-screen')).not.toMatch(/(^|[^-])height:\s*100%/);
  });
});
