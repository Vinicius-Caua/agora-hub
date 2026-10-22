# Ágora: o painel de notícias vira um hub com feiras

Data: 22/10/2026 · Estado: aprovado pelo Vinicius em 22/10/2026

## Intenção

A "Feira de Notícias Mundiais" nasceu como uma newsletter pessoal: um painel local (PWA) com notícias nacionais e globais. O Vinicius quer que o projeto vire o **hub pessoal de tecnologia** dele e reúna, num lugar só, vários espaços que hoje não existem ou estariam em projetos separados. O primeiro espaço novo será uma **Feira de Estudos**. Ele não quer criar outro projeto: quer que tudo viva neste.

O hub passa a se chamar **Ágora**, a praça pública grega onde as pessoas se encontravam para saber das notícias e para debater e aprender. Cada espaço dentro da Ágora é uma **feira**: a Feira de Notícias (a que já existe) e a Feira de Estudos (nova). Outras feiras podem vir depois.

Esta etapa é **só a reestruturação**: o hub com a lateral, a Feira de Notícias funcionando exatamente como hoje dentro dele, e a Feira de Estudos presente, porém vazia. O conteúdo da Feira de Estudos virá depois, um subgrupo de cada vez e "de forma bem completa, pra não ficar a desejar". Ideias citadas para o futuro, apenas como exemplo e **fora desta etapa**:
- "Para você", com base no perfil e na carreira dele (dados do GitHub e dos projetos públicos e privados que ele publica)
- quiz
- cursos
- provas

## Objetivos

1. Renomear o produto para **Ágora** em tudo que o usuário vê e no que vai para o GitHub.
2. Criar a **barra lateral esquerda** no layout escolhido (opção B dos mockups): cada feira é um grupo, com seus subgrupos embaixo.
   - **Feira de Notícias:** Nacional, Global e Favoritos, com as contagens que hoje aparecem nas abas.
   - **Feira de Estudos:** só o título do grupo, com a marca "em breve". Ainda não tem subgrupos.
3. Mover as abas Nacional, Global e Favoritos do topo para a lateral. Não sobra barra de abas.
4. Preservar **toda** a funcionalidade da Feira de Notícias:
   - cards, leitor, tradução, ouvir/PLAYER, favoritos e lidas
   - filtros e busca, Ao vivo, Fontes, cotações e o botão Atualizar
   - edição da manhã e coleta
   - testes de regressão passando, com os ajustes de seletor necessários
5. Dar a cada tela um endereço próprio, para F5, voltar/avançar e o PWA reabrirem onde o usuário estava.
6. Deixar a estrutura pronta para novas feiras e novos subgrupos sem refatoração: acrescentar uma feira deve ser registrar uma entrada e escrever a view dela.

## Fora do escopo (não fazer agora)

- Qualquer conteúdo da Feira de Estudos ("Para você", quiz, cursos, provas, integração com GitHub)
- Novas funções na Feira de Notícias
- Backend de estudos: rotas, dados ou containers novos
- Login, multiusuário e sincronização entre máquinas

## Anti-objetivos (seria um fracasso mesmo funcionando)

- Perder dados: notícias, matérias salvas, **favoritos** e **lidas** que estão no volume Docker `feira-data`.
- Perder as preferências salvas no navegador (aba, tema, IDs, Tradutor por seção, Esconder lidas, voz e velocidade do PLAYER).
- O PWA instalado na dock parar de abrir ou precisar ser reinstalado.
- A Feira de Notícias ficar mais apertada ou pior de ler do que hoje no desktop. O caso real é o monitor de 1920×1080 com escala 1, conferido em `~/.config/monitors.xml`.
- Mudar os IDs dos cards que ele já usa para apontar melhorias (`NAC-TEC-03`, `GLO-GER-01`, `FAV-02`, `LIVE-05`…).
- Uma Feira de Estudos "de mentira", com subgrupos falsos que parecem funcionar e não funcionam.

## Restrições

