import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_HEIGHT, CARD_WIDTH, cardTexts, STORY_SCREEN_IDS } from '../../core/share/image.ts';
import { createRecordingContext, type RecordingContext } from '../../core/share/testingContext.ts';
import type { Report } from '../../core/types.ts';
import { reportDupla, reportGrupo } from '../../mocks/index.ts';
import { ExamplePage } from '../pages/ExamplePage.tsx';
import { ReportPage } from '../pages/ReportPage.tsx';
import { bigGroup, cloneReport } from '../testing/reports.ts';
import { buildStoryCards } from './cards.ts';
import { renderCardPng, shareOrDownload } from './renderCard.ts';
import { StoryButton } from './StoryButton.tsx';
import { StoryViewer } from './StoryViewer.tsx';

/** Canvas falso: o jsdom não desenha. Grava o tamanho de cada canvas e as chamadas do contexto. */
let contexts: RecordingContext[];
let canvases: HTMLCanvasElement[];

beforeEach(() => {
  contexts = [];
  canvases = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvases.push(this);
    const ctx = createRecordingContext();
    contexts.push(ctx);
    return ctx as unknown as CanvasRenderingContext2D;
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
    type?: string,
  ) {
    callback(new Blob([`png ${this.width}x${this.height}`], { type: type ?? 'image/png' }));
  });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:card') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
});

function openStory(report: Report = reportGrupo) {
  render(<StoryButton report={report} />);
  fireEvent.click(screen.getByRole('button', { name: /ver em modo story/i }));
  return screen.getByRole('dialog');
}

function progress() {
  return screen.getByRole('progressbar', { name: 'Progresso do story' });
}

function currentScreen(dialog: HTMLElement): string | null {
  return dialog.querySelector('[data-screen]')?.getAttribute('data-screen') ?? null;
}

describe('StoryViewer — navegação', () => {
  it('abre na capa com a barra de progresso e passa pelas 6 telas na ordem', () => {
    const dialog = openStory();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(reportGrupo.stats.title!);
    expect(progress()).toHaveAttribute('aria-valuenow', '1');
    expect(progress()).toHaveAttribute('aria-valuemax', '6');

    const seen = [currentScreen(dialog)];
    for (let i = 1; i < 6; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Próxima tela' }));
      seen.push(currentScreen(dialog));
    }
    expect(seen).toEqual([...STORY_SCREEN_IDS]);
    expect(progress()).toHaveAttribute('aria-valuenow', '6');
    expect(screen.getByRole('button', { name: 'Próxima tela' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Tela anterior' }));
    expect(currentScreen(dialog)).toBe('perfis');
  });

  it('toque na metade direita avança e na metade esquerda volta', () => {
    const dialog = openStory();
    const stage = screen.getByTestId('story-stage');
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 700 }),
    );
    fireEvent.click(stage, { clientX: 300 });
    fireEvent.click(stage, { clientX: 390 });
    expect(currentScreen(dialog)).toBe('trofeus');
    fireEvent.click(stage, { clientX: 20 });
    expect(currentScreen(dialog)).toBe('podio');
    // Na capa, voltar não sai do lugar.
    fireEvent.click(stage, { clientX: 20 });
    fireEvent.click(stage, { clientX: 20 });
    expect(currentScreen(dialog)).toBe('capa');
    expect(screen.getByRole('button', { name: 'Tela anterior' })).toBeDisabled();
  });

  it('setas do teclado navegam e Esc fecha, devolvendo o foco ao botão', () => {
    const dialog = openStory();
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(currentScreen(dialog)).toBe('trofeus');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(currentScreen(dialog)).toBe('podio');
    expect(dialog.querySelector('.story-count')).toHaveTextContent('2/6');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ver em modo story/i })).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('Tab fica preso dentro do story', () => {
    openStory();
    const close = screen.getByRole('button', { name: 'Fechar o story' });
    const last = screen.getByRole('button', { name: 'Próxima tela' });
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
  });

  it('na última tela oferece "Ver de novo" (volta à capa) e "Fechar"', () => {
    const onClose = vi.fn();
    render(<StoryViewer report={reportGrupo} onClose={onClose} initialIndex={5} />);
    const dialog = screen.getByRole('dialog');
    expect(currentScreen(dialog)).toBe('encerramento');
    fireEvent.click(screen.getByRole('button', { name: 'Ver de novo' }));
    expect(currentScreen(dialog)).toBe('capa');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o story' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('funciona para conversa a dois: "Frente a frente" no lugar do pódio', () => {
    const dialog = openStory(reportDupla);
    expect(within(dialog).getByText('Retrospectiva da conversa a dois')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(within(dialog).getByText('Frente a frente')).toBeInTheDocument();
    for (const person of reportDupla.stats.people) {
      expect(within(dialog).getByText(person.name)).toBeInTheDocument();
    }
  });
});

