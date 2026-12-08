import { useDocumentTitle } from '../layout/useDocumentTitle.ts';
import { Link } from '../router/Link.tsx';
import './pages.css';

const STEPS = [
  {
    title: 'Exporte a conversa',
    text: 'No WhatsApp, abra o grupo ou a conversa, toque em “Exportar conversa” e escolha “Sem mídia”.',
  },
  {
    title: 'Entregue o arquivo no Estúdio',
    text: 'Solte o .txt ou o .zip aqui no site. A leitura acontece no próprio navegador, em segundos.',
  },
  {
    title: 'Veja a resenha e espalhe',
    text: 'Pódio, gráficos, troféus e um perfil para cada pessoa. Depois é só mandar para a turma.',
  },
];

const FAQ = [
  {
    q: 'Minha conversa vai para algum servidor?',
    a: 'Não. O arquivo é lido pelo navegador, no seu aparelho. A Resenha do Grupo não tem servidor que receba conversas, nem banco de dados, nem login.',
  },
  {
    q: 'Funciona com conversa a dois?',
    a: 'Funciona. Com duas pessoas a resenha muda de formato: sai o pódio e entra um frente a frente, com quem puxa assunto, quem dá bom dia e quem responde mais rápido.',
  },
  {
    q: 'Que arquivo eu preciso?',
    a: 'O que o WhatsApp gera em “Exportar conversa”: um .txt (comum no Android) ou um .zip (comum no iPhone). Exporte “Sem mídia”, que é mais leve.',
  },
  {
    q: 'Quanto custa?',
    a: 'Nada. Não tem cadastro, assinatura nem pegadinha.',
  },
  {
    q: 'O que aparece quando eu compartilho?',
    a: 'Os cards e o link levam números, nomes, emojis e o título da conversa. O texto das mensagens nunca entra no que você compartilha.',
  },
];

/** Página inicial: o que é, como funciona, privacidade, chamadas e FAQ. */
export function HomePage() {
  useDocumentTitle();
  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title" className="hero-title">
            Resenha do Grupo
          </h1>
          <p className="hero-tagline">
            Quem mais fala, quem some, quem manda áudio de 5 minutos. A conversa do WhatsApp vira
            retrospectiva, com pódio, gráficos, troféus e um perfil para cada pessoa.
          </p>
          <div className="hero-actions">
            <Link to="/estudio" className="btn btn-primary btn-big">
              Montar minha resenha
            </Link>
            <Link to="/exemplo" className="btn">
              Ver um exemplo
            </Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="bubble bubble-in">quem tá vivo nesse grupo?</div>
          <div className="bubble bubble-out">kkkkkkkk</div>
          <div className="hero-sticker hero-sticker-1">
            <span>🏆</span>
            <strong>12.480</strong>
            <small>mensagens da pessoa mais tagarela</small>
          </div>
          <div className="hero-sticker hero-sticker-2">
            <span>🦉</span>
            <strong>2h47</strong>
            <small>horário nobre da coruja</small>
          </div>
          <div className="bubble bubble-in bubble-late">alguém acordado?</div>
        </div>
      </section>

      <section className="privacy" aria-labelledby="privacy-title">
        <span className="privacy-lock" aria-hidden="true">
          🔒
        </span>
        <div>
          <h2 id="privacy-title">A conversa não sai do seu aparelho</h2>
          <p>
            Todo o cálculo roda aqui no navegador. Nenhuma mensagem é enviada, guardada ou lida por alguém:
            não existe servidor do outro lado esperando o seu arquivo. Fechou a aba, acabou.
          </p>
        </div>
      </section>

      <section className="how" aria-labelledby="how-title">
        <h2 id="how-title">Como funciona</h2>
        <ol className="steps">
          {STEPS.map((step) => (
            <li key={step.title} className="step sticker">
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
        <div className="how-actions">
          <Link to="/estudio" className="btn btn-accent">
            Ir para o Estúdio
          </Link>
          <Link to="/exemplo/dupla" className="btn btn-quiet">
            Ver o exemplo de conversa a dois
          </Link>
        </div>
      </section>

      <section className="faq" aria-labelledby="faq-title">
        <h2 id="faq-title">Perguntas rápidas</h2>
        {FAQ.map((item) => (
          <details key={item.q} className="faq-item">
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
