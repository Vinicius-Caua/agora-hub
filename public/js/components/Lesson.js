import { plural } from '../core/format.js';
import { esc, join, safeHref, when } from '../core/html.js';

/* ------------------------------ markdown simples ------------------------------ */

/** Negrito e `código` numa linha já escapada. */
const inline = (text) =>
  esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

const isItem = (line) => /^\s*([-*]|\d+[.)])\s+/.test(line);
const stripBullet = (line) => line.replace(/^\s*([-*]|\d+[.)])\s+/, '');

const codeBlock = (lines) => `<pre class="les-code"><code>${esc(lines.join('\n'))}</code></pre>`;

const list = (lines) => `<ul>${lines.map((l) => `<li>${inline(stripBullet(l))}</li>`).join('')}</ul>`;
const para = (lines) => `<p>${lines.map(inline).join('<br>')}</p>`;

/** Linhas seguidas de lista viram <ul>; o resto, parágrafo (ex.: "Assim:\n- a\n- b"). */
function textBlock(lines) {
  const runs = [];
  for (const line of lines) {
    const last = runs.at(-1);
    if (last && last.item === isItem(line)) last.lines.push(line);
    else runs.push({ item: isItem(line), lines: [line] });
  }
  return runs.map((r) => (r.item ? list(r.lines) : para(r.lines))).join('');
}

/** Markdown mínimo: parágrafos, **negrito**, `código`, listas com "- " e blocos ```. */
export function markdown(text = '') {
  const out = [];
  let buf = [];
  let inCode = false;
  const flush = () => {
    if (buf.length) out.push(inCode ? codeBlock(buf) : textBlock(buf));
    buf = [];
  };
  for (const line of String(text).replace(/\r/g, '').split('\n')) {
    if (line.trim().startsWith('```')) {
      flush();
      inCode = !inCode;
      continue;
    }
    if (!inCode && !line.trim()) {
      flush();
      continue;
    }
    buf.push(line);
  }
  flush();
  return out.join('');
}

/* ---------------------------------- partes ---------------------------------- */

const Head = (uid, extra = '') => `<div class="reader-head">${extra}<span class="uid">${uid}-LICAO</span></div>`;

const Part = (title, body) => `<section class="les-part"><h4>${title}</h4>${body}</section>`;

/** Posição na fila: 0 = sendo gerada agora; N = N lições na frente (ver application/lesson-queue.js). */
const queued = (entry) => entry?.status === 'queued' && entry.posicao > 0;

function Loading(uid, seconds, entry) {
  const queue = queued(entry)
    ? `<p class="est-queue" role="status">Na fila, posição ${entry.posicao}: ${plural(entry.posicao, 'lição', 'lições')} na sua frente. Ela começa sozinha quando chegar a vez.</p>`
    : entry?.status
      ? '<p class="est-queue" role="status">Gerando agora.</p>'
      : '';
  return `<div class="reader lesson">${Head(uid, queued(entry) ? 'Na fila…' : `Gerando a lição… <span class="est-elapsed">${seconds} s</span>`)}${queue}
    <div class="notice">O Claude está lendo a fonte e montando a lição, pode levar 1–2 min. Pode continuar navegando: a lição fica salva e não é gerada de novo.</div>
    <div class="skeleton"></div><div class="skeleton" style="width:92%"></div><div class="skeleton" style="width:80%"></div></div>`;
}

const Failure = (uid, error) =>
  `<div class="reader lesson">${Head(uid)}<div class="notice">${esc(error)}</div><button class="btn small" data-act="est-study-retry">Tentar de novo</button></div>`;

function Example({ linguagem, codigo, explicacao }) {
  return Part(
    `Exemplo${when(linguagem, ` <span class="lang">${esc(linguagem)}</span>`)}`,
    `<pre class="les-code"><code>${esc(codigo)}</code></pre>${markdown(explicacao)}`,
  );
}

function Exercise({ exercicio }, view) {
  const dicas = exercicio.dicas || [];
  const shown = dicas.slice(0, view.hints);
  const hintBtn = when(view.hints < dicas.length, `<button class="btn small" data-act="est-hint">Dica (${view.hints + 1} de ${dicas.length})</button>`);
  const solBtn = `<button class="btn small" data-act="est-solution" aria-pressed="${view.solution}">${view.solution ? 'Esconder solução' : 'Ver solução'}</button>`;
  return Part(
    'Exercício',
    join(
      markdown(exercicio.enunciado),
      when(shown.length, () => `<ol class="les-hints">${shown.map((d) => `<li>${inline(d)}</li>`).join('')}</ol>`),
      `<div class="les-row">${hintBtn}${solBtn}</div>`,
      when(view.solution, () => `<div class="les-solution">${markdown(exercicio.solucao)}</div>`),
    ),
  );
}

