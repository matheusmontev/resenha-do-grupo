import { useRef, useState } from 'react';
import type { Report } from '../../core/types.ts';
import { StoryViewer } from './StoryViewer.tsx';

/** Botão "Ver em modo story": abre o `StoryViewer` em tela cheia e devolve o foco ao fechar. */
export function StoryButton({
  report,
  className = 'btn btn-accent btn-big',
}: {
  report: Report;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={buttonRef} type="button" className={className} onClick={() => setOpen(true)}>
        <span aria-hidden="true">📱</span> Ver em modo story
      </button>
      {open && (
        <StoryViewer
          report={report}
          onClose={() => {
            setOpen(false);
            buttonRef.current?.focus();
          }}
        />
      )}
    </>
  );
}
