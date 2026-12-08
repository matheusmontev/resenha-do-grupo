import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Studio } from './Studio.tsx';
import { checkFile } from './validateFile.ts';

const handlers = () => ({ onFile: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn() });
const fileInput = () => screen.getByLabelText('Escolher o arquivo da conversa');
const zone = () => screen.getByText(/Solte aqui o arquivo da conversa|Pode soltar!/).closest('label')!;

describe('ciclo 2: foco volta ao seletor (item 5)', () => {
  it.each(['processing', 'error'] as const)(
    'de %s para idle, o foco vai para o seletor de arquivo',
    (from) => {
      const h = handlers();
      const { rerender } = render(<Studio status={from} progress={30} error="x" {...h} />);
      rerender(<Studio status="idle" progress={0} {...h} />);
      expect(fileInput()).toHaveFocus();
    },
  );

  it('montar já em idle não rouba o foco da página', () => {
    render(<Studio status="idle" progress={0} {...handlers()} />);
    expect(fileInput()).not.toHaveFocus();
  });
});

describe('ciclo 2: arrastar e soltar sem arquivo, pasta e tamanho inválido (item 8)', () => {
  it('soltar algo que não é arquivo avisa com role="alert"', () => {
    const h = handlers();
    render(<Studio status="idle" progress={0} {...h} />);
    fireEvent.dragOver(zone(), { dataTransfer: { files: [], dropEffect: 'none' } });
    fireEvent.drop(zone(), { dataTransfer: { files: [], items: [] } });
    expect(h.onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Isso não é um arquivo');
  });

  it('fechar o seletor sem escolher nada não mostra erro', () => {
    render(<Studio status="idle" progress={0} {...handlers()} />);
    fireEvent.change(fileInput(), { target: { files: [] } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('pasta com nome de .zip é recusada', () => {
    const h = handlers();
    render(<Studio status="idle" progress={0} {...h} />);
    const folder = new File(['x'], 'conversa.zip');
    Object.defineProperty(folder, 'size', { value: 4096 });
    fireEvent.drop(zone(), {
      dataTransfer: {
        files: [folder],
        items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true }) }],
      },
    });
    expect(h.onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Isso é uma pasta');
  });

  it('arquivo solto normal (item com isDirectory false) passa', () => {
    const h = handlers();
    render(<Studio status="idle" progress={0} {...h} />);
    const file = new File(['conteúdo'], 'conversa.txt');
    fireEvent.drop(zone(), {
      dataTransfer: {
        files: [file],
        items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: false }) }],
      },
    });
    expect(h.onFile).toHaveBeenCalledWith(file);
  });

  it.each([Number.NaN, -10, Number.POSITIVE_INFINITY])('checkFile recusa tamanho %s', (size) => {
    expect(checkFile({ name: 'a.txt', size }).ok).toBe(false);
  });
});