- A stack e as convenções atuais continuam valendo (ver CLAUDE.md):
  - Node 22 + Express em camadas; front em JS puro, sem build, com components, hooks, state, views e services
  - funções pequenas, sem `if` aninhado
  - commits em português no padrão `prefixo: descrição`
  - `npm test` antes de cada commit
- Tudo continua funcionando sem IA e sem rede externa, exceto as próprias fontes.
- A porta continua `8787`, então a origem `http://localhost:8787` não muda. O PWA instalado continua o mesmo app (mesmo `start_url` e `scope`).

## Decisões do Vinicius

- **Nome:** Ágora.
- **Layout:** opção B. A lateral esquerda tem as feiras como grupos e os subgrupos embaixo. Nacional, Global e Favoritos saem do topo e vão para a lateral.
- **Funcionalidade:** a Feira de Notícias é preservada inteira, só que dentro do hub.
- **Por etapas:** esta etapa é só a estrutura. Cada subgrupo da Feira de Estudos virá depois, completo e com o próprio design.
- Ele confirmou estes pontos que eu propus:
  - a Feira de Estudos aparece só com "em breve"
  - Ao vivo, Fontes, cotações e Atualizar pertencem à Feira de Notícias
  - cada tela tem endereço próprio
  - o repositório, o nome do PWA e os containers também mudam de nome
  - em tela estreita, a lateral recolhe num botão ☰

## Como fica

### Estrutura da tela (desktop)

- **Topo (TOPO):** marca "Ágora" e, à direita, os botões globais do hub: IDs e Tema. A data e o status da edição ("Edição da manhã fechada às 09:12 · atualizado agora"), o indicador "ao vivo" e o botão **Atualizar** são da Feira de Notícias. Eles aparecem quando ela está aberta e somem na Feira de Estudos.
- **COTACOES:** o carrossel aparece só dentro da Feira de Notícias, logo abaixo do topo, como hoje.
- **Lateral (LATERAL):** coluna fixa à esquerda, que acompanha a rolagem como o Ao vivo faz hoje.
  - **Feira de Notícias** (título do grupo)
    - Nacional `650`
    - Global `422`
    - Favoritos `0`
  - **Feira de Estudos** (título do grupo) com o selo "em breve"
- **Conteúdo:** a área à direita da lateral mostra a feira aberta. Na Feira de Notícias, o conteúdo é o de hoje: FILTROS e seções no meio, Ao vivo e Fontes na coluna da direita.
- **Feira de Estudos aberta:** o conteúdo é uma tela de boas-vindas honesta (ESTUDOS). Ela diz o que a feira vai ser e que os subgrupos vão chegar um a um. Não tem botões nem itens falsos.

### Largura

Hoje a página tem `max-width: 1320px` e padding de 24 px. Com a coluna de 340 px e o espaço de 28 px, a área dos cards fica com **904 px** em qualquer tela de 1320 px ou mais. A lateral nova (cerca de 200 a 220 px) cabe aumentando a largura máxima da página, sem tirar espaço dos cards.

- **Exigência:** com a janela em 1920 px (o monitor real), os cards não podem ficar mais estreitos do que os 904 px de hoje.
- **Telas menores, até 1366 px:** os cards podem ficar mais estreitos. Nesse caso a coluna do Ao vivo é a que cede (ex.: 300 px).
- *Correção na revisão do plano:* a versão anterior desta seção exigia isso em 1366 px. É impossível com três colunas (precisaria de cerca de 1500 px), e o monitor real tem 1920 px.

### Tela estreita

Abaixo da largura em que as três colunas deixam de caber, a lateral vira uma gaveta que abre pelo botão ☰ no topo e fecha ao escolher um item. O breakpoint exato fica com o builder. O comportamento atual do celular, com o Ao vivo indo para baixo das seções, continua.

### Endereços

Rotas com hash, que não exigem nada do servidor e funcionam offline no PWA:

