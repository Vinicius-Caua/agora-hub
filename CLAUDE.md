# Contexto para o Claude

Projeto pessoal do Vinicius: **Ágora**, um hub local (PWA) rodando via `docker compose`, com uma barra lateral de "feiras". A primeira é a Feira de Notícias (o painel original, iniciado em 16/10/2026 numa sessão do Claude (Cowork) e continuado no Claude Code CLI); a Feira de Estudos (Radar e Biblioteca) é a segunda. O projeto foi renomeado para Ágora em 22/10/2026.

## O que o Vinicius quer
Na Feira de Notícias:
- **Regiões:** Nacional (fontes BR, em PT) e Global (fontes internacionais traduzidas para PT).
- **Temas:** Tecnologia & IA · Geral & Política · Mercado. Interseções como tech × geopolítica (ex.: drones com IA na guerra Rússia–Ucrânia) aparecem nas duas seções.
- **Fontes:** só veículos oficiais e reconhecidos, nunca agregadores genéricos.
- **Ritmo:**
  - edição da manhã às 06:00
  - seção "Ao vivo" em tempo real
  - botão de refresh manual
- **Formato:** título + 1 parágrafo; "Ler matéria" expande e mostra o texto completo. O uso é local e pessoal, então baixar a matéria é aceitável. Paywall não é contornado.
- **Navegação:** sistema de tags com filtros, e favoritos.
- **IDs visíveis** em cada bloco (`NAC-TEC-03`, `LIVE`, `FILTROS`…): é assim que ele aponta melhorias.
- **Tradução:** LibreTranslate local. A IA (Claude API com chave própria) é um próximo passo opcional, e tudo tem que funcionar sem ela.
- **Linguagem e arquitetura:** a critério do Claude. Ele não quer se preocupar com isso.

## Feiras
Uma "feira" é uma área do hub, com seu próprio conteúdo e subgrupos na barra lateral.
- **Registro:** `public/js/state/feiras.js` (`FEIRAS`), puro. A ordem do array é a ordem da lateral. Cada entrada tem:
  - `id` (vira o endereço `#/<id>`), `nome` e `uid` (ID visível no título do grupo)
  - `subgrupos`: `[{ id, nome, count?(state) }]`. `count` é opcional: sem ele, a lateral não mostra número. Sem subgrupos, o título da feira é o link
  - `pref` (opcional): chave da preferência que guarda o último subgrupo (Notícias usa `aba`, nome antigo mantido)
  - `view` (opcional): componente puro `({ sub }) => html`; `views/render.js` cria o `#feira-<id>` e desenha a view na primeira vez e quando o subgrupo muda. Sem `view` = HTML fixo no `index.html` (só Notícias, que nunca é redesenhada pela troca de feira)
  - `emBreve: true` mostra a marca "em breve"
  - Hoje: `noticias` (Nacional, Global, Favoritos) e `estudos` com `radar` (apelido `em-alta` aponta para ele; view `StudiesHot`, dados por `hooks/useEstudos.js`) e `biblioteca` (view `Library`, dados por `hooks/useLibrary.js`). A view de `estudos` escolhe entre as duas pelo `sub`. Subgrupos aceitam `apelidos: [...]` (ids antigos que caem nele).
- **Rotas:** `public/js/state/routes.js`, puro e sem DOM, tudo lido do registro. Rota = `{ feira, sub }` (`sub` só em feira com subgrupos). Endereço `#/<feira>/<sub>` ou `#/<feira>`. `parseRoute(hash, saved, feiras)` lê o hash: feira desconhecida, vazia ou antiga (`#card-x`) cai na primeira feira; subgrupo inválido cai no salvo (`saved`, de `savedSubs`), senão no primeiro; feira sem subgrupos ignora o segmento extra. `routeHash` faz o inverso e `currentRoute(state)` lê a rota do estado (`state.subs`, o subgrupo aberto de cada feira; `state.tab` é o nome antigo de `state.subs.noticias`).
- **Router:** `public/js/hooks/useRouter.js` aplica a rota (lateral, voltar/avançar e F5) e chama `navigation.select(feira, sub)`, que grava a `pref`. Trocar de feira só troca `hidden` dos containers e devolve a rolagem que a feira tinha (`history.scrollRestoration = 'manual'`); o conteúdo só é redesenhado se o subgrupo mudar. Partes do cabeçalho exclusivas de uma feira levam `data-feira-only="<id>"`.
- **Lateral:** `components/Sidebar.js` desenha o registro; os links vêm de `routeHash` e as contagens de `sidebarCounts(state)` (`{ noticias: { nacional: 650, … } }`, por feira, sem colisão de ids).
- **IDs:** os atuais seguem iguais (`TOPO`, `COTACOES`, `NAC-TEC-03`, `LIVE`, `FILTROS`…). Os do hub são `LATERAL`, `NOTICIAS` e `ESTUDOS`. IDs da Feira de Estudos começam com `EST-` (`EST-RADAR`, `EST-BIB`, `EST-BIB-BUSCA`, `EST-BIB-DOCS`, `EST-BIB-GUARD`, `EST-BIB-FONTES`).
- **Receita, feira nova:** (1) acrescentar a entrada em `FEIRAS` com `id`, `nome`, `uid`, `subgrupos` e `view`; (2) escrever a view em `components/` (pura, devolve HTML, com o ID visível dentro). Rota, lateral, container e preferência saem do registro. Teste unitário da view; `test/unit/front.test.js` já prova rota e lateral de uma feira genérica.
- **Receita, subgrupo novo:** acrescentar `{ id, nome, count? }` em `subgrupos` da feira. Endereço e link na lateral saem sozinhos; a view recebe o `sub` novo. Em Notícias, o subgrupo também precisa de dados nos seletores (`state/selectors.js`, que leem `state.tab`).
- **Prefixo `feira:`** das preferências no `localStorage` (`core/prefs.js`) não muda, para não perder as escolhas salvas.

