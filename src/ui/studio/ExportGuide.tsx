import { useId, useRef, useState, type KeyboardEvent } from 'react';

type Platform = 'iphone' | 'android';

const PLATFORMS: { id: Platform; label: string; steps: string[]; tip: string }[] = [
  {
    id: 'iphone',
    label: 'iPhone',
    steps: [
      'Abra no WhatsApp a conversa ou o grupo que vai virar resenha.',
      'Toque no nome do contato ou do grupo, lá no topo da tela.',
      'Role até o fim da página e toque em “Exportar conversa”.',
      'Escolha “Sem mídia”. O arquivo fica leve e tem tudo de que a Resenha precisa.',
      'Na janela de compartilhar, toque em “Salvar em Arquivos” e guarde o .zip.',
      'Volte aqui, toque na área do Estúdio e escolha o .zip salvo. Não precisa descompactar.',
    ],
    tip: 'Dá para fazer tudo no próprio celular: salve em Arquivos e abra este site no Safari.',
  },
  {
    id: 'android',
    label: 'Android',
    steps: [
      'Abra no WhatsApp a conversa ou o grupo que vai virar resenha.',
      'Toque nos três pontinhos (⋮) no canto de cima.',
      'Toque em “Mais” e depois em “Exportar conversa”.',
      'Escolha “Sem mídia”.',
      'Escolha onde guardar: Google Drive, Arquivos ou um e-mail para você mesmo.',
      'Volte aqui, toque na área do Estúdio e escolha o arquivo .txt (ou .zip).',
    ],
    tip: 'Os nomes dos menus mudam um pouco entre versões do WhatsApp, mas “Exportar conversa” fica sempre por perto.',
  },
];

/** Guia "como exportar a conversa", em abas acessíveis (setas, Home e End trocam de aba). */
export function ExportGuide() {
  const baseId = useId();
  const [active, setActive] = useState<Platform>('iphone');
  const tabRefs = useRef<Record<Platform, HTMLButtonElement | null>>({ iphone: null, android: null });

  function focusTab(index: number) {
    const platform = PLATFORMS[(index + PLATFORMS.length) % PLATFORMS.length]!;
    setActive(platform.id);
    tabRefs.current[platform.id]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowRight') focusTab(index + 1);
    else if (event.key === 'ArrowLeft') focusTab(index - 1);
    else if (event.key === 'Home') focusTab(0);
    else if (event.key === 'End') focusTab(PLATFORMS.length - 1);
    else return;
    event.preventDefault();
  }

  return (
    <section className="guide" aria-labelledby={`${baseId}-title`}>
      <h2 id={`${baseId}-title`}>Como exportar a conversa</h2>
      <div className="guide-tabs" role="tablist" aria-label="Celular">
        {PLATFORMS.map((p, index) => (
          <button
            key={p.id}
            ref={(el) => {
              tabRefs.current[p.id] = el;
            }}
            id={`${baseId}-tab-${p.id}`}
            type="button"
            role="tab"
            aria-selected={active === p.id}
            aria-controls={`${baseId}-panel-${p.id}`}
            tabIndex={active === p.id ? 0 : -1}
            className="guide-tab"
            onClick={() => setActive(p.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {PLATFORMS.map((p) => (
        <div
          key={p.id}
          id={`${baseId}-panel-${p.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${p.id}`}
          hidden={active !== p.id}
          tabIndex={0}
          className="guide-panel"
        >
          <ol className="guide-steps">
            {p.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="guide-tip">{p.tip}</p>
        </div>
      ))}
    </section>
  );
}
