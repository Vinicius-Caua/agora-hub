import { esc, join, safeHref, when } from '../core/html.js';
import { ICON } from './icons.js';

const TAG_BY_TYPE = { h: 'h4', quote: 'blockquote', li: 'li', p: 'p' };

const Head = (uid, extra = '') => `<div class="reader-head">${extra}<span class="uid">${uid}-LEITOR</span></div>`;

const Notice = (html) => `<div class="notice">${html}</div>`;

const siteLink = (link, label) => `<a href="${esc(safeHref(link))}" target="_blank" rel="noopener">${label}</a>`;

const Loading = (uid) =>
  `<div class="reader">${Head(uid, 'Abrindo a matéria…')}<div class="skeleton"></div><div class="skeleton" style="width:92%"></div><div class="skeleton" style="width:80%"></div></div>`;

const Failure = (uid, item, error) => `<div class="reader">${Head(uid)}${Notice(`${esc(error)}. ${siteLink(item.link, 'Abrir no site')}`)}</div>`;

function Block(block, mark, highlight) {
  const tag = TAG_BY_TYPE[block.type] || 'p';
  return `<${tag} data-tts="${mark}">${highlight(block.text)}</${tag}>`;
}

function TranslationNotice({ article, lang }) {
  if (lang !== 'pt' || article.blocksPt) return '';
  if (article.translateError) return Notice(`Não deu para traduzir agora (${esc(article.translateError)}). Mostrando o original.`);
  const done = article.blocksPtPartial?.length || 0;
  return Notice(`Traduzindo a matéria… ${done} de ${article.blocks.length} trechos prontos; o resto aparece no original até chegar.`);
}

const PaywallNotice = ({ article, item }) =>
  when(
    article.partial,
    Notice(`O site liberou só parte do texto (provável paywall ou bloqueio de leitura). A matéria completa está no ${siteLink(item.link, 'site original')}.`),
  );

const TranslateButton = ({ foreign, lang }) =>
  when(foreign, `<button class="btn small" data-act="translate-article">${ICON.lang}${lang === 'pt' ? 'Ver no original' : 'Ver tradução'}</button>`);

/**
 * Leitor da matéria dentro do card.
 * props: item, uid, key, article, lang, blocks (já no idioma), foreign, listenButton, highlight(texto)
 */
export function Reader({ item, uid, key, article, lang, blocks, foreign, listenButton, highlight }) {
  if (!article || article.loading) return Loading(uid);
  if (article.error) return Failure(uid, item, article.error);
  const meta = [article.byline, article.siteName, `${article.words} palavras`].filter(Boolean).map(esc).join(' · ');
  const body = blocks.map((b, k) => Block(b, `art|${key}|${item.id}|${k}`, highlight)).join('') || '<p><em>Sem texto extraído.</em></p>';
  return join(
    '<div class="reader">',
    Head(uid, join(`<span>${meta}</span>`, listenButton, TranslateButton({ foreign, lang }))),
    PaywallNotice({ article, item }),
    TranslationNotice({ article, lang }),
    `<div class="reader-body">${body}</div>`,
    '</div>',
  );
}