## Feira de Estudos
Radar e Biblioteca. Coleta, dados e IDs próprios: nunca se misturam com as notícias (as tags e os filtros são os mesmos). Detalhes de uso no README.md.
- **Coleta e relógio:** `config/estudos-fontes.json` (163 fontes, `tipo` `rss`, `stackexchange` ou `cisa-kev`, `tema`, `familia`, `intervalMin`, `peso`, `alternativas`) + `data/estudos/fontes-extras.json` (aprovadas das sugestões do Claude; `config/` é somente leitura no container). `domain/study-source.js` junta e normaliza (`tema` vira `area`; `id` repetido: vale o do `config/`). `domain/source-pacing.js` decide quem está devido (padrão 60 min, Reddit 120; 429 espera o `retryAt`); `application/study-scheduler.js` roda isso, `studies.refresh` coleta só as fontes dadas. Atualizar força tudo, menos Reddit buscado há menos de 30 min. Reddit (15 s) e Stack Exchange (1 s) vão um pedido por vez (`serial-host-feed-reader.js`).
- **Leitores por tipo:** `infrastructure/feeds/source-readers.js` escolhe o leitor pelo `tipo` (RSS, `stackexchange-reader.js`, `cisa-kev-reader.js`); `collect-news.js` tenta as `alternativas` se a principal falhar.
- **Relevância e agrupamento:** `domain/relevance.js` (puro): peso do tema + palavras do `config/perfil.json` + log2(fontes da história) + `peso` da fonte, vezes 0,5^(dias/3); a nota do Claude (`notaIa`) entra como `score * (0,5 + nota/10)`. Regra de caixa dos termos do perfil: minúscula casa qualquer caixa e ignora acento; com maiúscula, só a mesma grafia; não repetir o termo nas duas grafias. `domain/story-groups.js` junta o mesmo link normalizado ou títulos parecidos (Jaccard >= 0,6) de fontes diferentes em até 72 h; o líder dá o `grupoId`. Perfil inválido cai no padrão e não derruba o Radar.
- **Fila de lições:** `application/lesson-queue.js` + `data/estudos/fila.json`: uma geração por vez, sobrevive a reinício. A lição é guardada em `data/estudos/licoes/<grupoId>.json` (`study-lesson.js`), então qualquer fonte da história acha a mesma. `doc-excerpts.js` passa até 3 trechos da Biblioteca para o Claude citar. Guardados ("Usar no trampo"): `saved-items.js` + `data/estudos/guardados.json` (nunca expiram); o texto digitado no formulário fica em `state.estudos.rascunhos` e sobrevive ao redesenho do card (com foco e cursor, `keepingFocus` em `views/render.js`).
- **Claude (container `ia`):** `ia/server.js` (Claude Code em `-p`, só com WebFetch e WebSearch, sem `ANTHROPIC_API_KEY`) expõe lição, `POST /curar` e `POST /descobrir-fontes`; o cliente é `infrastructure/ai/claude-ia-client.js`. **Curador** (`study-curator.js`, modelo haiku): relógio próprio (`curator.start()`: uma volta 5 s depois da primeira coleta do Radar e depois a cada 6 h; nunca no `onCollected`), só itens sem resumo dentro do top 40 do `ranked()`, lotes de 20, lote mínimo `IA_CURADORIA_LOTE_MIN` (5) a menos que o pendente mais velho tenha 12 h, no máximo `IA_CURADORIA_MAX_DIA` (8) chamadas por dia; grava `resumo3` e `notaIa`; cada item tem no máximo 2 tentativas, 24 h entre elas, e um lote que falha liga cooldown de 1 h. Cooldown e contador do dia em `data/estudos/curadoria.json`. **Descoberta** (`source-discovery.js`): só no botão, a menos que `IA_DESCOBERTA=1` (aí semanal, conferida ao subir e de hora em hora); o app recusa host local/privado/de container (`isPublicHost`; `DESCOBERTA_HOSTS_PERMITIDOS` só para os testes) e só aceita feed que lê pelo menos 1 item; sugestões em `data/estudos/fontes-sugeridas.json`, aprovar move para `fontes-extras.json`, recusar lembra a URL.
- **Biblioteca e índice:** `application/library.js` baixa docsets da DevDocs (`db.json` e `index.json` em `data/biblioteca/docs/<slug>/`, em pasta `.tmp` e só então troca), indexa em lotes sem travar o laço de eventos e instala os de `BIBLIOTECA_PRESELECAO` na subida (um por vez; vazia desliga). `infrastructure/library/search-index.js` é o SQLite FTS5 (`node:sqlite`, por isso `--disable-warning=ExperimentalWarning` no start, no Dockerfile e no `npm test`) em `data/biblioteca/indice.db`; `index-content.js` indexa docs, Radar, lições e notícias. As colunas `kind/ref/docset` do FTS não têm índice: toda escrita passa pelas tabelas comuns `refs` (rowid de cada linha, docset atual) e `docsets`, nunca por `where kind = …` no FTS (isso varre a tabela e travou as Notícias). Radar e notícias entram em lotes de 200 com `setImmediate` (nunca no mesmo tique da coleta); na subida, `sync` indexa só o que falta e tira o que saiu; a retenção chama `onPruned` → `removeItems`. `ranked()` (`studies.js`) guarda o resultado por revisão do repositório (`revision()`), perfil, pesos e minuto; `groupStories` só compara itens dentro da janela de 72 h.
- **Dados:** `data/estudos/` (store do Radar, `fila.json`, `guardados.json`, `licoes/`, `fontes-extras.json`, `fontes-sugeridas.json`, `curadoria.json`) e `data/biblioteca/` (`docs/`, `indice.db`). Mesmo volume; nada disso entra no git.
- **Segurança:** links remotos no front passam por `safeHref` (`core/html.js`, só http(s)) e `createNewsItem` recusa link que não é http(s). POST/PUT/DELETE em `/api` com `Origin` de outro host ou `Sec-Fetch-Site: cross-site` dão 403 (`interface/http/same-origin.js`). Slug de docset: sem `.`/`..`/barra, dentro da pasta, instalar só do catálogo, remover só o instalado. Repositórios usam `Object.hasOwn`. A página da documentação é HTML sanitizado no servidor (`sanitize-doc.js`: lista de permitidos, links externos com `noopener`, internos reescritos para o leitor, CSP restrita na rota `/api/biblioteca/docs/:slug/pagina`) e é o **único** lugar onde HTML cru entra no DOM (`innerHTML` em `components/Library.js`, comentado como SEGURANÇA). Todo o resto passa por `esc`. Não abrir outra exceção.
- **Cota do Claude:** lições (sonnet), curadoria (haiku) e descoberta (sonnet) gastam a assinatura (`CLAUDE_CODE_OAUTH_TOKEN`, de `claude setup-token`). `IA_CURADORIA=0` desliga só a curadoria automática; `IA_CURADORIA_MAX_DIA` limita as chamadas dela por dia; `IA_DESCOBERTA` (padrão 0) liga a descoberta semanal; `IA_URL=` vazio desliga tudo. O `ia/server.js` mata o filho do `claude` quando o cliente cai. Sem token tudo funciona; só os botões do Claude ficam apagados.

