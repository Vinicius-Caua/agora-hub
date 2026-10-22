import { JSDOM } from 'jsdom';

/** Sai com o conteúdo: script, estilo, quadros, formulários, SVG/MathML (animações e `href` por atributo) etc. */
const DROP = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'form', 'base', 'meta', 'link', 'svg', 'math', 'template', 'noscript', 'title', 'head', 'input', 'button', 'select', 'textarea', 'audio', 'video', 'source', 'track', 'canvas', 'dialog']);
/** Lista de permitidos; qualquer outro elemento é desembrulhado (fica só o texto/filhos permitidos). */
const KEEP = new Set(('a abbr address article aside b bdi bdo blockquote br caption cite code col colgroup dd del details dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark nav ol p picture pre q rp rt ruby s samp section small span strong sub summary sup table tbody td tfoot th thead time tr u ul var wbr').split(' '));
const ATTRS = { '*': ['class', 'id', 'title', 'lang', 'dir', 'translate'], a: ['href', 'name'], img: ['src', 'alt', 'width', 'height'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan', 'scope'], ol: ['start', 'type'], time: ['datetime'] };
const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'formaction', 'action', 'poster', 'data']);
const SCHEME = /^[a-z][a-z0-9+.-]*:/;
const SAFE_SCHEMES = /^(https?|mailto):/;
const hash = (slug, p, anchor) => `#/estudos/biblioteca?doc=${encodeURIComponent(slug)}&p=${encodeURIComponent(p)}${anchor ? `&a=${encodeURIComponent(anchor)}` : ''}`;

/** Como o navegador lê o valor: sem espaços/controles (tab e quebra de linha no meio do esquema) e em minúsculas. */
const normalize = (value) => value.replace(/[\x00-\x20\x7f-\x9f\u00a0\u2028\u2029]/g, '').toLowerCase();

/** Só http, https, mailto, relativa e fragmento; `data:image` apenas em img. */
function safeUrl(value, tag) {
  const n = normalize(value);
  if (!SCHEME.test(n)) return true;
  if (SAFE_SCHEMES.test(n)) return true;
  return tag === 'img' && /^data:image\/(png|gif|jpe?g|webp);/.test(n);
}

/** Link interno (relativo, no estilo do DevDocs) vira o endereço da Biblioteca; o front abre a página. */
function internalHref(href, slug, from) {
  const url = new URL(href.replace(/[\t\n\r]/g, ''), `http://doc.local/${from}`);
  return hash(slug, decodeURIComponent(url.pathname.replace(/^\//, '')), url.hash.slice(1));
}

function cleanAttributes(el, tag) {
  const allowed = new Set([...ATTRS['*'], ...(ATTRS[tag] || [])]);
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLowerCase();
    const ok = (allowed.has(name) || name.startsWith('data-')) && !name.startsWith('on');
    if (!ok || (URL_ATTRS.has(name) && !safeUrl(attr.value, tag))) el.removeAttribute(attr.name);
  }
}

function fixLink(el, slug, from) {
  const href = el.getAttribute('href');
  if (href === null) return;
  const n = normalize(href);
  if (SCHEME.test(n) || n.startsWith('//')) {
    el.setAttribute('target', '_blank');
    el.setAttribute('rel', 'noopener noreferrer');
  } else el.setAttribute('href', internalHref(href, slug, from));
}

/** HTML de página do DevDocs por lista de permitidos: só elementos e atributos conhecidos, links internos reescritos. */
export function sanitizeDoc(html, { slug, path: from }) {
  const { document } = new JSDOM(`<body>${html}</body>`).window;
  for (const el of [...document.body.querySelectorAll('*')]) {
    if (!el.isConnected) continue; // já saiu junto com um ancestral
    const tag = el.localName.toLowerCase();
    if (DROP.has(tag)) el.remove();
    else if (!KEEP.has(tag) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') el.replaceWith(...el.childNodes);
    else {
      cleanAttributes(el, tag);
      if (tag === 'a') fixLink(el, slug, from);
    }
  }
  return document.body.innerHTML;
}
