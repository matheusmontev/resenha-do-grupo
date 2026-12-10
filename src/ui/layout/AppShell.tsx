import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from '../router/Link.tsx';
import { useLocation } from '../router/router.ts';
import './layout.css';

/**
 * Moldura de todas as páginas: link "pular para o conteúdo", cabeçalho, `<main>` e rodapé.
 * Ao trocar de página, rola para o topo e leva o foco para o `<main>` (leitores de tela anunciam a página nova).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="shell">
      {/* Não muda o `#` da URL: em `/r#…` (Tarefa 8) o fragmento guarda o relatório. */}
      <a
        className="skip-link"
        href="#conteudo"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Pular para o conteúdo
      </a>
      <header className="site-header">
        <Link to="/" className="brand" aria-label="Resenha do Grupo, página inicial">
          <img className="brand-logo" src="/favicon.svg" alt="" width="36" height="36" />
          <span className="brand-name" translate="no">
            Resenha do Grupo
          </span>
        </Link>
        <nav aria-label="Principal" className="site-nav">
          <Link to="/exemplo" aria-current={pathname.startsWith('/exemplo') ? 'page' : undefined}>
            Exemplo
          </Link>
          <Link to="/estudio" className="nav-cta" aria-current={pathname === '/estudio' ? 'page' : undefined}>
            Criar resenha
          </Link>
        </nav>
      </header>
      <main id="conteudo" ref={mainRef} tabIndex={-1} className="site-main">
        {children}
      </main>
      <footer className="site-footer">
        <p>
          <strong>Resenha do Grupo</strong> lê a conversa aqui no seu aparelho. Nenhuma mensagem é enviada
          para servidor nenhum.
        </p>
        <nav aria-label="Institucional" className="site-footer-nav">
          <Link to="/privacidade" aria-current={pathname === '/privacidade' ? 'page' : undefined}>
            Privacidade
          </Link>
          <Link to="/termos" aria-current={pathname === '/termos' ? 'page' : undefined}>
            Termos de uso
          </Link>
          <Link to="/faq" aria-current={pathname === '/faq' ? 'page' : undefined}>
            Perguntas frequentes
          </Link>
        </nav>
        <p className="site-footer-note">Projeto independente, sem ligação com o WhatsApp ou a Meta.</p>
      </footer>
    </div>
  );
}
