# Radar e Biblioteca Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the "Em alta" MVP into the Radar (80+ sources, per-source pacing, relevance ranking, story grouping, save-for-work, queued lessons) and build the Biblioteca (DevDocs offline docs, FTS5 unified search, saved items, source catalog with Claude-suggested sources).

**Architecture:** This builds on branch `feat/radar-biblioteca`, which is a copy of the MVP `spike/estudos-em-alta`.
- **Pure domain functions:** score, grouping, source pacing.
- **Application use cases:** collection scheduler, lesson queue, library download/index, search, curator, source discovery.
- **Infrastructure adapters:** RSS, Stack Exchange, CISA KEV, DevDocs, `node:sqlite` FTS5, the `ia` client.
- **HTTP routes:** under `/api/estudos/*` and `/api/biblioteca/*`.
- **Front-end:** the Feira de Estudos gets the subgroups `radar` and `biblioteca`, each with its own pure view, and hooks for data and actions.

**Tech Stack:**
- Node 22 (Express, `node:sqlite` FTS5)
- vanilla ES modules front-end
- `node:test`, puppeteer-core e2e
- Docker Compose (services `app`, `ia`)

**Spec:** `docs/superpowers/specs/2026-10-22-radar-biblioteca-design.md`

## Global Constraints

- **Language:** commits in Portuguese, `prefixo: descrição`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. All UI copy is in Portuguese. Run `npm test` before each commit.
- **Code style:**
  - small functions, no nested `if`, early return
  - components are pure; hooks change state
  - follow the "Feiras" recipe in CLAUDE.md
- **Tests never hit the real network.** External services are faked in `test/support/ambiente.js`.
- **Clean output:** the app and the tests run Node with `--disable-warning=ExperimentalWarning`, and test output stays pristine.
- **Data and volumes:** new data lives under `data/estudos/` and `data/biblioteca/`. Never rename volumes, never run `docker compose down -v`.
- **Routes:** `#/estudos/radar` and `#/estudos/biblioteca`. The old `#/estudos/em-alta` resolves to `radar`.
- **IDs:** `EST-RADAR`, `EST-RADAR-01`…, `EST-BIB`, `EST-BIB-BUSCA`, `EST-BIB-DOCS`, `EST-BIB-GUARD`, `EST-BIB-FONTES`. Existing IDs never change.
- **Score:** recency half-life is 3 days. Grouping: Jaccard ≥ 0.6 on significant words, accent-folded, stopwords removed, within 72 h, across different sources; or same normalized link.
- **No paywall bypass, no pirated material.** The Claude is optional everywhere. `ANTHROPIC_API_KEY` is never passed to `ia`.
- **Feira de Notícias unchanged:** its behaviour and its tests stay as they are.

## Review Focus

1. **A source that is slow, down, rate-limited or returns garbage** (HTML instead of XML, empty JSON) must never block the others or the UI. Its status says what happened, and the last good items stay. *Covered in Task 1, adapter and scheduler tests.*
2. **DevDocs download interrupted mid-way, or the disk is full.** No half-indexed docset may appear as ready. Re-download resumes cleanly. *Covered in Task 4: atomic temp dir + rename, index in a transaction.*
3. **Search input with FTS5 syntax characters** (`"`, `*`, `-`, `:`, `(`, `NEAR`) or empty: no 500. User text is escaped into a safe MATCH query. *Covered in Task 4.*
4. **Lesson queue across restarts and duplicates.** Clicking twice, or on the same story from two sources, queues it once. A job stuck "running" at restart is retried. *Covered in Task 3.*
5. **Claude returns malformed JSON or times out** in the curator, discovery or lessons. The item stays usable without summary, and an error shows only where relevant. *Covered in Task 6.*

---

### Task 1: Fontes ilimitadas: tipos, ritmo por fonte, catálogo 80+ e Radar renomeado

**Files:**
- Create: `src/infrastructure/feeds/stackexchange-reader.js`, `src/infrastructure/feeds/cisa-kev-reader.js`, `src/infrastructure/feeds/source-readers.js` (dispatch by `tipo`), `src/domain/source-pacing.js`, `src/application/study-scheduler.js`
- Modify:
  - `config/estudos-fontes.json` (new schema, 80+ sources)
  - the study collection wiring in `src/server.js`
  - `src/application/collect-news.js`, only if a hook is needed for per-source selection
  - registry `public/js/state/feiras.js` (sub `radar`, alias `em-alta`)
  - `public/js/state/routes.js` (alias support)
  - Estudos view and hook