| Endereço | Tela |
|---|---|
| `#/noticias/nacional` | Feira de Notícias · Nacional |
| `#/noticias/global` | Feira de Notícias · Global |
| `#/noticias/favoritos` | Feira de Notícias · Favoritos |
| `#/estudos` | Feira de Estudos (boas-vindas) |
| vazio, `#/` ou desconhecido | o último lugar visitado (preferência `aba` já salva), senão `#/noticias/nacional` |

- Clicar na lateral muda o endereço.
- Voltar e avançar do navegador funcionam.
- Os atalhos "ir até a notícia" (clique no Ao vivo e o "Ver" do aviso de novas) continuam funcionando e mudam o endereço quando trocam de aba.

### IDs visíveis

- Os IDs atuais **não mudam**: `TOPO`, `COTACOES`, `FILTROS`, `NAC-TEC`, `NAC-TEC-03`, `LIVE`, `LIVE-05`, `FONTES`, `FAV-01`.
- O ID `ABAS` some junto com a barra de abas.
- IDs novos:
  - `LATERAL` na lateral
  - `NOTICIAS` e `ESTUDOS` no título de cada grupo da lateral
  - `ESTUDOS` também na tela de boas-vindas

Na conversa, a ideia inicial era "IDs com prefixo de feira". Ela foi trocada por esta solução porque os IDs dos cards já são o vocabulário que ele usa. Se a Feira de Estudos precisar de IDs próprios no futuro, eles começam com `EST-`.

### Renomear

| O quê | De | Para |
|---|---|---|
| Título da página, `<h1>`, `manifest.name` | Feira de Notícias Mundiais | Ágora |
| `manifest.short_name` | Feira | Ágora |
| `manifest.description` | notícias… | Hub pessoal: notícias de tecnologia, IA, política e mercado, e estudos. |
| Ícones do PWA (192, 512, maskable) | atuais | ícone novo da Ágora (uma coluna grega ou um "A" serifado, nas cores do painel) |
| `package.json` `name` | `feira-noticias` | `agora-hub` |
| Mensagem de início do servidor | "Feira de Notícias rodando em…" | "Ágora rodando em…" |
| `container_name` | `feira-noticias`, `feira-tradutor`, `feira-voz` | `agora-app`, `agora-tradutor`, `agora-voz` |
| User-Agent padrão | `FeiraDeNoticias/0.1` | `Agora/0.2` (comentário "leitor pessoal de RSS" mantido) |
| README e CLAUDE.md | Feira de Notícias Mundiais | Ágora, com a Feira de Notícias descrita como uma das feiras |
| Repositório no GitHub | `Vinicius-Caua/feira-de-noticias-dashboard` | `Vinicius-Caua/agora-hub` (o GitHub redireciona o endereço antigo) e `git remote` atualizado |
| Pasta local | `~/Documentos/Programacao/Frontend/feira-de-noticias-dashboard` | `~/Documentos/Programacao/Frontend/agora-hub` |

**O que não muda, de propósito, para não perder dados nem preferências:**
- **Volumes Docker.** Os nomes reais têm o prefixo do projeto Compose, que vem do nome da pasta: `feira-de-noticias-dashboard_feira-data`, `feira-de-noticias-dashboard_lt-models` e `feira-de-noticias-dashboard_voz-models` (conferido com `docker volume ls`). Cada volume no Compose declara esse nome real (`name: feira-de-noticias-dashboard_feira-data` etc.). Assim os dados continuam sendo usados mesmo que a pasta local ou o projeto Compose mudem de nome. *Decisão do Claude, depois da revisão: um `name: feira-data` simples criaria um volume novo e vazio.* Antes de subir o Compose renomeado, fazer um backup do `feira-data` (`docker run --rm -v feira-de-noticias-dashboard_feira-data:/d -v "$PWD":/b alpine tar czf /b/backup-feira-data.tgz -C /d .`, com o arquivo fora do git). Depois de subir, conferir que `/api/feed` traz os favoritos e as lidas de antes.
- **Prefixo `feira:` no localStorage.** Trocá-lo apagaria todas as preferências salvas, e o usuário não vê esse prefixo.
- **Cache do service worker.** Muda só a versão (`feira-v8` → nova versão), como em toda entrega.
- **Porta, rotas da API e formato dos dados.**

