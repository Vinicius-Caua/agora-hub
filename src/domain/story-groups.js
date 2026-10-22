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

/** Mesma história: fontes diferentes, até 72 h de distância, mesmo link ou títulos parecidos. */
function sameStory(a, b) {
  if (a.item.sourceId === b.item.sourceId) return false;
  if (Math.abs(time(a.item) - time(b.item)) > WINDOW_MS) return false;
  return a.link === b.link || jaccard(a.words, b.words) >= MIN_JACCARD;
}

/**
 * Junta a mesma história vinda de fontes diferentes.
 * Líder = item da fonte de maior peso (`weightOf`); empate vai para o mais antigo.
 * Devolve [{ lead, others }] na ordem em que o líder aparece em `items`.
 */
export function groupStories(items, { weightOf = () => 0 } = {}) {
  const nodes = items.map((item) => ({ item, words: significantWords(item.title), link: normalizeLink(item.link) }));
  const parent = nodes.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) if (sameStory(nodes[i], nodes[j])) parent[find(j)] = find(i);
  }
  const buckets = new Map();
  nodes.forEach((n, i) => buckets.set(find(i), [...(buckets.get(find(i)) || []), n.item]));
  const better = (a, b) => weightOf(b) - weightOf(a) || time(a) - time(b);
  return items
    .map((_, i) => buckets.get(i))
    .filter(Boolean)
    .map((members) => {
      const [lead, ...others] = [...members].sort(better);
      return { lead, others };
    });
}