- Test: `test/unit/domain.test.js`, `test/unit/application.test.js`, `test/api.regression.test.js` (fake Stack Exchange and CISA endpoints in `ambiente.js`), e2e route alias

**Interfaces:**
- Produces:
  - `readSource(fonte) -> Promise<entry[]>`, where `entry` has the same shape `rss-feed-reader` returns today: `{ title, link, summary, date, image? }`
  - `dueSources(fontes, statusById, now) -> fonte[]` (pure): a source is due when `now - lastFetchAt ≥ intervalMin`; never-fetched sources are due; a 429 with a known reset is due only after it
  - `createStudyScheduler({ collectSome, fontes, now, tickMs }) -> { start(), runNow(force?) }`
- Source extras: `readStudySources()` merges `config/estudos-fontes.json` with `data/estudos/fontes-extras.json`, deduplicated by id.

- [ ] **Step 1: Write failing tests.**
  - `dueSources` honours intervals and the 429 reset.
  - The Stack Exchange adapter maps `items[]` (`title`, `link`, `creation_date`, `score`, `tags`) to entries and decodes HTML entities in titles.
  - The CISA adapter maps `vulnerabilities[]` (`cveID`, `vulnerabilityName`, `shortDescription`, `dateAdded`) to entries, with link `https://nvd.nist.gov/vuln/detail/<cveID>`.
  - The dispatcher picks the reader by `tipo`, defaulting to `rss`.
  - The API regression: a fake Stack Exchange source and a fake CISA source show up in `/api/estudos/feed` with `ok` status.
  - e2e: `#/estudos/em-alta` lands on `#/estudos/radar`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The scheduler ticks every minute and collects only the due sources.
  - Atualizar forces all sources except Reddit sources fetched less than 30 min ago (keep the MVP rule).
  - Default `intervalMin` is 60; Reddit uses 120; slow official docs blogs use 360.
- [ ] **Step 4: Fill the catalog.**
  - Fill `config/estudos-fontes.json` with 80+ sources across the families in the spec: official docs blogs, engineering blogs, community, IA/Claude, Azure, gov/security, standards/research, video, pt-BR, tools.
  - Use a small script in the scratchpad to fetch and parse every candidate URL with the app's own readers.
  - Keep only sources that parse with ≥1 item. Record dropped candidates and why in the report.
  - Candidate pool to start from (all verified 200 by the controller on 22/10):
    - gov.br Governo Digital `https://www.gov.br/governodigital/pt-br/noticias/RSS`
    - CERT.br `https://www.cert.br/rss/certbr-rss.xml`
    - CISA advisories `https://www.cisa.gov/cybersecurity-advisories/all.xml`
    - CISA KEV `https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json` (`tipo: cisa-kev`)
    - arXiv `https://rss.arxiv.org/rss/cs.SE` (also cs.DC, cs.CR, cs.AI)
    - YouTube `https://www.youtube.com/feeds/videos.xml?channel_id=<id>`
    - Lobsters `https://lobste.rs/rss`
    - GitHub Engineering `https://github.blog/engineering/feed/`
    - Cloudflare `https://blog.cloudflare.com/rss/`
    - Netflix `https://netflixtechblog.com/feed`
    - Stripe `https://stripe.com/blog/feed.rss`
    - Thoughtworks `https://www.thoughtworks.com/rss/insights.xml`
    - Stack Exchange API `https://api.stackexchange.com/2.3/questions?order=desc&sort=votes&tagged=<tag>&site=stackoverflow&fromdate=<now-30d>&pagesize=30` (`tipo: stackexchange`; tags php, laravel, azure, software-design, microservices, node.js)
    - plus the MVP's 18
- [ ] **Step 5:** Run `npm test`. Expected: all pass.
- [ ] **Step 6: Commit** `feat: Radar com fontes ilimitadas, tipos novos e ritmo por fonte`.

### Task 2: Relevância e mesma história num card

**Files:**
- Create: `config/perfil.json`, `src/domain/relevance.js`, `src/domain/story-groups.js`
- Modify: the study feed use case and route (attach `score`, `grupo`); the Radar view and hook (tabs "Para você" / "Mais recentes", grouped cards "também em …"); `src/infrastructure/config/config-files.js` (`readPerfil`)
- Test: unit and e2e