const TIPOS = { cenario: 'Cenário', codigo: 'Leia o código', bug: 'Ache o problema', comparacao: 'Compare', conceito: 'Conceito' };

/** Depois de responder, cada opção mostra por que está certa ou onde erra (lições antigas não têm). */
const OptionNote = (answered, comentario) => when(answered && comentario, () => `<p class="les-opt-note">${inline(comentario)}</p>`);

function Option(q, i, opt, answer, item) {
  const answered = answer !== undefined;
  const correta = item.correta;
  const cls = [answered && i === correta ? 'ok' : '', answered && i === answer && i !== correta ? 'bad' : ''].join(' ');
  return `<li><button class="les-opt ${cls}" data-act="est-answer" data-q="${q}" data-o="${i}" ${answered ? 'disabled' : ''}>${inline(opt)}</button>${OptionNote(answered, item.comentarios?.[i])}</li>`;
}

function Question(item, q, answer) {
  const answered = answer !== undefined;
  const right = answer === item.correta;
  return `<div class="les-q">
    ${when(TIPOS[item.tipo], () => `<span class="les-q-tipo">${TIPOS[item.tipo]}</span>`)}
    <p class="les-q-title"><strong>${q + 1}.</strong> ${inline(item.pergunta)}</p>
    ${when(item.codigo, () => `<pre class="les-code"><code>${esc(item.codigo)}</code></pre>`)}
    <ol class="les-opts" type="A">${item.opcoes.map((o, i) => Option(q, i, o, answer, item)).join('')}</ol>
    ${when(answered, () => `<p class="les-verdict ${right ? 'ok' : 'bad'}"><strong>${right ? 'Certo!' : 'Errado.'}</strong> ${inline(item.explicacao)}</p>`)}
  </div>`;
}

function Quiz({ quiz }, answers) {
  const done = quiz.filter((_, q) => answers[q] !== undefined).length;
  const score = quiz.filter((item, q) => answers[q] === item.correta).length;
  const footer = done === quiz.length ? `<p class="les-score">Placar: <strong>${score} de ${quiz.length}</strong>${score === quiz.length ? ' 🎯' : ''}</p>` : '';
  return Part('Quiz', quiz.map((item, q) => Question(item, q, answers[q])).join('') + footer);
}

const Sources = (fontes = []) =>
  when(fontes.length, () =>
    Part('Fontes', `<ul class="les-sources">${fontes.map((f) => `<li><a href="${esc(safeHref(f.url))}" target="_blank" rel="noopener">${esc(f.titulo || f.url)}</a></li>`).join('')}</ul>`),
  );

/**
 * Leitor da lição dentro do card de Estudos.
 * props: uid, entry ({ loading, started } | { error } | { licao, segundos, geradaEm }), view ({ hints, solution, answers }), seconds (desde o início)
 */
export function Lesson({ uid, entry, view, seconds = 0 }) {
  if (!entry || entry.loading) return Loading(uid, seconds, entry);
  if (entry.error) return Failure(uid, entry.error);
  const l = entry.licao;
  return join(
    '<div class="reader lesson">',
    Head(uid, `<span class="les-level">${esc(l.nivel)}</span><span>Lição gerada pelo Claude${when(entry.segundos, ` em ${entry.segundos} s`)}</span><button class="btn small ghost" data-act="est-study-redo" title="Descarta esta lição e pede outra ao Claude (usa a sua cota). Útil para lições com o quiz antigo, mais fácil.">Gerar de novo</button>`),
    `<h3 class="les-title">${esc(l.titulo)}</h3>`,
    Part('Conceito', markdown(l.conceito)),
    Part('Por que importa', markdown(l.porQueImporta)),
    l.exemplo ? Example(l.exemplo) : '',
    when(l.passos?.length, () => Part('Na prática, passo a passo', `<ol class="les-steps">${l.passos.map((p) => `<li>${inline(p)}</li>`).join('')}</ol>`)),
    l.exercicio ? Exercise(l, view) : '',
    when(l.quiz?.length, () => Quiz(l, view.answers)),
    Sources(l.fontes),
    '</div>',
  );
}
