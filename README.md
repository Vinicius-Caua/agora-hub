# Ágora

Hub pessoal que roda na sua máquina como PWA. Ele reúne "feiras": áreas independentes, cada uma com seu conteúdo, escolhidas na barra lateral (vira gaveta em tela estreita). O endereço acompanha a feira aberta (`#/noticias/global`, `#/estudos`), então voltar, avançar e F5 funcionam.

- **Feira de Notícias:** o painel de notícias, descrito abaixo.
- **Feira de Estudos:** em breve.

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

## Subir

O repositório é https://github.com/Vinicius-Caua/agora-hub (`~/Documentos/Programacao/Frontend/agora-hub`). Os containers são `agora-app`, `agora-tradutor` e `agora-voz`; os volumes mantêm os nomes antigos (`feira-de-noticias-dashboard_*`), então os dados de antes continuam valendo.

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

## Feiras

Cada feira é uma entrada em `public/js/state/feiras.js`; rota (`#/<feira>/<subgrupo>`, ex.: `#/noticias/global`, `#/estudos`), lateral e container saem desse registro. Para criar outra: registrar a entrada (com `uid`, o ID visível) e escrever a view dela em `public/js/components/`. Os detalhes estão no CLAUDE.md, seção "Feiras".

## Estrutura

Backend em camadas (as de dentro não conhecem as de fora):

```
src/
  domain/          regras puras, sem I/O: notícia, link, texto, tags, filtro, matéria, edição
  application/     casos de uso com dependências injetadas: coletar, limpar, traduzir
                   manchetes e matéria, ler matéria, favoritos, lidas, cotações, feed, redação (orquestra tudo)
  infrastructure/  mundo externo: RSS, Readability, LibreTranslate, Piper, Yahoo Finance, arquivos JSON, config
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
  components/      pedaços de tela (Card, Reader, Section, LiveList…): recebem dados, devolvem HTML
  hooks/           ações e efeitos (useArticle, useFilters, useLive…): mudam o estado e redesenham
  state/           estado único, seletores puros e idioma por seção
  views/render.js  desenha o estado na tela
  services/        API e canal ao vivo
  player/          leitor em voz alta (motores Piper e navegador, vozes, frases, barra)
  core/ lib/       DOM, HTML, formatação, preferências e busca
voz/               container da voz local (Piper + servidor HTTP em Python)
config/            fontes.json, tags.json, filtros.json e cotacoes.json
```

## Testes

`npm test` roda tudo (~10 s):

- `test/unit/`: domínio, casos de uso (com dependências falsas em memória) e partes puras do front.
- `test/api.regression.test.js`: sobe o painel de verdade contra um "mundo externo" falso (feeds RSS/Atom, páginas, LibreTranslate, Piper e Yahoo Finance) e confere cada rota da API.
- `test/e2e.regression.test.js`: abre o painel no Chrome headless (puppeteer-core, usando o Chrome instalado) e testa abas, Tradutor, busca, leitor, favoritos, lidas, cotações, Fontes e PLAYER. Sem Chrome, é pulado; para indicar outro caminho, use `CHROME_PATH`.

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

- Camada opcional de IA (Claude API com chave própria), para resumos melhores, tradução de mais qualidade e um "radar" de notícias quentes que agrupe a mesma história vista em várias fontes
- Notificações do sistema para notícias quentes
