import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { reportGrupo } from '../../mocks/index.ts';
import { InsightPdfButton } from './InsightPdfButton.tsx';
import { TrophiesSection } from './sections/TrophiesSection.tsx';

describe('botões de PDF dos insights', () => {
  it('há um "Baixar PDF" por troféu e um para todos', () => {
    render(<TrophiesSection report={reportGrupo} />);
    fireEvent.click(screen.getByRole('button', { name: /Ver todos os troféus/ }));
    expect(screen.getAllByRole('button', { name: /Baixar PDF/ })).toHaveLength(reportGrupo.trophies.length);
    expect(screen.getByRole('button', { name: 'Baixar todos os insights (PDF)' })).toBeInTheDocument();
  });

  it('mostra o erro quando o navegador não consegue desenhar o card', async () => {
    // jsdom não tem canvas: o botão precisa avisar em vez de falhar em silêncio.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    render(<InsightPdfButton report={reportGrupo} index={0} label="Tagarela Oficial" />);
    fireEvent.click(screen.getByRole('button', { name: /Baixar PDF: Tagarela Oficial/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para gerar o PDF neste navegador.');
    await waitFor(() => expect(screen.getByRole('button')).not.toBeDisabled());
    vi.restoreAllMocks();
  });
});
