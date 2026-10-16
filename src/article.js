import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { fetchText } from './util.js';
import { readArticle, writeArticle } from './store.js';
import { translateBatch } from './translator.js';

const quietConsole = new VirtualConsole();

/**
 * Baixa a matéria original e extrai o texto em "modo leitura" (Readability).
 * Guardamos só blocos de texto (parágrafos, subtítulos, citações), o que deixa
 * a leitura limpa e evita executar qualquer HTML de terceiros no painel.
 * Matérias com paywall vêm só com o trecho que o site libera.
 */
export async function getArticle(item, { force = false } = {}) {
  if (!force) {
    const cached = readArticle(item.id);
    if (cached) return cached;
  }
  const { text, finalUrl } = await fetchText(item.link, {
    timeoutMs: 20000,
    accept: 'text/html,application/xhtml+xml',
  });
  const dom = new JSDOM(text, { url: finalUrl, virtualConsole: quietConsole });
  const parsed = new Readability(dom.window.document).parse();
  dom.window.close();

  const blocks = [];
  if (parsed?.content) {
    const frag = new JSDOM(`<body>${parsed.content}</body>`, { virtualConsole: quietConsole });
    const nodes = frag.window.document.body.querySelectorAll('p, h2, h3, h4, blockquote, li');
    for (const el of nodes) {
      if (el.closest('blockquote') && el.tagName !== 'BLOCKQUOTE') continue;
      if (el.tagName === 'LI' && el.querySelector('p')) continue;
      const t = el.textContent.replace(/\s+/g, ' ').trim();
      if (t.length < 2) continue;
      const type = /^H\d$/.test(el.tagName) ? 'h' : el.tagName === 'BLOCKQUOTE' ? 'quote' : el.tagName === 'LI' ? 'li' : 'p';
      blocks.push({ type, text: t });
      if (blocks.length >= 250) break;
    }
    frag.window.close();
  }

  const article = {
    id: item.id,
    url: finalUrl,
    title: parsed?.title || item.title,
    byline: parsed?.byline || null,
    siteName: parsed?.siteName || item.source,
    blocks,
    words: blocks.reduce((n, b) => n + b.text.split(' ').length, 0),
    fetchedAt: new Date().toISOString(),
  };
  // Texto curto demais costuma indicar paywall ou página que bloqueia leitura automática
  article.partial = article.words < 120;
  writeArticle(item.id, article);
  return article;
}

export async function translateArticle(item) {
  const article = await getArticle(item);
  if (article.blocksPt) return article;
  const texts = article.blocks.map((b) => b.text);
  const out = [];
  for (let i = 0; i < texts.length; i += 15) {
    out.push(...(await translateBatch(texts.slice(i, i + 15), item.idioma || 'en')));
  }
  article.blocksPt = article.blocks.map((b, k) => ({ ...b, text: out[k] }));
  article.titlePt = item.titlePt || null;
  writeArticle(item.id, article);
  return article;
}