## Convenções
- Commits **em português** no padrão `prefixo: descrição` (`feat`, `fix`, `style`, `refactor`, `docs`, `test`, `chore`). O repositório vai para o GitHub.
- Responder em português.
- `data/` (notícias, matérias, favoritos, estudos, biblioteca) nunca entra no git.

## Stack
- Node 22 + Express em `src/`, em camadas: `domain/` (regras puras) → `application/` (casos de uso, dependências injetadas) → `infrastructure/` (adaptadores) e `interface/` (HTTP, SSE, relógios). `server.js` só compõe.
- Front-end em HTML/CSS/JS puro, sem build, em `public/js/`: `components/` (funções puras que devolvem HTML), `hooks/` (ações), `state/`, `views/`, `services/`, `player/`.
- Código simples: funções pequenas, sem `if` aninhado, retorno cedo.
- Configuração editável em `config/fontes.json`, `config/tags.json`, `config/filtros.json`, `config/cotacoes.json`, `config/estudos-fontes.json` (catálogo do Radar) e `config/perfil.json` (pesos do Radar "Para você"). Esses arquivos são relidos a cada coleta (cotações: a cada consulta), sem precisar reiniciar.
- Dados em JSON no volume Docker `feira-data` (nome real `feira-de-noticias-dashboard_feira-data`).
- `npm test` roda os testes unitários e os de regressão (API contra serviços falsos e interface no Chrome headless). Rodar antes de cada commit.
- Detalhes no README.md.

