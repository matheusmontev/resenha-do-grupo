# Resenha do Grupo

Transforme uma conversa do WhatsApp em uma retrospectiva com pódio, gráficos, troféus e perfis por pessoa. Funciona para grupos e conversas a dois, com processamento **100% no navegador**, sem cadastro e sem enviar o arquivo para um servidor.

## Como usar

1. No WhatsApp, abra o grupo ou a conversa e escolha **Exportar conversa → Sem mídia**.
2. Salve o arquivo `.txt` ou `.zip` no aparelho.
3. Abra o **Estúdio** no app e selecione o arquivo.
4. Explore o relatório e o modo story. Salve cards em PNG ou copie o link da resenha para compartilhar.

Quer conhecer antes de importar uma conversa? As rotas `/exemplo` e `/exemplo/dupla` mostram relatórios com dados fictícios.

## O que o app faz

- Lê exportações do WhatsApp de Android e iPhone em `.txt` ou `.zip`.
- Calcula estatísticas de participação, atividade, respostas e silêncios.
- Gera troféus e perfis com regras automáticas e textos em português.
- Adapta o relatório para grupos ou para um frente a frente entre duas pessoas.
- Gera cards PNG de 1080 × 1920 no modo story.
- Compartilha estatísticas por link, com dados compactados no fragmento `#` da URL.
- Pode ser instalado como PWA e abrir offline após o carregamento inicial e o cache dos arquivos do app.

Os resultados dependem do conteúdo exportado: mensagens apagadas, mudanças de nome e limites do WhatsApp podem afetar as contagens. Os troféus são brincadeiras, não avaliações das pessoas. A análise exige pelo menos duas pessoas.

## Privacidade

O arquivo é processado no aparelho, em um Web Worker. A resenha fica na memória da aba; fechar ou recarregar a página descarta o relatório local. O cache offline guarda os arquivos do app, não as conversas.

O link compartilhável contém números, nomes, emojis e o título, **sem texto das mensagens nem palavras mais usadas**. Esses dados ficam depois do `#`, parte do endereço que o navegador não envia ao servidor na requisição. Quem recebe o link pode ver os dados compartilhados, inclusive nomes. Os cards também expõem o conteúdo visível na imagem.

Não há banco de dados, login, analytics ou recursos de CDN. A hospedagem pode registrar dados técnicos de acesso ao site, como IP e navegador, sem receber o arquivo da conversa.

## Desenvolvimento local

Requisitos: **Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`** e **npm 10+**.

```sh
git clone https://github.com/matheusmontev/resenha-do-grupo.git
cd resenha-do-grupo
npm ci
npm run dev
```

Abra o endereço exibido pelo Vite. Não é necessário configurar credenciais, banco de dados ou variáveis de ambiente para desenvolver.

### Comandos

| Comando                    | Finalidade                                    |
| -------------------------- | --------------------------------------------- |
| `npm run dev`              | Inicia o servidor de desenvolvimento          |
| `npm run build`            | Compila TypeScript e gera o site em `dist/`   |
| `npm run preview`          | Serve o build localmente                      |
| `npm test`                 | Executa os testes de núcleo e depois os de UI |
| `npm run test:core`        | Executa os testes sem DOM                     |
| `npm run test:ui`          | Executa os testes de componentes em jsdom     |
| `npm run test:watch`       | Executa testes em modo interativo             |
| `npm run lint`             | Verifica o código, sem tolerar avisos         |
| `npm run typecheck`        | Verifica os tipos                             |
| `npm run format:check`     | Confere a formatação                          |
| `npm run format`           | Aplica a formatação                           |
| `npm run gerar:identidade` | Gera os arquivos da identidade visual         |

Antes de abrir um PR, execute:

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

O CI executa essas verificações em pushes e pull requests. Para testar a PWA localmente, use o build e `npm run preview`: o service worker não é ativado no servidor de desenvolvimento.

## Estrutura e stack

Vite, React 19 e TypeScript em modo estrito. Testes com Vitest e Testing Library; qualidade com ESLint e Prettier; PWA com `vite-plugin-pwa` e Workbox.

```text
src/
  core/
    types.ts       Contratos compartilhados
    invariants.ts  Verificações de coerência dos relatórios
    parser/        Leitura de arquivos e interpretação das mensagens
    stats/         Cálculo das estatísticas
    trophies/      Troféus, perfis e frases
    share/         Cards PNG e links compartilháveis
  worker/          Processamento fora da thread da interface
  ui/              Componentes, páginas e estilos
  mocks/           Relatórios fictícios
  pwa/             Manifest da aplicação
  sw.ts            Service worker
  routes.ts        Caminhos das páginas
tests/fixtures/    Conversas sintéticas para testes
public/            Fontes, ícones e imagens locais
```

O núcleo, o worker e os mocks não dependem do DOM. Os horários da exportação são codificados como UTC para preservar o horário de parede e produzir resultados independentes do fuso do aparelho. Use `getUTC*` e formatação com `timeZone: 'UTC'` ao trabalhar com esses valores.

## Publicação na Vercel

1. Importe o repositório na Vercel usando o preset **Vite**.
2. Use `npm run build` como comando de build e `dist` como diretório de saída.
3. Para definir o domínio usado nas metatags de compartilhamento, configure `SITE_URL` no ambiente de build, por exemplo `https://seu-dominio.com`. Sem essa variável, o projeto usa `VERCEL_PROJECT_PRODUCTION_URL` quando disponível.
4. Publique e confira as rotas diretas, a instalação da PWA e o funcionamento offline.

O arquivo `vercel.json` já contém os rewrites das rotas, cabeçalhos de segurança e regras de cache. Em outra hospedagem estática, configure regras equivalentes e sirva o site por HTTPS para usar a PWA.

## Contribuindo

Consulte [AGENTS.md](AGENTS.md) para as convenções do projeto. Use conversas **sintéticas** nos testes e nunca inclua conversas reais, mesmo anonimizadas, em commits. Para testes locais, `/conversas-reais/` e arquivos `*.local.txt` são ignorados pelo Git.

Mantenha o processamento local e a lista explícita de campos permitidos no link compartilhável. Textos da interface e documentação devem ser escritos em português do Brasil.
