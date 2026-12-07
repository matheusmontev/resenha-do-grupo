import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { Link } from '../router/Link.tsx';
import './pages.css';

/** 404: qualquer caminho que não está na tabela de rotas de `App.tsx`. */
export function NotFoundPage() {
  useDocumentTitle('Página não encontrada');
  return (
    <section className="not-found" aria-labelledby="nf-title">
      <p className="not-found-code" aria-hidden="true">
        404
      </p>
      <h1 id="nf-title">Essa página saiu do grupo</h1>
      <p>O endereço não existe (ou nunca existiu). Acontece nas melhores famílias.</p>
      <div className="not-found-actions">
        <Link to="/" className="btn btn-primary">
          Voltar para o início
        </Link>
        <Link to="/estudio" className="btn">
          Ir para o Estúdio
        </Link>
      </div>
    </section>
  );
}
