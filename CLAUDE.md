# Contexto para o Claude

Projeto pessoal do Vinicius: painel de notícias local (PWA) rodando via `docker compose`. Iniciado em 16/10/2026 numa sessão do Claude (Cowork) e continuado no Claude Code CLI.

## O que o Vinicius quer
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

## Convenções
- Commits **em português** no padrão `prefixo: descrição` (`feat`, `fix`, `style`, `refactor`, `docs`, `test`, `chore`). O repositório vai para o GitHub.
- Responder em português.
- `data/` (notícias, matérias, favoritos) nunca entra no git.

## Stack
- Node 22 + Express em `src/`, em camadas: `domain/` (regras puras) → `application/` (casos de uso, dependências injetadas) → `infrastructure/` (adaptadores) e `interface/` (HTTP, SSE, relógios). `server.js` só compõe.
- Front-end em HTML/CSS/JS puro, sem build, em `public/js/`: `components/` (funções puras que devolvem HTML), `hooks/` (ações), `state/`, `views/`, `services/`, `player/`.
- Código simples: funções pequenas, sem `if` aninhado, retorno cedo.
- Configuração editável em `config/fontes.json` e `config/tags.json`. Esses arquivos são relidos a cada coleta, sem precisar reiniciar.
- Dados em JSON no volume Docker `feira-data`.
- `npm test` roda os testes unitários e os de regressão (API contra serviços falsos e interface no Chrome headless). Rodar antes de cada commit.
- Detalhes no README.md.

## Estado em 16/10/2026
- v0.1 completa, mas **nunca rodou com feeds reais**. O ambiente onde foi escrita não acessava sites de notícias nem tinha Docker.
- Primeiros passos aqui:
  1. Subir com `docker compose up -d --build`.
  2. Abrir http://localhost:8787.
  3. Conferir o painel "Fontes" e corrigir os feeds que falharem.
- **Próximas ideias:**
  - camada opcional de IA (resumos, radar de notícias quentes agrupando a mesma história de várias fontes)
  - cotações no topo
  - marcar como lida
  - notificações
