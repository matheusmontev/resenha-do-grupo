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

describe('story.css — ciclo 2', () => {
  const css = readFileSync(new URL('./story.css', import.meta.url), 'utf8');
  const block = (selector: string) => {
    const start = css.indexOf(`\n${selector} {`);
    return start < 0 ? '' : css.slice(start, css.indexOf('}', start));
  };

  it('as ações quebram linha em vez de sair do quadro (paisagem 667 × 375)', () => {
    expect(block('.story-actions')).toMatch(/flex-wrap:\s*wrap/);
  });

  it('em paisagem baixa o quadro ganha largura própria, não 9:16 da altura', () => {
    const start = css.indexOf('@media (orientation: landscape) and (max-height: 40rem)');
    expect(start).toBeGreaterThan(-1);
    expect(css.slice(start, start + 400)).toMatch(/width:\s*min\(100vw,\s*36rem\)/);
  });

  it('o valor e o detalhe das linhas quebram linha (nada de reticências escondendo métricas)', () => {
    for (const selector of ['.story-row-value', '.story-row-detail']) {
      const rule = block(selector);
      expect(rule).not.toBe('');
      expect(rule).not.toMatch(/nowrap|ellipsis/);
    }
  });
});