### Ordem da troca de nome (decidida pelo Vinicius: renomear a pasta e o repositório)

Tudo acontece no fim, depois que o hub estiver pronto e testado com o nome novo no código:

1. Backup do volume `feira-data` (comando acima), guardado fora do git.
2. `docker compose down` **na pasta antiga**, para derrubar os containers `feira-*` sem apagar volumes (sem `-v`).
3. Renomear a pasta para `agora-hub`.
4. `docker compose up -d --build` na pasta nova. Os containers `agora-*` sobem nos volumes de sempre (nomes reais declarados).
5. Conferir no `/api/feed` que os favoritos e as lidas de antes estão lá. Se não estiverem, parar e restaurar antes de seguir.
6. `gh repo rename agora-hub`, `git remote set-url origin https://github.com/Vinicius-Caua/agora-hub.git` e push.
7. Atualizar os endereços do repositório no README e no CLAUDE.md (pode ir no mesmo commit `chore` do passo de renomear, antes do push).

A sessão do Claude e a memória do projeto ficam ligadas ao caminho antigo. Depois do passo 3, o Vinicius passa a abrir o Claude em `agora-hub`.

## Arquitetura (orientação para o builder)

- O front ganha a noção de **feira** como registro: uma lista em `state/` com id, nome, rota base, subgrupos (id, nome, contagem opcional) e a view que desenha o conteúdo. A lateral é um componente puro (`Sidebar`) desenhado a partir desse registro. Uma feira nova = uma entrada no registro + a view dela.
- Um hook de rota (ex.: `useRouter`) lê e escreve o hash e chama a navegação. O `useNavigation.setTab` atual passa a ser acionado pela rota. O estado ganha a feira atual, além da aba atual da Feira de Notícias.
- O que hoje está fixo no `index.html` e pertence só à Feira de Notícias (FILTROS, `#sections`, aside com Ao vivo e Fontes, COTACOES, Atualizar, dateline) precisa ficar dentro de um container da Feira de Notícias. Esse container aparece ou some conforme a feira. **Não** o redesenhe a cada troca: os hooks atuais seguram referências aos elementos (`#sections`, `#live-list`…) e o canal ao vivo, o PLAYER e os timers continuam ativos em segundo plano.
- O PLAYER (rodapé) é do hub: se algo está tocando e o usuário vai para a Feira de Estudos, continua tocando.
- O backend não muda nesta etapa, além do texto da mensagem de início e do User-Agent.

## Testes e aceite

- `npm test` passa. Os testes de interface são atualizados para:
  - clicar na lateral em vez de `.tab`
  - conferir os endereços (`#/noticias/global` etc.)
  - conferir que voltar/avançar troca a aba
  - conferir que a Feira de Estudos mostra a tela de boas-vindas e esconde FILTROS, Ao vivo e COTACOES
  - conferir que voltar para Notícias mostra tudo de novo, sem recarregar
  - conferir que a lateral vira gaveta em tela estreita
- Testes unitários para o componente `Sidebar` e para a leitura do hash (rota válida, desconhecida e vazia).
- **Aceite manual pelo Vinicius:** no Docker, com os dados reais:
  - o PWA da dock abre na Ágora
  - os favoritos e as lidas continuam lá
  - o Tradutor por seção e o tema continuam como ele deixou

## Para o builder decidir

- As larguras exatas e o breakpoint da gaveta, respeitando a exigência de largura dos cards.
- O desenho do ícone novo, dentro do que foi descrito.
- O texto da tela de boas-vindas da Feira de Estudos: curto, honesto e no tom do painel.
- A organização interna dos arquivos novos, seguindo o padrão de pastas atual.
- A ordem dos commits, com a sugestão de três:
  1. `refactor`: estrutura do hub com feiras e rotas, ainda com o nome antigo
  2. `feat`: lateral e Feira de Estudos
  3. `chore`: renomear para Ágora, incluindo Compose, manifest e ícones
