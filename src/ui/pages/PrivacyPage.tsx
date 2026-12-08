import { Link } from '../router/Link.tsx';
import { InfoPage } from './InfoPage.tsx';

/** `/privacidade`: o que acontece (e o que não acontece) com a conversa. */
export function PrivacyPage() {
  return (
    <InfoPage
      title="Privacidade"
      lead="Resumo: a conversa é lida no seu aparelho e não vai para lugar nenhum. Abaixo, os detalhes, sem letra miúda."
      updated="8 de dezembro de 2026"
    >
      <section aria-labelledby="priv-local">
        <h2 id="priv-local">A conversa é processada no seu aparelho</h2>
        <p>
          Quando você entrega o arquivo exportado do WhatsApp (<code>.txt</code> ou <code>.zip</code>), ele é
          lido pelo próprio navegador, num processo separado da página (um <em>Web Worker</em>). Contagens,
          gráficos, troféus e perfis são calculados ali mesmo. A Resenha do Grupo não tem servidor que receba
          conversas, não tem banco de dados e não tem login.
        </p>
        <p>
          A resenha fica só na memória da aba. Recarregou ou fechou a página, ela some. Nada é gravado no
          armazenamento do navegador.
        </p>
      </section>

      <section aria-labelledby="priv-share">
        <h2 id="priv-share">O que vai junto quando você compartilha</h2>
        <ul>
          <li>
            <strong>Link da resenha:</strong> leva só números (contagens, horários, médias), os nomes como
            aparecem na conversa, emojis e o título do grupo. O texto das mensagens e as palavras mais usadas
            ficam de fora. Esses dados vão depois do <code>#</code> do endereço, parte que o navegador não
            envia ao servidor quando alguém abre o link.
          </li>
          <li>
            <strong>Cards:</strong> são imagens PNG montadas no seu aparelho. Você decide para onde mandar;
            nós não recebemos cópia.
          </li>
        </ul>
        <p>
          Atenção: quem recebe o link ou o card vê os nomes das pessoas da conversa. Pense nisso antes de
          compartilhar fora do grupo.
        </p>
      </section>

      <section aria-labelledby="priv-android">
        <h2 id="priv-android">Compartilhar direto do WhatsApp (Android)</h2>
        <p>
          Com o app instalado, dá para mandar a exportação pelo botão “Compartilhar” do Android. O arquivo é
          entregue ao próprio app, no aparelho: fica guardado por um instante no armazenamento do navegador,
          só até o Estúdio abrir, e é apagado assim que é lido.
        </p>
      </section>

      <section aria-labelledby="priv-site">
        <h2 id="priv-site">O que o site em si registra</h2>
        <p>
          O site é hospedado na Vercel. Como em qualquer site, a hospedagem recebe os dados técnicos de cada
          acesso às páginas (endereço IP, navegador, página pedida), sem o conteúdo da conversa. Não usamos
          cookies, ferramentas de análise, anúncios nem rastreadores, e todas as fontes, scripts e imagens são
          servidos pelo próprio site.
        </p>
        <p>
          Para funcionar sem internet, o app guarda uma cópia dos próprios arquivos (páginas, scripts e
          ícones) no navegador. Isso não inclui conversas.
        </p>
      </section>

      <section aria-labelledby="priv-control">
        <h2 id="priv-control">Você no controle</h2>
        <p>
          Para apagar tudo o que o app guardou no aparelho, limpe os dados do site nas configurações do
          navegador ou desinstale o app. Dúvidas? Veja as <Link to="/faq">perguntas frequentes</Link> e os{' '}
          <Link to="/termos">termos de uso</Link>.
        </p>
      </section>
    </InfoPage>
  );
}
