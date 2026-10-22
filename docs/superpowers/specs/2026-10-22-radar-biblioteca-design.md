# Feira de Estudos: Radar e Biblioteca ilimitados

Data: 22/10/2026 · Estado: decidido pelo Vinicius ("manda lenha"), sem rodada de aprovação; as decisões de como fazer são do Claude e estão marcadas.

## Intenção

O Vinicius quer estudar no tempo ocioso e "absorver conhecimento ilimitado" de tecnologia. Isso inclui:
- PHP e Laravel, que são o trabalho dele
- arquitetura de software, onde quer se especializar
- IA e Claude
- Azure
- segurança, governo e padrões

A Feira de Estudos funciona como uma newsletter que vira curso. Esta fase constrói as duas peças de conteúdo:

- **Radar:** o que está quente, de muitas fontes, ordenado pelo que importa para ele.
- **Biblioteca:** conhecimento de referência baixado para dentro da Ágora, com busca única em tudo.

Este é o terceiro passo depois do MVP `spike/estudos-em-alta`, que provou o "Em alta" e a lição do Claude. O código do MVP vira a base, com testes. As outras fases (Hoje/Revisão, Trilhas/Simulados, Laboratório, Meu trampo, Carreira) vêm depois. A visão completa está em https://claude.ai/artifact/JacqkNFHw2b8MtAd7ZLw9n.

## Objetivos

1. **Mais de 80 fontes** em famílias: documentação oficial, blogs de engenharia, comunidade, IA e Claude, Azure, governo e segurança, padrões e pesquisa, vídeo, em português e ferramentas. Toda fonte é conferida no ar antes de entrar.
2. **Tipos de fonte além de RSS:** API do Stack Exchange (perguntas mais votadas por tag) e o catálogo de vulnerabilidades exploradas da CISA (JSON). Canais do YouTube entram como RSS.
3. **Ritmo por fonte:** cada fonte tem o seu intervalo. O Reddit vai devagar. Nenhuma fonte trava as outras.
4. **Relevância sem IA:**
   - O Radar ordena por uma nota calculada a partir de `config/perfil.json` (temas e palavras-chave com peso), recência, peso da fonte e quantas fontes falam da mesma história.
   - O Radar tem duas abas: "Para você" (pela nota) e "Mais recentes".
5. **Mesma história, um card:** itens de fontes diferentes sobre o mesmo assunto viram um card, com "também em X, Y".
6. **Usar no trampo:** guarda o item com uma nota do Vinicius (e o projeto, opcional). Os itens guardados aparecem na Biblioteca.
7. **Lição em fila:**
   - "Estudar isto" entra numa fila persistente.
   - Um trabalhador gera uma lição por vez.
   - A tela mostra a posição na fila.
   - A fila sobrevive a reinício.
8. **Biblioteca offline:**
   - Documentações completas baixadas da DevDocs, com versões: PHP, Laravel 5.6 e a mais nova, Node, JavaScript, HTTP, Git, Docker, PostgreSQL, MySQL, TypeScript, Bash, Nginx, Redis e outras.
   - Leitor de página.
   - Gerenciador para baixar, atualizar e remover documentações.
9. **Busca única:** uma caixa que procura em documentação, Radar, lições e notícias. Usa SQLite FTS5 nativo do Node 22 (`node:sqlite`).
10. **O Claude no Radar e na Biblioteca** (tudo opcional, com o resto funcionando sem ele):
    - Curador: resumo em 3 linhas em português e nota de relevância para os melhores itens novos, em lote.
    - Descobridor de fontes: toda semana procura feeds novos sobre os temas do perfil e propõe. O Vinicius aprova com um clique.
    - Lição com a documentação local: ela recebe trechos da documentação baixada na versão certa e cita a página.

## Fora do escopo desta fase

- Hoje, Revisão, cartões, Trilhas, Simulados, Laboratório, Meu trampo (leitura dos projetos e Azure DevOps) e Carreira.
- Reddit pela API autenticada (precisa de app registrado; fica anotado).
- Livros abertos completos e transcrição de vídeo (fica anotado para a Biblioteca 2).

## Anti-objetivos

