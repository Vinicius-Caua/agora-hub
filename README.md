# Ágora

Hub pessoal que roda na sua máquina como PWA. Ele reúne "feiras": áreas independentes, cada uma com seu conteúdo, escolhidas na barra lateral (vira gaveta em tela estreita). O endereço acompanha a feira aberta (`#/noticias/global`, `#/estudos/radar`), então voltar, avançar e F5 funcionam.

- **Feira de Notícias:** o painel de notícias, descrito abaixo.
- **Feira de Estudos:** o Radar do que está quente em tecnologia e a Biblioteca de documentação offline, descritos abaixo.

## Feira de Notícias

Painel pessoal de notícias. Ele junta veículos oficiais nacionais e globais, separa tudo por região e por tema e traduz as notícias globais para português.

- **Abas:** Nacional · Global · Favoritos
- **Seções:** Tecnologia & IA · Geral & Política · Mercado
- **Edição da manhã:** sai todo dia às 06:00. Se o PC estava desligado nesse horário, ela sai assim que os containers subirem.
- **Ao vivo:** enquanto o painel está aberto, as fontes são consultadas a cada 5 min e as novidades aparecem sozinhas.
- **Atualizar:** botão para buscar em todas as fontes na hora.
- **Tags e filtros:** busca por texto, período, fonte e tags. Há tags combinadas, como *Tech × Geopolítica*, *IA × Política* e *IA × Mercado*. Notícias com tag combinada aparecem nas duas seções.
- **Ler matéria:** expande o card e mostra o texto completo em modo leitura.
- **Ouvir:** leitura em voz alta. O botão no cabeçalho da seção lê as manchetes com resumo; o botão no leitor lê a matéria inteira. A barra PLAYER, no rodapé, tem pausar, voltar e avançar trecho, velocidade de 0,75× a 3× e escolha de voz por idioma (as teclas de mídia do teclado também funcionam). Cada texto sai na voz do idioma em que está na tela. A voz padrão é o Piper, local, no container `voz`: a velocidade é aplicada na própria síntese até onde o modelo acelera bem (~1,5×) e o resto pelo tocador, mantendo o tom, o que evita a fala embolada das vozes online do Chrome em velocidade alta. Cada voz (~60 MB) é baixada no primeiro uso; português e inglês já vêm na subida. Sem o container, o painel usa as vozes do navegador. Atalhos: Alt+P pausa ou continua; Alt+← e Alt+→ pulam trecho.
- **Tradutor:** seções com notícias em outro idioma têm o botão *Tradutor* no cabeçalho. Ligado (padrão), títulos, resumos e matérias aparecem em português; desligado, no idioma original. A escolha fica salva por seção. A matéria é traduzida aos poucos: os primeiros trechos chegam em poucos segundos e o resto aparece no original até ficar pronto.
- **Favoritos:** ficam salvos no servidor junto com o texto da matéria e nunca expiram.
- **Lidas:** abrir a matéria (ou o site) marca a notícia como lida; o botão *Marcar como lida* no card faz o mesmo à mão e *Marcar seção como lida* marca a seção inteira depois de um segundo clique de confirmação (e ainda dá para *Desfazer*). Lidas ficam apagadas na tela e aparecem como "não lidas" na contagem da seção. *Esconder lidas*, em FILTROS, tira as lidas da tela (as que você abriu agora continuam até a próxima visita). A escolha fica salva no navegador; as marcas ficam no servidor.
- **Cotações:** carrossel COTACOES no topo, rodando sem parar (pausa com o mouse em cima), com Ibovespa, dólar, euro, S&P 500, Nasdaq, bitcoin e ações (Petrobras, Vale, Nvidia, Microsoft, Alphabet), com a variação do dia em verde ou vermelho. Atualiza a cada ciclo do "Ao vivo" e no botão Atualizar. Passe o mouse para ver o fechamento anterior e o horário.
- **IDs visíveis** (`NAC-TEC-03`, `LIVE`, `FILTROS`…): servem para apontar exatamente onde mudar algo. O botão **IDs** esconde ou mostra.

## Feira de Estudos

