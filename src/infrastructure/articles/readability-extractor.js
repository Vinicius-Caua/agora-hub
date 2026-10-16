import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';

const quietConsole = new VirtualConsole();
const MAX_BLOCKS = 250;
const BLOCK_SELECTOR = 'p, h2, h3, h4, blockquote, li';
const TYPE_BY_TAG = { BLOCKQUOTE: 'quote', LI: 'li', P: 'p' };

const blockType = (el) => (/^H\d$/.test(el.tagName) ? 'h' : TYPE_BY_TAG[el.tagName]);
const cleanText = (el) => el.textContent.replace(/\s+/g, ' ').trim();
/** Parágrafo dentro de citação ou item de lista com parágrafos: o texto já vem no bloco de fora/dentro. */
const isNested = (el) => (el.closest('blockquote') && el.tagName !== 'BLOCKQUOTE') || (el.tagName === 'LI' && el.querySelector('p'));

function toBlocks(contentHtml) {
  const frag = new JSDOM(`<body>${contentHtml}</body>`, { virtualConsole: quietConsole });
  const blocks = [...frag.window.document.body.querySelectorAll(BLOCK_SELECTOR)]
    .filter((el) => !isNested(el))
    .map((el) => ({ type: blockType(el), text: cleanText(el) }))
    .filter((b) => b.text.length >= 2)
    .slice(0, MAX_BLOCKS);
  frag.window.close();
  return blocks;
}

/**
 * Baixa a página e extrai o texto em "modo leitura" (Mozilla Readability).
 * Só blocos de texto: leitura limpa e nenhum HTML de terceiros executado no painel.
 */
export function createArticleExtractor({ fetchText }) {
  return {
    async extract(url) {
      const { text, finalUrl } = await fetchText(url, { timeoutMs: 20000, accept: 'text/html,application/xhtml+xml' });
      const dom = new JSDOM(text, { url: finalUrl, virtualConsole: quietConsole });
      const parsed = new Readability(dom.window.document).parse();
      dom.window.close();
      return {
        page: { url: finalUrl, title: parsed?.title, byline: parsed?.byline, siteName: parsed?.siteName },
        blocks: parsed?.content ? toBlocks(parsed.content) : [],
      };
    },
  };
}
