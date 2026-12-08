import { Link } from '../router/Link.tsx';

/** Tela de erro da página inteira (usada pelo `ErrorBoundary` do `App`). */
export function PageError() {
  return (
    <section className="page-error" role="alert" aria-labelledby="page-error-title">
      <h1 id="page-error-title">Algo travou por aqui</h1>
      <p>
        Esta página encontrou um dado que não soube mostrar. Nada foi enviado para lugar nenhum: sua conversa
        continua só no seu aparelho.
      </p>
      <div className="page-error-actions">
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