**Interfaces:**
- `scoreItem(item, perfil, { now, groupSize, sourceWeight }) -> number`
  - Pure.
  - Theme weight + keyword hits on title/summary (accent-folded, case-insensitive; acronyms like `PHP`, `MVC` are case-sensitive, same rule as `term-matcher.js`) + `log2(groupSize)` + source weight.
  - All of it is multiplied by `0.5 ** (ageDays / 3)`.
- `groupStories(items, { now }) -> [{ lead: item, others: item[] }]`
  - Pure.
  - The lead is the item from the highest-weight source; ties go to the earliest.
- `/api/estudos/feed` items carry `score` and `grupoId`. The front groups by `grupoId`.

- [ ] **Step 1: Write failing tests.**
  - `scoreItem`: a recent PHP/Laravel item beats an old generic one, and the half-life gives exactly ×0.5 at 3 days.
  - `groupStories`: two sources with near-identical titles merge; the same title from the same source does not; items 4 days apart do not merge.
  - e2e: the "Para você" tab orders by score, "Mais recentes" by date, and a grouped card shows "também em".
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Radar ordenado pelo seu perfil e mesma história num card só`.

### Task 3: Usar no trampo e lição em fila

**Files:**
- Create: `src/application/saved-items.js`, `src/application/lesson-queue.js`, `src/infrastructure/storage/` repos for `guardados.json` and `fila.json`
- Modify: the lesson use case `src/application/study-lesson.js` (consumed by the queue); routes; front hook, Radar card (button "Usar no trampo" with a small inline form: nota, projeto optional), lesson reader (position in queue)
- Test: unit, API and e2e

**Interfaces:**
- `createSavedItems({ repo, items, now }) -> { list(), save(id, { nota, projeto? }), remove(id) }`. It saves a full copy of the item, so the saved entry survives retention.
- `createLessonQueue({ repo, generate, now }) -> { enqueue(id) -> { status, posicao }, status(id), start() }`
  - Single worker.
  - Dedupe by item id and by `grupoId`.
  - On start, a job left `running` resets to `queued`.
  - Results go to the existing lesson cache.
- Routes:
  - `POST /api/estudos/licao/:id` now enqueues and returns `202 { status, posicao }`, or `200` with the cached lesson.
  - `GET /api/estudos/licao/:id` returns `{ status, posicao }` or the lesson.
  - `GET`, `PUT` and `DELETE` on `/api/estudos/guardados[/:id]`.

- [ ] **Step 1: Write failing tests.**
  - Queue: dedupe, order, recovery of a running job at restart, an error marks the job failed and does not block the next one.
  - Saved items: a saved item survives pruning.
  - API: enqueue returns a position; saved-items CRUD.
  - e2e: "Usar no trampo" saves with a note; "Estudar isto" shows the queue position (fake `ia` slow).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Usar no trampo e lições em fila no Radar`.

### Task 4: Biblioteca: DevDocs offline, índice FTS5 e busca única (backend)

**Files:**
- Create: `src/infrastructure/library/devdocs-client.js`, `src/infrastructure/library/search-index.js` (`node:sqlite`), `src/domain/fts-query.js`, `src/application/library.js`
- Create: `src/interface/http/routes/library.js`
- Modify:
  - `src/server.js` (wiring; preselected docsets download in background, one at a time)
  - `package.json` scripts (start and test with `--disable-warning=ExperimentalWarning`)
  - `Dockerfile` CMD (same flag)
  - `test/support/ambiente.js` (fake DevDocs: `docs.json`, a tiny docset with 3 pages)
- Test: unit, API

**Interfaces:**
- `toFtsQuery(text) -> string | null`
  - Pure.
  - Splits words, quotes each as a phrase token, joins with AND.
  - Empty or only symbols returns `null`.
- `createSearchIndex(file) -> { indexDocset(slug, pages[]), removeDocset(slug), indexItems(kind, items[]), search(text, { kinds?, limit }) -> [{ kind, ref, titulo, trecho, docset? }] }`
  - `trecho` uses FTS5 `snippet()` with `<mark>`.
- `createLibrary({ devdocs, index, dir, events }) -> { catalog(), installed(), install(slug), remove(slug), page(slug, path), search(q, opts), ensurePreselected() }`
  - `install` downloads `db.json` + `index.json` into `dir/<slug>.tmp`, indexes inside one transaction, then renames to `dir/<slug>`.
  - Status is `downloading|indexing|ready|error`.