describe('StoryViewer — prefers-reduced-motion', () => {
  function stubMatchMedia(reduce: boolean) {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: reduce && query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  }

  it('com movimento reduzido, a tela não anima', () => {
    stubMatchMedia(true);
    const dialog = openStory();
    expect(dialog).toHaveAttribute('data-reduced-motion', 'true');
    expect(dialog.querySelector('.story-screen--animate')).toBeNull();
  });

  it('sem a preferência, a tela entra com animação curta', () => {
    stubMatchMedia(false);
    const dialog = openStory();
    expect(dialog).toHaveAttribute('data-reduced-motion', 'false');
    expect(dialog.querySelector('.story-screen--animate')).not.toBeNull();
  });
});

describe('card PNG', () => {
  it('gera PNG de 1080 × 1920, desenhado depois de esperar as fontes', async () => {
    const order: string[] = [];
    const fonts = {
      load: vi.fn(async () => {
        order.push('load');
        return [];
      }),
      ready: Promise.resolve().then(() => order.push('ready')),
    };
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    const getContext = HTMLCanvasElement.prototype.getContext as unknown as ReturnType<typeof vi.fn>;
    getContext.mockImplementationOnce(function (this: HTMLCanvasElement) {
      order.push('draw');
      canvases.push(this);
      const ctx = createRecordingContext();
      contexts.push(ctx);
      return ctx;
    });
    try {
      const card = buildStoryCards(reportGrupo)[0]!;
      const blob = await renderCardPng(card, { index: 0, total: 6 });
      expect(blob.type).toBe('image/png');
      expect(canvases).toHaveLength(1);
      expect(canvases[0]!.width).toBe(CARD_WIDTH);
      expect(canvases[0]!.height).toBe(CARD_HEIGHT);
      expect([CARD_WIDTH, CARD_HEIGHT]).toEqual([1080, 1920]);
      expect(fonts.load).toHaveBeenCalledWith(expect.stringMatching(/^900 /));
      expect(order.indexOf('draw')).toBeGreaterThan(order.indexOf('ready'));
      expect(contexts[0]!.texts.map((t) => t.text).join(' ')).toContain('Churrasco de');
    } finally {
      Reflect.deleteProperty(document, 'fonts');
    }
  });

  it('erro claro quando o navegador não tem canvas 2D', async () => {
    (HTMLCanvasElement.prototype.getContext as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(null);
    await expect(renderCardPng(buildStoryCards(reportGrupo)[0]!)).rejects.toThrow(/não conseguiu desenhar/);
  });
});

describe('card sem palavras da conversa', () => {
  /** Relatório com palavras e destaques "secretos": nenhum deles pode chegar ao story nem ao PNG. */
  function withSecrets(base: Report): { report: Report; secrets: string[] } {
    const report = cloneReport(base);
    const secrets: string[] = [];
    const secret = () => {
      const word = `segredo${secrets.length}xyz`;
      secrets.push(word);
      return word;
    };
    report.stats.topWords = [{ key: secret(), count: 99 }];
    for (const p of report.stats.people) p.topWords = [{ key: secret(), count: 9 }];
    for (const profile of report.profiles) {
      profile.highlights = [{ label: 'Palavra favorita', value: secret() }];
      profile.archetype = { ...profile.archetype, description: secret() };
    }
    for (const trophy of report.trophies) trophy.phrase = secret();
    return { report, secrets };
  }

  for (const [label, base] of [
    ['grupo', reportGrupo],
    ['dupla', reportDupla],
    ['grupo de 50 pessoas', bigGroup(reportGrupo, 50)],
  ] as const) {
    it(`${label}: nem as telas nem os PNGs levam topWords, destaques, frases ou descrições`, async () => {
      const { report, secrets } = withSecrets(base);
      const cards = buildStoryCards(report);
      expect(cards.map((c) => c.id)).toEqual([...STORY_SCREEN_IDS]);
      const texts = cards.flatMap(cardTexts).join('\n');
      for (const word of secrets) expect(texts).not.toContain(word);

      for (const [i, card] of cards.entries()) await renderCardPng(card, { index: i, total: cards.length });
      const drawn = contexts.flatMap((ctx) => ctx.texts.map((t) => t.text)).join('\n');
      for (const word of secrets) expect(drawn).not.toContain(word);
      // Todas as linhas de cada tela cabem no card (nada cortado para "+N" pelo desenho).
      expect(drawn).not.toMatch(/na resenha completa/);
      expect(drawn).toContain(report.stats.people[0]!.name.slice(0, 10));

      const dialog = openStory(report);
      for (let i = 0; i < 6; i++) {
        for (const word of secrets) expect(dialog.textContent).not.toContain(word);
        fireEvent.keyDown(document, { key: 'ArrowRight' });
      }
    });
  }
});

describe('compartilhar', () => {
  it('sem Web Share com arquivos, baixa o PNG com nome amigável', async () => {
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this);
    });
    openStory();
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar card' }));
    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(clicks[0]!.download).toBe('resenha-churrasco-de-domingo-1-capa.png');
    expect(clicks[0]!.href).toBe('blob:card');
    expect(await screen.findByRole('status')).toHaveTextContent(/não compartilha arquivos.*baixado/);
    expect(clicks[0]!.isConnected).toBe(false);
  });

  it('"Baixar PNG" baixa o card da tela atual', async () => {
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this);
    });
    openStory();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Baixar PNG' }));
    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(clicks[0]!.download).toBe(`resenha-churrasco-de-domingo-2-podio.png`);
    expect(screen.getByRole('status')).toHaveTextContent(
      `Card baixado: resenha-churrasco-de-domingo-2-podio.png`,
    );
  });

  it('com suporte, usa navigator.share com o arquivo PNG (sem baixar)', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const canShare = vi.fn((data?: ShareData) => Boolean(data?.files?.length));
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    openStory();
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar card' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const file = share.mock.calls[0]![0].files![0]!;
    expect(file.name).toBe(`resenha-churrasco-de-domingo-1-capa.png`);
    expect(file.type).toBe('image/png');
    expect(canShare).toHaveBeenCalledWith(expect.objectContaining({ files: [file] }));
    expect(await screen.findByText('Card compartilhado.')).toBeInTheDocument();
    expect(click).not.toHaveBeenCalled();
  });

  it('cancelar a janela de compartilhar não baixa nada; outro erro cai para o download', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const nav = {
      canShare: () => true,
      share: vi.fn().mockRejectedValueOnce(new DOMException('cancelado', 'AbortError')),
    } as unknown as Navigator;
    await expect(shareOrDownload(blob, 'a.png', 'Resenha', nav)).resolves.toBe('cancelled');
    expect(click).not.toHaveBeenCalled();

    (nav.share as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new DOMException('sem gesto', 'NotAllowedError'),
    );
    await expect(shareOrDownload(blob, 'a.png', 'Resenha', nav)).resolves.toBe('share_failed');
    expect(click).toHaveBeenCalledTimes(1);

    const throwing = {
      canShare: () => {
        throw new TypeError('antigo');
      },
      share: vi.fn(),
    } as unknown as Navigator;
    await expect(shareOrDownload(blob, 'a.png', 'Resenha', throwing)).resolves.toBe('downloaded');
    expect(throwing.share).not.toHaveBeenCalled();
  });

  it('falha ao gerar o card aparece na tela e permite tentar de novo', async () => {
    (HTMLCanvasElement.prototype.getContext as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(null);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    openStory();
    fireEvent.click(screen.getByRole('button', { name: 'Baixar PNG' }));
    expect(await screen.findByText(/Não deu para gerar o card/)).toBeInTheDocument();
    expect(click).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Baixar PNG' }));
    });
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  });
});

