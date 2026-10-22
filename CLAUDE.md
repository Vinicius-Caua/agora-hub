# Contexto para o Claude

Projeto pessoal do Vinicius: **Ágora**, um hub local (PWA) rodando via `docker compose`, com uma barra lateral de "feiras". A primeira é a Feira de Notícias (o painel original, iniciado em 16/10/2026 numa sessão do Claude (Cowork) e continuado no Claude Code CLI); a Feira de Estudos está em breve. O projeto foi renomeado para Ágora em 22/10/2026.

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
  - Hoje: `noticias` (Nacional, Global, Favoritos) e `estudos` (Em alta, view `StudiesHot`; spike em `spike/estudos-em-alta`: coleta própria em `data/estudos/` com `config/estudos-fontes.json`, dados carregados por `hooks/useEstudos.js`, lição do Claude pelo container `ia`).
- **Rotas:** `public/js/state/routes.js`, puro e sem DOM, tudo lido do registro. Rota = `{ feira, sub }` (`sub` só em feira com subgrupos). Endereço `#/<feira>/<sub>` ou `#/<feira>`. `parseRoute(hash, saved, feiras)` lê o hash: feira desconhecida, vazia ou antiga (`#card-x`) cai na primeira feira; subgrupo inválido cai no salvo (`saved`, de `savedSubs`), senão no primeiro; feira sem subgrupos ignora o segmento extra. `routeHash` faz o inverso e `currentRoute(state)` lê a rota do estado (`state.subs`, o subgrupo aberto de cada feira; `state.tab` é o nome antigo de `state.subs.noticias`).
- **Router:** `public/js/hooks/useRouter.js` aplica a rota (lateral, voltar/avançar e F5) e chama `navigation.select(feira, sub)`, que grava a `pref`. Trocar de feira só troca `hidden` dos containers e devolve a rolagem que a feira tinha (`history.scrollRestoration = 'manual'`); o conteúdo só é redesenhado se o subgrupo mudar. Partes do cabeçalho exclusivas de uma feira levam `data-feira-only="<id>"`.
- **Lateral:** `components/Sidebar.js` desenha o registro; os links vêm de `routeHash` e as contagens de `sidebarCounts(state)` (`{ noticias: { nacional: 650, … } }`, por feira, sem colisão de ids).
- **IDs:** os atuais seguem iguais (`TOPO`, `COTACOES`, `NAC-TEC-03`, `LIVE`, `FILTROS`…). Os do hub são `LATERAL`, `NOTICIAS` e `ESTUDOS`. IDs próprios da Feira de Estudos, se vierem, começam com `EST-`.
- **Receita, feira nova:** (1) acrescentar a entrada em `FEIRAS` com `id`, `nome`, `uid`, `subgrupos` e `view`; (2) escrever a view em `components/` (pura, devolve HTML, com o ID visível dentro). Rota, lateral, container e preferência saem do registro. Teste unitário da view; `test/unit/front.test.js` já prova rota e lateral de uma feira genérica.
- **Receita, subgrupo novo:** acrescentar `{ id, nome, count? }` em `subgrupos` da feira. Endereço e link na lateral saem sozinhos; a view recebe o `sub` novo. Em Notícias, o subgrupo também precisa de dados nos seletores (`state/selectors.js`, que leem `state.tab`).
- **Prefixo `feira:`** das preferências no `localStorage` (`core/prefs.js`) não muda, para não perder as escolhas salvas.

## Convenções
- Commits **em português** no padrão `prefixo: descrição` (`feat`, `fix`, `style`, `refactor`, `docs`, `test`, `chore`). O repositório vai para o GitHub.
- Responder em português.
- `data/` (notícias, matérias, favoritos) nunca entra no git.

## Stack
- Node 22 + Express em `src/`, em camadas: `domain/` (regras puras) → `application/` (casos de uso, dependências injetadas) → `infrastructure/` (adaptadores) e `interface/` (HTTP, SSE, relógios). `server.js` só compõe.
- Front-end em HTML/CSS/JS puro, sem build, em `public/js/`: `components/` (funções puras que devolvem HTML), `hooks/` (ações), `state/`, `views/`, `services/`, `player/`.
- Código simples: funções pequenas, sem `if` aninhado, retorno cedo.
- Configuração editável em `config/fontes.json`, `config/tags.json`, `config/filtros.json`, `config/cotacoes.json` e `config/perfil.json` (pesos do Radar "Para você"). Esses arquivos são relidos a cada coleta (cotações: a cada consulta), sem precisar reiniciar.
- Dados em JSON no volume Docker `feira-data` (nome real `feira-de-noticias-dashboard_feira-data`).
- `npm test` roda os testes unitários e os de regressão (API contra serviços falsos e interface no Chrome headless). Rodar antes de cada commit.
- Detalhes no README.md.

## Estado em 22/10/2026
- Rodando no Docker com feeds reais: 41 fontes ok, PWA instalado e fixado na dock do Ubuntu. Repositório privado em https://github.com/Vinicius-Caua/agora-hub, em `~/Documentos/Programacao/Frontend/agora-hub` (commits com `vinipg1@hotmail.com`, configurado só neste repo).
- Containers: `agora-app` (hub), `agora-tradutor`, `agora-voz`; serviços do compose: `app` (hub), `translate` (LibreTranslate) e `voz` (Piper, leitor em voz alta).
- Hub Ágora v0.2 (22/10/2026): lateral com feiras, rotas por endereço, gaveta na tela estreita, Feira de Estudos em breve e renomeação do projeto. Os volumes mantêm os nomes antigos (`feira-de-noticias-dashboard_*`) para não perder dados.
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
- Observado: o NYT bloqueia a leitura da matéria (HTTP 403) e o feed `nyt-business` falha às vezes.
- **Próximas ideias:**
  - camada opcional de IA (resumos, radar de notícias quentes agrupando a mesma história de várias fontes, filtro de relevância para o que escapar das regras)
  - notificações