- Contornar paywall (regra do projeto desde a Feira de Notícias) ou baixar material pirata. Matéria fechada entra com título e resumo, e curso pago entra como sugestão.
- Ser bloqueado pelas fontes por excesso de pedidos: cada fonte respeita o ritmo dela e os cabeçalhos de limite.
- Deixar a Feira de Notícias mais lenta ou mais pesada: coleta, índice e downloads ficam fora do caminho dela.
- Perder dados: tudo novo fica em `data/estudos/` e `data/biblioteca/`, no mesmo volume, e os volumes não mudam de nome.
- Mostrar o Claude como obrigatório: sem token, os botões dele ficam apagados e explicam como ligar.

## Decisões (do Claude)

- **Subgrupos da Feira de Estudos:** `radar` (Radar) e `biblioteca` (Biblioteca). O endereço antigo `#/estudos/em-alta` cai no Radar.
- **Catálogo de fontes:**
  - Fica em `config/estudos-fontes.json`, com os campos `{ id, nome, familia, tema, tipo, url, alternativas?, idioma, intervaloMin?, peso?, ativo? }`.
  - `tipo`: `rss` (padrão), `stackexchange` ou `cisa-kev`.
  - `tema`: `php`, `arquitetura`, `ia`, `azure`, `seguranca`, `web`, `dados`, `devops`, `carreira` ou `geral`.
  - Fontes aprovadas a partir das sugestões do Claude ficam em `data/estudos/fontes-extras.json`, porque `config/` entra no container somente leitura. As duas listas são juntadas.
- **Perfil:** `config/perfil.json` guarda os temas com peso e as palavras-chave com peso. Valores iniciais: PHP 7.1, Laravel 5.6, Azure, arquitetura, microsserviços, Node, Claude, LGPD, segurança. É editável e relido sem reiniciar.
- **Nota:** é uma função pura do domínio, testada. Recência decai pela metade a cada 3 dias.
- **Agrupamento:** mesmo link normalizado ou títulos parecidos (Jaccard das palavras significativas ≥ 0,6, sem acento e sem palavras vazias) entre fontes diferentes, em até 72 h.
- **Biblioteca:**
  - `data/biblioteca/docs/<slug>/` guarda o `db.json` e o `index.json` da DevDocs.
  - `data/biblioteca/indice.db` é o SQLite com FTS5. Indexa título e texto das páginas de documentação, os itens do Radar, as lições e as notícias.
  - O HTML das páginas é sanitizado antes de mostrar, e os links internos da documentação navegam dentro do leitor.
- **Documentações pré-selecionadas** (baixadas na primeira subida, em segundo plano e uma por vez): `php`, `laravel~5.6`, a versão mais nova de `laravel`, `javascript`, `node`, `http`, `git`, `docker`, `postgresql`, `mysql` (se existir na DevDocs), `typescript`, `bash`, `nginx`, `redis`. As outras ficam disponíveis no gerenciador.
- **Fila de lições:** `data/estudos/fila.json`. Uma geração por vez. A tela consulta o estado a cada 5 s enquanto há algo na fila.
- **Container `ia`:** ganha `POST /curar` (lote) e `POST /descobrir-fontes`. A lição recebe `trechosDoc` (até 3 trechos da Biblioteca na versão certa). As travas continuam: o container só tem as ferramentas WebFetch e WebSearch, e não recebe `ANTHROPIC_API_KEY`.
- **Avisos experimentais:** o `node:sqlite` emite `ExperimentalWarning`. O app e os testes rodam com `--disable-warning=ExperimentalWarning`, para a saída continuar limpa.
- **IDs visíveis:** `EST-RADAR`, `EST-RADAR-01`…, `EST-BIB`, `EST-BIB-BUSCA`, `EST-BIB-DOCS`, `EST-BIB-GUARD`, `EST-BIB-FONTES`.

## Aceite

- `npm test` passa, com testes novos para:
  - adaptadores
  - ritmo por fonte
  - nota
  - agrupamento
  - fila
  - guardados
  - índice e busca (com uma documentação falsa pequena)
  - rotas da API, contra serviços falsos (DevDocs, feeds, Stack Exchange, CISA, `ia`)
  - interface: abas do Radar, Guardar, busca e leitor da Biblioteca
- Os testes nunca acessam a rede de verdade.
- No Docker real:
  - mais de 80 fontes cadastradas, com pelo menos 90% coletando sem erro
  - as documentações pré-selecionadas baixadas e pesquisáveis
  - a busca por "eloquent eager loading" acha a página do Laravel 5.6
  - a Feira de Notícias continua igual
