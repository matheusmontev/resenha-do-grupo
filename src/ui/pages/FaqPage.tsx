import { InfoPage } from './InfoPage.tsx';

const FAQ_ITEMS: readonly { q: string; a: string }[] = [
  {
    q: 'Minha conversa é enviada para algum lugar?',
    a: 'Não. O arquivo é lido e processado pelo navegador, no seu aparelho. Não existe servidor recebendo conversas, nem banco de dados, nem login.',
  },
  {
    q: 'Como exporto a conversa do WhatsApp?',
    a: 'Abra o grupo ou a conversa, toque no nome (ou nos três pontinhos), escolha “Exportar conversa” e depois “Sem mídia”. O Android costuma gerar um .txt e o iPhone, um .zip. Os dois servem.',
  },
  {
    q: 'Por que “Sem mídia”?',
    a: 'Fotos, vídeos e áudios não entram na resenha, só deixam o arquivo gigante. Sem mídia a exportação fica leve e a leitura leva segundos.',
  },
  {
    q: 'Dá para mandar direto do WhatsApp, sem baixar o arquivo?',
    a: 'Ainda não. Receber o arquivo pelo botão “Compartilhar” do Android exigiria que ele passasse pela internet em algumas situações, e aqui a conversa não sai do aparelho. Exporte, salve o arquivo e escolha-o em “Criar resenha”: dá na mesma e leva segundos.',
  },
  {
    q: 'O que vai no link da resenha?',
    a: 'Só números, nomes, emojis e o título da conversa. Nada do texto das mensagens, nem as palavras mais usadas. Mesmo assim, quem abrir o link vê os nomes da turma.',
  },
  {
    q: 'E os cards?',
    a: 'São imagens PNG geradas no seu aparelho, prontas para mandar no grupo ou postar. Você escolhe para onde vão.',
  },
  {
    q: 'Funciona sem internet?',
    a: 'Depois da primeira visita, sim: o app guarda os próprios arquivos no navegador e abre offline. A conversa nunca precisou de internet para ser lida.',
  },
  {
    q: 'Funciona com conversa a dois?',
    a: 'Funciona. Com duas pessoas, o pódio dá lugar a um frente a frente: quem puxa assunto, quem responde mais rápido, quem some.',
  },
  {
    q: 'Os números estão errados para alguém. Por quê?',
    a: 'A resenha conta o que veio na exportação. Mensagens apagadas, pessoas que trocaram de número ou de nome e limites do próprio WhatsApp mudam o resultado. E os troféus são brincadeira: regras automáticas, não um julgamento.',
  },
  {
    q: 'Quanto custa?',
    a: 'Nada. Sem cadastro, sem assinatura e sem anúncio.',
  },
];

/** `/faq`: perguntas frequentes. */
export function FaqPage() {
  return (
    <InfoPage
      title="Perguntas frequentes"
      lead="Tudo o que costumam perguntar antes de jogar a conversa do grupo aqui."
    >
      <div className="faq">
        {FAQ_ITEMS.map((item) => (
          <details key={item.q} className="faq-item">
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </InfoPage>
  );
}