Pensada para estudar no tempo ocioso: funciona como uma newsletter que vira biblioteca. Tem dois subgrupos na lateral, **Radar** e **Biblioteca** (o endereço antigo `#/estudos/em-alta` cai no Radar). A Feira de Estudos tem coleta, dados e IDs próprios (`EST-…`) e não se mistura com as notícias.

### Radar

O que está quente em tecnologia, de **163 fontes** (documentação oficial, blogs de engenharia, comunidade, IA e Claude, Azure, governo e segurança, padrões e pesquisa, vídeo, português e ferramentas).

- **Ritmo por fonte:** cada fonte tem o seu intervalo (60 min por padrão, 120 no Reddit, mais espaçado nas de documentação, arXiv e Stack Overflow). Uma fonte lenta ou fora do ar não trava as outras, e ao reiniciar só as que estão vencidas são coletadas. O botão **Atualizar** força todas, menos o Reddit buscado há menos de 30 min e quem ainda está limitado pelo site.
- **Para você / Mais recentes:** *Para você* ordena pela relevância calculada a partir do seu perfil (`config/perfil.json`), do peso da fonte e de quantas fontes contam a mesma história; a nota perde metade a cada 3 dias. *Mais recentes* ordena por data.
- **Mesma história, um card:** itens de fontes diferentes sobre o mesmo assunto viram um card só, com "também em…".
- **Estudar isto:** pede uma lição à IA (Gemini). Os pedidos entram numa fila (uma lição por vez), a tela mostra a posição, e a fila sobrevive a reinício. A lição pronta fica guardada, e a do mesmo assunto vale para todas as fontes da história. Quando a Biblioteca tem a documentação da tecnologia, a lição recebe até 3 trechos dela e cita a página.
  - **Quiz:** 5 perguntas para pensar, não para reconhecer a resposta. Pelo menos 2 leem um trecho de código (o que acontece, onde está o bug) e 1 é um cenário do seu dia a dia com trade-off. As opções erradas são erros que um júnior comete de verdade. Depois de responder, cada opção explica por que está certa ou onde erra.
  - **Gerar de novo:** descarta a lição guardada e pede outra à IA (usa a cota). Serve para as lições antigas, com o quiz mais fácil de 3 perguntas.
- **Temas (EST-TEMAS):** leva à seção do tema; na aba Para você, troca antes para Mais recentes. A lista de fontes (EST-FONTES) rola dentro da caixa.
- **Usar no trampo:** guarda o item com uma nota sua (e o projeto, se quiser). Os itens guardados aparecem na Biblioteca e nunca expiram.
- **IA como curadora:** no próprio relógio (logo depois da primeira coleta e depois a cada 6 h), resume em 3 linhas, em português, os itens sem resumo do top 40 do *Para você* e dá uma nota de relevância, que entra na ordem. Veja "IA no hub".
- **Fontes:** o painel mostra quantas fontes estão ok e o erro das que falharam.

### Biblioteca

Conhecimento de referência dentro da Ágora, com busca única.