describe('onde o story abre', () => {
  it('no /relatorio com resenha, no exemplo de grupo e no de dupla', () => {
    const { unmount } = render(<ReportPage report={reportGrupo} />);
    fireEvent.click(screen.getByRole('button', { name: /ver em modo story/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    unmount();
    for (const [variant, report] of [
      ['grupo', reportGrupo],
      ['dupla', reportDupla],
    ] as const) {
      const view = render(<ExamplePage variant={variant} report={report} />);
      expect(screen.getByRole('button', { name: /ver em modo story/i })).toBeInTheDocument();
      view.unmount();
    }
  });

  it('sem resenha em memória, /relatorio não mostra o botão', () => {
    render(<ReportPage report={null} />);
    expect(screen.queryByRole('button', { name: /ver em modo story/i })).not.toBeInTheDocument();
  });
});

describe('ciclo 1 — foco preso no story', () => {
  it('Shift+Tab logo depois de abrir vai para o último controle do story, não para a página de trás', () => {
    const dialog = openStory();
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Próxima tela' })).toHaveFocus();
  });

  it('Tab logo depois de abrir vai para o primeiro controle do story', () => {
    openStory();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Fechar o story' })).toHaveFocus();
  });

  it('quando o botão focado some ("Ver de novo"), o foco volta para dentro do story', () => {
    render(<StoryViewer report={reportGrupo} onClose={() => {}} initialIndex={5} />);
    const dialog = screen.getByRole('dialog');
    const again = screen.getByRole('button', { name: 'Ver de novo' });
    again.focus();
    fireEvent.click(again);
    expect(currentScreen(dialog)).toBe('capa');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe('ciclo 1 — palco rolável', () => {
  it('o palco é uma região que dá para focar e rolar pelo teclado', () => {
    openStory();
    const stage = screen.getByTestId('story-stage');
    expect(stage).toHaveAttribute('tabindex', '0');
    expect(stage).toHaveAccessibleName(/conteúdo da tela/i);
  });
});

describe('ciclo 1 — mensagens de compartilhar', () => {
  it('navegador recusa o compartilhamento: diz que falhou e que baixou (não que falta suporte)', async () => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(async () => {
        throw new DOMException('sem gesto', 'NotAllowedError');
      }),
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    openStory();
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar card' }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(/não deixou compartilhar/i);
    expect(status).toHaveTextContent('resenha-churrasco-de-domingo-1-capa.png');
    expect(status).not.toHaveTextContent(/não compartilha arquivos/);
  });

  it('toBlob sem imagem: mostra erro e não baixa nada', async () => {
    (HTMLCanvasElement.prototype.toBlob as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (callback: BlobCallback) => callback(null),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    openStory();
    fireEvent.click(screen.getByRole('button', { name: 'Baixar PNG' }));
    expect(await screen.findByText(/Não deu para gerar o card.*imagem do card/)).toBeInTheDocument();
    expect(click).not.toHaveBeenCalled();
  });
});

describe('ciclo 1 — nada cortado nos PNGs dos exemplos', () => {
  for (const [label, report] of [
    ['grupo', reportGrupo],
    ['dupla', reportDupla],
  ] as const) {
    it(`${label}: nenhum texto do card sai com reticências e o rodapé aparece inteiro`, async () => {
      const cards = buildStoryCards(report);
      for (const [i, card] of cards.entries()) await renderCardPng(card, { index: i, total: cards.length });
      const drawn = contexts.flatMap((ctx) => ctx.texts.map((t) => t.text));
      // "…" que já está no texto original (ex.: título "E os prêmios vão para…") não é corte.
      const originals = cards.flatMap(cardTexts).join('\n');
      expect(drawn.filter((t) => t.includes('…') && !originals.includes(t))).toEqual([]);
      expect(drawn).toContain('a conversa não saiu do aparelho');
    });
  }
});

describe('ciclo 2', () => {
  it('cada tela nova começa do topo, sem herdar a rolagem da anterior', () => {
    openStory();
    const stage = screen.getByTestId('story-stage');
    let top = 0;
    Object.defineProperty(stage, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (v: number) => {
        top = v;
      },
    });
    stage.scrollTop = 60;
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(stage.scrollTop).toBe(0);
    stage.scrollTop = 60;
    fireEvent.click(screen.getByRole('button', { name: 'Tela anterior' }));
    expect(stage.scrollTop).toBe(0);
  });

  it('baixar pelo teclado mantém o foco no botão enquanto o card é gerado', async () => {
    const pending: (() => void)[] = [];
    (HTMLCanvasElement.prototype.toBlob as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (callback: BlobCallback) => pending.push(() => callback(new Blob(['png'], { type: 'image/png' }))),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    openStory();
    const download = screen.getByRole('button', { name: 'Baixar PNG' });
    download.focus();
    fireEvent.click(download);
    // Ocupado, mas sem `disabled` (que tiraria o foco do botão no navegador).
    await waitFor(() => expect(download).toHaveAttribute('aria-disabled', 'true'));
    expect(download).not.toBeDisabled();
    expect(download).toHaveFocus();
    // Clique repetido enquanto gera não baixa duas vezes.
    fireEvent.click(download);
    await act(async () => {
      for (const resolve of pending.splice(0)) resolve();
    });
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(download).toHaveFocus();
    expect(download).toHaveAttribute('aria-disabled', 'false');
  });

  it('nome longo no troféu: a métrica fica num elemento próprio, inteira', () => {
    const report = cloneReport(reportGrupo);
    report.trophies[0]!.winner = 'Alexandria De Albuquerque e Vasconcelos';
    openStory(report);
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    const detail = screen.getByText(report.trophies[0]!.valueLabel, { selector: '.story-row-detail' });
    expect(detail).toHaveTextContent(report.trophies[0]!.valueLabel);
  });
});
