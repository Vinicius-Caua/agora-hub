import { JSDOM } from 'jsdom';

const REMOVE = 'script, style, iframe, object, embed, link, meta, base, form';
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const hash = (slug, p, anchor) => `#/estudos/biblioteca?doc=${encodeURIComponent(slug)}&p=${encodeURIComponent(p)}${anchor ? `&a=${encodeURIComponent(anchor)}` : ''}`;

/** Link interno (relativo, no estilo do DevDocs) vira o endereço da Biblioteca; o front abre a página. */
function internalHref(href, slug, from) {
  const url = new URL(href, `http://doc.local/${from}`);
  const target = decodeURIComponent(url.pathname.replace(/^\//, ''));
  return hash(slug, target, url.hash.slice(1));
}

/** HTML de página do DevDocs sem script/style/on*, com os links internos reescritos. */
export function sanitizeDoc(html, { slug, path: from }) {
  const { document } = new JSDOM(`<body>${html}</body>`).window;
  document.querySelectorAll(REMOVE).forEach((el) => el.remove());
  for (const el of document.body.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc') el.removeAttribute(attr.name);
      else if (['href', 'src', 'xlink:href'].includes(name) && /^\s*(javascript|vbscript|data(?!:image\/))/i.test(attr.value)) el.removeAttribute(attr.name);
    }
    const href = el.getAttribute('href');
    if (el.tagName !== 'A' || href === null) continue;
    if (SCHEME.test(href) || href.startsWith('//')) {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    } else el.setAttribute('href', internalHref(href, slug, from));
  }
  return document.body.innerHTML;
}
