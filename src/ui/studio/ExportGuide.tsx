import { useId, useState } from 'react';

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
      'Volte aqui, toque em “Escolher conversa” e escolha o .zip salvo. Não precisa descompactar.',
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
      'Volte aqui, toque em “Escolher conversa” e escolha o arquivo .txt (ou .zip).',
    ],
    tip: 'Os nomes dos menus mudam um pouco entre versões do WhatsApp, mas “Exportar conversa” fica sempre por perto.',
  },
];

/** Id do título do guia: o link "Veja como exportar", perto do seletor, leva até aqui. */
export const EXPORT_GUIDE_HEADING_ID = 'como-exportar';

/**
 * Guia "como exportar a conversa". A pessoa escolhe o próprio celular antes de ver os passos (nada vem
 * escolhido por ela); dá para trocar a qualquer momento.
 */
export function ExportGuide() {
  const baseId = useId();
  const [active, setActive] = useState<Platform | null>(null);
  const platform = PLATFORMS.find((p) => p.id === active);

  return (
    <section className="guide" aria-labelledby={EXPORT_GUIDE_HEADING_ID}>
      <h2 id={EXPORT_GUIDE_HEADING_ID} tabIndex={-1}>
        Como exportar a conversa
      </h2>
      <p id={`${baseId}-question`} className="guide-question">
        Qual é o seu celular?
      </p>
      <div className="guide-tabs" role="group" aria-labelledby={`${baseId}-question`}>
        {PLATFORMS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={active === p.id}
            aria-controls={`${baseId}-steps`}
            className="guide-tab"
            onClick={() => setActive(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div id={`${baseId}-steps`} aria-live="polite">
        {platform && (
          <div className="guide-panel" aria-label={`Passo a passo no ${platform.label}`} role="region">
            <ol className="guide-steps">
              {platform.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="guide-tip">{platform.tip}</p>
          </div>
        )}
      </div>
    </section>
  );
}