## Estado em 22/10/2026
- Rodando no Docker com feeds reais: 41 fontes ok, PWA instalado e fixado na dock do Ubuntu. Repositório privado em https://github.com/Vinicius-Caua/agora-hub, em `~/Documentos/Programacao/Frontend/agora-hub` (commits com `vinipg1@hotmail.com`, configurado só neste repo).
- Containers: `agora-app` (hub), `agora-tradutor`, `agora-voz`, `agora-ia`; serviços do compose: `app` (hub), `translate` (LibreTranslate), `voz` (Piper, leitor em voz alta) e `ia` (Claude Code).
- Hub Ágora v0.2 (22/10/2026): lateral com feiras, rotas por endereço, gaveta na tela estreita, renomeação do projeto. Os volumes mantêm os nomes antigos (`feira-de-noticias-dashboard_*`) para não perder dados.
- Feito desde a v0.1:
  - correção de permissões da imagem
  - filtro de entretenimento e publicidade (`config/filtros.json`)
  - botão Tradutor por seção e tradução progressiva da matéria
  - leitor em voz alta com voz local
  - busca que marca o termo
  - fim das duplicatas (redirecionador da Folha, mesmo veículo em duas categorias)
  - refatoração em camadas, com testes de regressão
  - marcar como lida (automático ao abrir, por card e por seção) e "Esconder lidas" (22/10/2026)
  - carrossel COTACOES no topo via Yahoo Finance, lista em `config/cotacoes.json` (22/10/2026)
- Feira de Estudos (22/10/2026, já no `main`; spec em `docs/superpowers/specs/2026-10-22-radar-biblioteca-design.md`):
  - Radar: 163 fontes, tipos `rss`, `stackexchange` e `cisa-kev`, ritmo por fonte, relevância pelo `config/perfil.json`, mesma história num card, abas Para você e Mais recentes
  - "Usar no trampo" (guardados) e fila de lições persistente
  - Claude como curador (resumo e nota, relógio de 6 h e limite diário) e descobridor de fontes (só no botão por padrão), com cooldown e `IA_CURADORIA=0`
  - Biblioteca: DevDocs offline com docsets pré-selecionados, busca única FTS5, leitor com HTML sanitizado, guardados e fontes
  - Lição: quiz de 5 perguntas de aplicação/análise (tipos `cenario`, `codigo`, `bug`, `comparacao`, `conceito`; campo `codigo` com o trecho analisado; `comentarios` por opção), regras no `MENTOR` de `ia/server.js`. O Vinicius achou o quiz antigo (3 perguntas, distratores óbvios) fácil demais. `POST /api/estudos/licao/:id?refazer=1` descarta a lição guardada e gera de novo (botão "Gerar de novo").
  - Conferido no Docker real: 163/163 fontes ok, 13 docsets (233 MB), busca acha o Laravel 5.6 e as notícias não travam durante a indexação.
- Observado: o NYT bloqueia a leitura da matéria (HTTP 403) e o feed `nyt-business` falha às vezes.
- **Próximas ideias:**
  - IA também nas notícias (resumos, filtro de relevância para o que escapar das regras)
  - notificações
  - Feira de Estudos, próximas fases (roteiro em https://claude.ai/artifact/JacqkNFHw2b8MtAd7ZLw9n): Hoje e Revisão (constância, cartões FSRS), Trilhas e Simulados, Laboratório, Meu trampo (leitura dos projetos da Bernoulli e do Azure DevOps, somente leitura; o PAT já está no `.env`) e Carreira
  - pendências pequenas: priorizar a versão do perfil (Laravel 5.6) na busca da Biblioteca, "1 itens" no painel de fontes, confirmar antes de remover um docset
