import { fold } from './text.js';
import { normalizeLink } from './link.js';

const WINDOW_MS = 72 * 3600000;
const MIN_JACCARD = 0.6;
const MIN_WORDS = 3;
const STOPWORDS = new Set(
  ('the a an and or of to in on for with is are was be by at as it its this that from how why what new de da do das dos e o a os as um uma em no na nos nas por para com que se sobre como ao ou mais').split(' '),
);

/** Palavras que dizem do que é o título: sem acento, sem pontuação, sem palavras de ligação. */
export const significantWords = (title = '') => new Set(fold(title).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOPWORDS.has(w)));

function jaccard(a, b) {
  if (a.size < MIN_WORDS || b.size < MIN_WORDS) return 0;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / (a.size + b.size - common);
}

const time = (item) => Date.parse(item.publishedAt);

/** Mesma história: fontes diferentes, mesmo link ou títulos parecidos (a janela de 72 h é do laço). */
function sameStory(a, b) {
  if (a.item.sourceId === b.item.sourceId) return false;
  return a.link === b.link || jaccard(a.words, b.words) >= MIN_JACCARD;
}

/** Pares candidatos: em ordem de tempo, cada item só se compara com os que vêm em até 72 h. */
function forEachPairInWindow(nodes, visit) {
  const order = nodes.map((_, i) => i).filter((i) => !Number.isNaN(nodes[i].t)).sort((a, b) => nodes[a].t - nodes[b].t);
  for (let x = 0; x < order.length; x++) {
    const i = order[x];
    for (let y = x + 1; y < order.length && nodes[order[y]].t - nodes[i].t <= WINDOW_MS; y++) visit(i, order[y]);
  }
}

/**
 * Junta a mesma história vinda de fontes diferentes.
 * Líder = item da fonte de maior peso (`weightOf`); empate vai para o mais antigo.
 * Devolve [{ lead, others }] na ordem em que o líder aparece em `items`.
 */
export function groupStories(items, { weightOf = () => 0 } = {}) {
  const nodes = items.map((item) => ({ item, t: time(item), words: significantWords(item.title), link: normalizeLink(item.link) }));
  const parent = nodes.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  // A raiz é sempre o menor índice: o grupo sai na posição do primeiro membro em `items`.
  const union = (i, j) => {
    const [a, b] = [find(i), find(j)];
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  };
  forEachPairInWindow(nodes, (i, j) => sameStory(nodes[i], nodes[j]) && union(i, j));
  const buckets = new Map();
  nodes.forEach((n, i) => {
    const root = find(i);
    if (!buckets.has(root)) buckets.set(root, []);
    buckets.get(root).push(n);
  });
  const better = (a, b) => weightOf(b.item) - weightOf(a.item) || a.t - b.t;
  return items
    .map((_, i) => buckets.get(i))
    .filter(Boolean)
    .map((members) => {
      const [lead, ...others] = [...members].sort(better).map((n) => n.item);
      return { lead, others };
    });
}