- **Busca única:** uma caixa que procura ao mesmo tempo na documentação, no Radar, nas lições e nas notícias (SQLite FTS5, local). Dá para filtrar por tipo.
- **Documentação offline:** documentações completas da [DevDocs](https://devdocs.io), baixadas para a sua máquina, com versões (por exemplo Laravel 5.6 e a mais nova). O gerenciador lista o catálogo e permite baixar e remover (com filtro e progresso do download).
- **Leitor:** abre a página da documentação dentro da Ágora, e os links internos navegam no próprio leitor.
- **Guardados:** os itens do Radar marcados com *Usar no trampo*, com a sua nota.
- **Fontes:** o catálogo que alimenta o Radar e as fontes sugeridas pela IA, que você aprova ou recusa.

Detalhes de documentações, dados e variáveis estão em "Biblioteca" mais abaixo.

## Subir

O repositório é https://github.com/Vinicius-Caua/agora-hub (`~/Documentos/Programacao/Frontend/agora-hub`). Os containers são `agora-app`, `agora-tradutor`, `agora-voz` e `agora-ia`; os volumes mantêm os nomes antigos (`feira-de-noticias-dashboard_*`), então os dados de antes continuam valendo.

> No `up`, o Compose avisa `volume … already exists but was created for project "feira-de-noticias-dashboard"`. É esperado e inofensivo: os volumes mantêm o nome antigo de propósito, para os dados sobreviverem à troca de nome.

Requisitos: Docker com o plugin `compose`.

```bash
docker compose up -d --build
```

Depois é só abrir **http://localhost:8787**.

> Na primeira vez, o tradutor (LibreTranslate) baixa os modelos de inglês e português, o que pode levar alguns minutos. Até lá, as notícias globais aparecem em inglês com a etiqueta `EN` e são traduzidas automaticamente quando o tradutor fica pronto.

Comandos úteis:

```bash
docker compose logs -f app        # acompanhar a coleta
docker compose restart app        # reiniciar só o painel
docker compose down               # parar (os dados ficam no volume)
git pull && docker compose up -d --build   # atualizar o código
```

## Instalar como app (PWA) no Ubuntu

1. Abra `http://localhost:8787` no **Google Chrome, Chromium ou Microsoft Edge**.
2. Clique no ícone de instalar, no lado direito da barra de endereço. Se ele não aparecer, use o menu ⋮ e procure a opção de instalar a página como app.
3. O app passa a aparecer no menu de aplicativos do Ubuntu e abre em janela própria.

O Firefox não instala PWA no Linux. Como o endereço é `localhost`, não precisa de HTTPS.

## Configurar

Tudo tem valor padrão. Para mudar, copie `.env.example` para `.env` e edite.

| Variável | Padrão | O que faz |
|---|---|---|
| `PORT` | `8787` | Porta do painel |
| `EDITION_TIME` | `06:00` | Horário da edição da manhã |
| `LIVE_INTERVAL_MIN` | `5` | Intervalo do "Ao vivo" |
| `RETENTION_DAYS` | `3` | Dias de notícias guardadas |
| `LT_URL` | `http://translate:5000` | LibreTranslate. Deixe vazio para desligar a tradução |
| `VOZ_URL` | `http://voz:5000` | Voz local (Piper) do leitor em voz alta. Deixe vazio para usar só as vozes do navegador |
| `COTACOES_URL` | `https://query1.finance.yahoo.com` | Fonte das cotações (Yahoo Finance, sem chave). Deixe vazio para esconder a faixa |
| `COTACOES_CACHE_MIN` | `2` | Por quantos minutos reaproveitar as cotações antes de consultar de novo |
| `GEMINI_API_KEY` | vazio | Chave do Google AI Studio (aistudio.google.com/apikey). Sem ela, a IA fica desligada e o resto funciona |
| `GEMINI_MODELO` | `gemini-3.6-flash` | Modelo das lições e da descoberta de fontes (lição em 1–3 min) |
| `GEMINI_MODELO_RESERVA` | `gemini-3.5-flash-lite` | Usado quando o principal está sobrecarregado (503), sem cota (429) ou passa de 200 s. Vazio desliga |
| `GEMINI_MODELO_LEVE` | `gemini-3.5-flash-lite` | Modelo da curadoria (sem ferramentas, mais barato) |
| `GEMINI_BUSCA` | `0` | `1` liga a Busca Google nas lições e na descoberta. Não existe no plano gratuito; no pago, 5.000 buscas por mês são grátis e depois são cobradas |
| `IA_URL` | `http://ia:5000` | Container `ia` (Gemini). Deixe vazio para desligar lições, curadoria e descoberta de fontes |
| `IA_CURADORIA` | `1` | `0` (ou vazio) desliga só a curadoria automática do Radar, para poupar a cota. Lições e "Procurar fontes novas" continuam |
| `IA_CURADORIA_MAX_DIA` | `8` | Máximo de chamadas do curador por dia (cada uma resume até 20 itens). O contador e o cooldown ficam em `data/estudos/curadoria.json` |
| `IA_CURADORIA_LOTE_MIN` | `5` | Itens sem resumo que o curador espera juntar antes de chamar a IA (ou 12 h do mais antigo) |
| `IA_DESCOBERTA` | `0` | `1` liga a descoberta semanal automática de fontes. Desligada, só o botão *Procurar fontes novas* chama a IA |
| `ESTUDOS_RETENTION_DAYS` | `14` | Dias de itens do Radar guardados |
| `BIBLIOTECA_PRESELECAO` | veja "Biblioteca" | Documentações baixadas sozinhas na subida, separadas por vírgula. Vazio desliga o download automático |
| `DEVDOCS_URL` | `https://devdocs.io` | Catálogo da DevDocs |
| `DEVDOCS_DOCS_URL` | `https://documents.devdocs.io` | Onde ficam os arquivos de cada documentação |

### Fontes: `config/fontes.json`

Cada fonte é um feed RSS ou Atom oficial:

```json
{ "id": "g1-politica", "nome": "g1", "regiao": "nacional", "area": "geral", "idioma": "pt", "url": "https://g1.globo.com/rss/g1/politica/" }
```

- `regiao`: `nacional` ou `global`
- `area`: `tecnologia`, `geral` ou `mercado`
- `"ativo": false` desliga a fonte sem apagar
- `"tags": ["ia"]` força uma tag em tudo daquela fonte

O painel **Fontes**, na lateral, mostra quais feeds estão funcionando e o erro dos que falharam. Se um veículo mudar o endereço do RSS, é só corrigir aqui e clicar em **Atualizar**. Não precisa reiniciar.

### Tags: `config/tags.json`

As tags são definidas por termos, sem diferenciar acento. Um termo escrito com alguma letra maiúscula (`IA`, `AI`, `Meta`, `Fed`) casa respeitando a caixa, para não confundir com palavras comuns como "aí" ou "meta". O bloco `combinacoes` cria as tags cruzadas.

### Filtros: `config/filtros.json`

Corta o que não interessa (entretenimento, reality, guias de compra, publicidade). `urlContem` descarta seções inteiras de um site pelo endereço da matéria (ex.: `tecnoblog.net/achados/`), o jeito mais seguro. `termos` casa no título e no resumo com a mesma regra das tags. Evite termos genéricos: `Fazenda` sozinho pegaria o Ministério da Fazenda. O painel Fontes mostra quantas notícias cada fonte teve filtradas. Mudanças valem na próxima coleta, inclusive para o que já estava salvo; favoritos nunca são apagados.

### Cotações: `config/cotacoes.json`

Cada ativo usa o símbolo do Yahoo Finance (o mesmo da URL em finance.yahoo.com):

```json
{ "id": "petr4", "nome": "Petrobras", "simbolo": "PETR4.SA", "casas": 2 }
```

- Índices começam com `^` (`^BVSP`, `^GSPC`) e aparecem sem moeda
- Moedas: `BRL=X` (dólar), `EURBRL=X` (euro); ações brasileiras terminam em `.SA`
- `casas`: casas decimais (padrão 2); `"ativo": false` esconde sem apagar
- Símbolo errado aparece com `—` e o erro no tooltip. Vale na próxima consulta, sem reiniciar.

### Fontes do Radar: `config/estudos-fontes.json`

O Radar tem catálogo próprio (as notícias usam `config/fontes.json`). O arquivo é relido a cada volta do relógio, sem reiniciar. Exemplo:

```json
{ "id": "php-net", "nome": "php.net", "familia": "docs-oficiais", "tema": "php", "tipo": "rss", "idioma": "en", "url": "https://www.php.net/feed.atom", "intervalMin": 360 }
```

- `tipo`: `rss` (padrão; feed RSS ou Atom, inclusive canais do YouTube), `stackexchange` (API do Stack Exchange, perguntas mais votadas por tag) ou `cisa-kev` (catálogo de vulnerabilidades exploradas da CISA, em JSON)
- `tema`: `php`, `arquitetura`, `ia`, `azure`, `seguranca`, `web`, `dados`, `devops`, `carreira` ou `geral`; é o que casa com os pesos de `temas` no perfil
- `familia`: `docs-oficiais`, `engenharia`, `comunidade`, `ia`, `azure`, `gov-seguranca`, `padroes-pesquisa`, `video`, `pt-br` ou `ferramentas`
- `intervalMin`: minutos entre uma coleta e outra da fonte (padrão 60; 120 no Reddit)
- `peso`: soma (ou subtrai, se negativo) pontos na relevância de tudo o que vem dessa fonte
- `alternativas`: endereços de reserva, tentados na ordem se o principal falhar (com o mesmo `tipo`)
- `idioma`: `en` ou `pt`; `"ativo": false` desliga a fonte sem apagar

O Reddit precisa de `www.reddit.com` (o `old.reddit.com` manda para o login) e o Stack Overflow só funciona pela API (`tipo: stackexchange`), porque o RSS dele responde 403.

As fontes que você aprova a partir das sugestões da IA ficam em `data/estudos/fontes-extras.json`, no volume de dados, porque `config/` entra no container somente leitura. O Radar junta as duas listas; se um `id` repetir, vale o do `config/`.

### Perfil do Radar: `config/perfil.json`

Ordena o *Para você*. Relido a cada pedido do Radar, sem reiniciar. `temas` dá o peso de cada tema e `palavras` dá pontos para cada palavra ou expressão que aparece no título ou no resumo (palavra inteira; cada uma conta uma vez). Valor 0 neutraliza e negativo faz o item descer.

A regra da caixa nos termos: escreva em **minúsculas** para casar com qualquer caixa e sem diferenciar acento (`laravel` casa Laravel e LARAVEL). Um termo com alguma **maiúscula** (`IA`, `Claude`, `Node`, `SOLID`) só casa com essa grafia, o que serve quando a minúscula seria ambígua (`ia` é uma palavra comum em português). Não escreva o mesmo termo nas duas grafias, senão ele conta duas vezes. Plural é outra palavra: liste os dois (`llm`, `llms`).

### IA no hub

A IA é **opcional** e usa a API do Gemini, no container `ia` (`agora-ia`), um HTTP mínimo sem dependências. Para ligar:

1. Crie uma chave em https://aistudio.google.com/apikey.
2. Cole em `GEMINI_API_KEY` no `.env` (ele já está no `.gitignore`; nunca faça commit dela).
3. Rode `docker compose up -d --build ia app`.

A assinatura Google AI Pro (do app Gemini) **não** dá cota de API: a chave usa o plano gratuito do AI Studio, a menos que o projeto dela tenha faturamento. No gratuito não há cobrança; quando a cota acaba, o Gemini recusa (erro 429) até a meia-noite do Pacífico. No gratuito o Google pode usar o que é enviado para melhorar os produtos dele.

Com ela, o hub faz três coisas:

- **Lições** ("Estudar isto"), em fila, uma por vez, no `gemini-3.6-flash` (1–3 min). Se ele estiver sobrecarregado, sem cota ou passar de 200 s, a lição sai no `gemini-3.5-flash-lite` (reserva, ~40 s). O Gemini lê o link do post (contexto de URL, grátis); a Busca Google só entra com `GEMINI_BUSCA=1`.
- **Curadoria:** resumo em 3 linhas e nota para os itens sem resumo do top 40 do *Para você*, em lotes de até 20, com o modelo leve. Relógio próprio: uma volta logo depois da primeira coleta e depois a cada 6 h, nunca a cada coleta. Espera juntar 5 itens (ou 12 h do mais antigo), faz no máximo `IA_CURADORIA_MAX_DIA` chamadas por dia, tenta cada item no máximo 2 vezes (24 h entre elas) e, se a IA falhar, espera 1 h. Contador e espera sobrevivem ao reinício (`data/estudos/curadoria.json`).
- **Descoberta de fontes:** o botão *Procurar fontes novas* pede feeds nos temas do catálogo (com `IA_DESCOBERTA=1`, também uma vez por semana, sozinho; o padrão é desligado para poupar a cota). Sugestões com endereço local, IP privado ou nome de container são descartadas; o app confere se cada um lê pelo menos um item e só então propõe. Na Biblioteca, em *Fontes*, você aprova com um clique (a fonte vai para `data/estudos/fontes-extras.json`) ou recusa (não volta a ser sugerida).

Tudo isso gasta a cota da chave. Para poupar, use `IA_CURADORIA=0` (desliga só a curadoria automática; lições e descoberta continuam) ou baixe `IA_CURADORIA_MAX_DIA`. A descoberta automática já nasce desligada (`IA_DESCOBERTA=0`). `IA_URL=` vazio desliga tudo. **Sem a chave, o Radar, a Biblioteca, a busca e os guardados funcionam normalmente**; só os botões da IA ficam apagados, com a explicação de como ligar.

### Uso da IA (IA-USO)

O selo do topo mostra quanto resta hoje no modelo principal ("IA: restam 17 de 20 hoje", com barrinha; no celular, só "17/20") e fica âmbar perto do limite e vermelho quando esgota. Ele leva à feira **Uso da IA** na lateral, que tem, de cima para baixo:

- **Cota de hoje (IA-COTA):** um cartão por modelo, com o papel dele (lições e fontes, reserva, curadoria), quantos pedidos restam (número grande), a barra do quanto já foi usado do limite do dia, o estado com ícone (✓ com folga, ⚠ perto do limite, ✕ esgotado) e o limite por minuto.
- **Tokens por dia (IA-DIAS):** gráfico de colunas dos últimos 14 dias, entrada (pergunta + links lidos) embaixo e saída (resposta + raciocínio) em cima. Passar o mouse ou tocar numa coluna mostra os números do dia; "Ver em tabela" traz os mesmos números em tabela.
- **Tokens e custo de hoje (IA-HOJE):** por modelo, pedidos (com erros e recusas por cota), tokens de entrada e de saída, buscas e custo estimado.
- **Mês (IA-MES)** e **Recusas por cota (IA-RECUSAS)**.

Funciona no celular: as tabelas viram cartões e o gráfico mostra um rótulo de dia sim, outro não.

- O dia é o do Pacífico, como a cota diária do Google (zera às 05:00 de Brasília, 04:00 no horário de verão de lá).
- Pedido que dá erro (503, tempo esgotado) **também gasta cota**. Por isso o modelo principal tenta uma vez só e, se falhar, a lição vai para a reserva.
- O Ágora só vê o que ele mesmo pediu. A cota é do projeto da chave e soma seus outros apps: o total de verdade fica em https://aistudio.google.com/usage.
- Preços e limites em `config/ia.json` (relido a cada consulta). Os limites do plano gratuito já estão lá, conferidos em 15/12/2026 em https://aistudio.google.com/rate-limit: 3.6 e 3.8 Flash com 20 pedidos por dia e 5 por minuto, 3.5 Flash Lite com 500 por dia e 15 por minuto. Se o Google mudar, atualize `limitePedidosDia` e `limitePedidosMinuto`. `orcamentoMensalUsd` avisa em 80% do custo do mês; `plano: "pago"` tira o aviso de que o custo é só estimativa.
- O uso fica em `data/ia/uso.json` (cerca de 2 meses).

### Biblioteca

Na primeira subida, em segundo plano e uma por vez, o hub baixa estas documentações da DevDocs: `php`, `laravel~5.6`, a versão mais nova de `laravel`, `javascript`, `node`, `http`, `git`, `docker`, `postgresql`, `mysql` (se existir na DevDocs), `typescript`, `bash`, `nginx` e `redis`. As que já estão prontas são puladas. Para mudar a lista, use `BIBLIOTECA_PRESELECAO` (separada por vírgula, no formato da DevDocs, como `laravel~5.6`); vazia, desliga o download automático. As outras documentações ficam no gerenciador da Biblioteca. Só dá para instalar o que está no catálogo da DevDocs, e só dá para remover o que está instalado.

O índice da busca é mantido sem atrapalhar as Notícias: cada notícia ou item do Radar novo entra em lotes, depois que a coleta já avisou o painel; na subida só entra o que ainda falta; e o que a limpeza apaga (3 dias de notícias, 14 do Radar) sai da busca junto.

Os dados ficam no volume, em `data/biblioteca/`:

```
data/biblioteca/
  docs/<slug>/     db.json e index.json de cada documentação baixada
  indice.db        índice SQLite (FTS5) da busca única: documentação, Radar, lições e notícias
data/estudos/      itens do Radar, fila.json, guardados.json, licoes/, fontes-extras.json, fontes-sugeridas.json e curadoria.json
```

Para tirar uma documentação, use *Remover* no gerenciador. O HTML das páginas é limpo no servidor antes de aparecer no leitor.

## Feiras

Cada feira é uma entrada em `public/js/state/feiras.js`; rota (`#/<feira>/<subgrupo>`, ex.: `#/noticias/global`, `#/estudos/radar`), lateral e container saem desse registro. Para criar outra: registrar a entrada (com `uid`, o ID visível) e escrever a view dela em `public/js/components/`. Os detalhes estão no CLAUDE.md, seção "Feiras".

## Estrutura

Backend em camadas (as de dentro não conhecem as de fora):

```
src/
  domain/          regras puras, sem I/O: notícia, link, texto, tags, filtro, matéria, edição, relevância, agrupamento, ritmo por fonte
  application/     casos de uso com dependências injetadas: coletar, limpar, traduzir
                   manchetes e matéria, ler matéria, favoritos, lidas, cotações, feed, redação (orquestra tudo);
                   Feira de Estudos: Radar, relógio por fonte, fila de lições, guardados, curador,
                   descoberta de fontes, Biblioteca e índice de busca
  infrastructure/  mundo externo: RSS, Stack Exchange, CISA, Readability, LibreTranslate, Piper, Yahoo Finance,
                   container `ia` (Gemini), uso da IA, DevDocs, índice SQLite FTS5, limpeza do HTML da doc, arquivos JSON, config
  interface/       HTTP (rotas Express finas, tempo real por SSE) e relógios (edição, ao vivo)
  shared/          utilitários genéricos (pool de concorrência, hora no fuso)
  server.js        composição: cria as peças e liga umas nas outras
```

Front-end em módulos ES, sem build:

```
public/js/
  main.js          liga os eventos da tela aos hooks e inicia
  state/feiras.js  registro das feiras (lateral); state/routes.js: rotas por hash, puras
  hooks/useRouter.js  aplica a rota: lateral, voltar/avançar e F5
  components/      pedaços de tela (Card, Reader, Section, LiveList…): recebem dados, devolvem HTML;
                   StudiesHot (Radar), Lesson, Library (Biblioteca) e AiUsage (Uso da IA)
  hooks/           ações e efeitos (useArticle, useFilters, useLive, useEstudos, useLibrary…): mudam o estado e redesenham
  state/           estado único, seletores puros e idioma por seção
  views/render.js  desenha o estado na tela
  services/        API e canal ao vivo
  player/          leitor em voz alta (motores Piper e navegador, vozes, frases, barra)
  core/ lib/       DOM, HTML, formatação, preferências e busca
voz/               container da voz local (Piper + servidor HTTP em Python)
ia/                container da IA (API do Gemini atrás de um HTTP mínimo, sem dependências)
config/            fontes.json, tags.json, filtros.json, cotacoes.json, estudos-fontes.json, perfil.json e ia.json
data/              (volume, fora do git) notícias, favoritos, estudos/, biblioteca/ e ia/
```

## Testes

`npm test` roda tudo (~10 s):

- `test/unit/`: domínio, casos de uso (com dependências falsas em memória) e partes puras do front.
- `test/api.regression.test.js`: sobe o painel de verdade contra um "mundo externo" falso (feeds RSS/Atom, páginas, LibreTranslate, Piper e Yahoo Finance) e confere cada rota da API.
- `test/e2e.regression.test.js`: abre o painel no Chrome headless (puppeteer-core, usando o Chrome instalado) e testa abas, Tradutor, busca, leitor, favoritos, lidas, cotações, Fontes e PLAYER. Sem Chrome, é pulado; para indicar outro caminho, use `CHROME_PATH`.
- `test/ia.regression.test.js`: sobe o container `ia` contra uma API do Gemini falsa (esquema JSON, recusa do esquema com ferramentas, 429, resposta cortada, cancelamento).
- `test/ia-radar.regression.test.js` e `test/ia-uso-ui.regression.test.js`: curadoria, descoberta, lições e o painel Uso da IA contra o `ia` falso.

Os testes de regressão não importam nada de `src/`, então valem para qualquer reorganização interna.

## Desenvolvimento sem Docker

```bash
npm install
LT_URL= npm start     # sem tradutor
npm test
```

## Commits

O projeto segue o padrão `prefixo: descrição`:

- `feat:` funcionalidade nova
- `fix:` correção
- `style:` visual ou CSS
- `refactor:` reorganização sem mudar o comportamento
- `docs:` documentação
- `test:` testes
- `chore:` manutenção, dependências e config

## Próximos passos (ideias)

- Camada opcional de IA também nas notícias (resumos melhores e tradução de mais qualidade)
- Notificações do sistema para notícias quentes
- Feira de Estudos: revisão e cartões, trilhas e simulados, laboratório e leitura dos projetos do trabalho
