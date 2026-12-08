import { Link } from '../router/Link.tsx';
import { InfoPage } from './InfoPage.tsx';

/** `/termos`: regras de uso, em linguagem direta. */
export function TermsPage() {
  return (
    <InfoPage
      title="Termos de uso"
      lead="As regras são poucas e cabem numa tela. Usando a Resenha do Grupo, você concorda com elas."
      updated="8 de dezembro de 2026"
    >
      <section aria-labelledby="terms-what">
        <h2 id="terms-what">O que é o serviço</h2>
        <p>
          A Resenha do Grupo é um projeto independente e gratuito que lê uma conversa exportada do WhatsApp e
          monta uma retrospectiva divertida. Não tem ligação com o WhatsApp, com a Meta nem com qualquer outra
          empresa.
        </p>
      </section>

      <section aria-labelledby="terms-yours">
        <h2 id="terms-yours">A conversa é sua (e das outras pessoas dela)</h2>
        <ul>
          <li>Use só conversas de que você participa ou que tem permissão para analisar.</li>
          <li>
            Uma resenha mostra nomes e números de outras pessoas. Antes de espalhar um link ou card, combine
            com a turma.
          </li>
          <li>Não use a resenha para expor, perseguir ou constranger ninguém.</li>
        </ul>
      </section>

      <section aria-labelledby="terms-fun">
        <h2 id="terms-fun">É brincadeira, não perícia</h2>
        <p>
          Troféus, perfis e frases são escolhidos por regras automáticas a partir das contagens. Eles servem
          para dar risada e podem errar, simplificar ou exagerar. Nada ali é diagnóstico, prova ou avaliação
          de ninguém. As contagens dependem do que o WhatsApp coloca na exportação, que pode vir incompleta.
        </p>
      </section>

      <section aria-labelledby="terms-warranty">
        <h2 id="terms-warranty">Sem garantia</h2>
        <p>
          O serviço é oferecido como está, sem garantia de funcionamento contínuo, de compatibilidade com todo
          formato de exportação ou de que os números estejam sempre certos. Podemos mudar ou encerrar o site a
          qualquer momento.
        </p>
      </section>

      <section aria-labelledby="terms-privacy">
        <h2 id="terms-privacy">Privacidade</h2>
        <p>
          Como os dados são tratados está explicado na página de <Link to="/privacidade">privacidade</Link>.
          Em uma frase: a conversa é processada no seu aparelho e não é enviada para nós.
        </p>
      </section>
    </InfoPage>
  );
}