- `GET /api/biblioteca/docs` returns catalog + installed with status.
- `POST /api/biblioteca/docs/:slug` installs; `DELETE /api/biblioteca/docs/:slug` removes.
- `GET /api/biblioteca/docs/:slug/pagina?path=…` returns the page HTML sanitized: strip `script`/`style`/`on*` attributes, rewrite internal links to `#/estudos/biblioteca?doc=<slug>&p=<path>`, handled in the front.
- `GET /api/biblioteca/busca?q=…&tipos=docs,radar,licoes,noticias`.
- Radar items, lessons and news are re-indexed after each collection/lesson (upsert by ref).

- [ ] **Step 1: Write failing tests.**
  - `toFtsQuery` with `"`, `*`, `-`, `NEAR`, `:` and empty input.
  - Index: index a fake docset, search finds a page with a snippet, removing the docset removes its hits.
  - An interrupted install (fake throws mid-way) leaves no ready docset and no temp leftovers after retry.
  - API: install the fake docset, it reaches `ready`, search returns it, page returns sanitized HTML.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Biblioteca com documentação offline e busca única`.

### Task 5: Biblioteca na tela

**Files:**
- Create: `public/js/components/Library*.js` (search, results, doc reader, docset manager, saved items, source catalog), `public/js/hooks/useLibrary.js`
- Modify: registry (sub `biblioteca`), styles, Estudos view switch by `sub`
- Test: unit for the components, e2e

**Interfaces:**
- Library view sections:
  - **Busca:** one box, with filters by kind.
  - **Documentação:** installed docsets with status and progress; catalog with filter and "Baixar".
  - **Leitor:** a page with internal navigation.
  - **Guardados:** from Task 3, with note and project.
  - **Fontes:** all sources, family, status, last fetch, interval.
- The reader opens via `?doc=&p=`, kept in the component state.

- [ ] **Step 1: Write failing e2e tests.**
  - Search "eager" finds the fake doc page and opens it in the reader.
  - An internal link navigates inside the reader.
  - Guardados lists an item saved in the Radar.
  - Fontes lists the fake sources with status.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Do a screenshot check at 1920 and 900.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Biblioteca na tela com busca, leitor, guardados e fontes`.

### Task 6: Claude curador, descobridor de fontes e lição com a documentação

**Files:**
- Modify: `ia/server.js` (`POST /curar`, `POST /descobrir-fontes`, `trechosDoc` in `/licao`), `src/infrastructure/ai/claude-ia-client.js`
- Create: `src/application/study-curator.js`, `src/application/source-discovery.js`
- Modify: the Fontes section (suggested sources: approve/reject); Radar cards (summary in 3 lines when present); the fake `ia` in `ambiente.js`
- Test: unit, API, e2e

**Interfaces:**
- `/curar`:
  - Input: `{ itens: [{ id, titulo, resumo, fonte, tema }] }`, at most 20 per call.
  - Output: `{ itens: [{ id, resumo3, nota0a10 }] }`.
  - The curator runs after each collection for the top 40 unsummarized items by score.
  - The `nota0a10` blends into `score` as `score * (0.5 + nota/10)`.
- `/descobrir-fontes`:
  - Input: `{ temas, existentes: [url] }`.
  - Output: `{ fontes: [{ nome, url, tema, familia, motivo }] }`.
  - The app validates each URL with the readers, then stores suggestions in `data/estudos/fontes-sugeridas.json`.
  - Approve moves a suggestion to `fontes-extras.json`.
  - Runs weekly and on demand.
- Lesson: before enqueuing, search the library for the item title keywords. Pass up to 3 snippets with `{ docset, path, titulo, texto }`. The `ia` prompt says to prefer the docset version matching the profile (Laravel 5.6, PHP 7.1) and to cite pages.
- Every Claude failure is logged and shown only on the relevant control. Malformed output is ignored.

- [ ] **Step 1: Write failing tests.**
  - Curator merges summaries and adjusts the score; malformed output is ignored.
  - Discovery validates and stores only parseable feeds; approve and reject work.
  - The lesson request carries `trechosDoc` (fake `ia` records it).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Claude como curador e descobridor de fontes, e lição citando a documentação`.

### Task 7: Docs e entrega (controller)

- [ ] README and CLAUDE.md: Radar, Biblioteca, profile, sources, `data/` layout, how to add sources.
- [ ] Final whole-branch review, then merge `feat/radar-biblioteca` into `main` (it includes the spike).
- [ ] Rebuild `app` and `ia`, then verify:
  - at least 80 sources, with 90% or more ok
  - preselected docs ready
  - a search for "eloquent eager loading" finds Laravel 5.6
  - news unchanged
- [ ] Push `main`.
