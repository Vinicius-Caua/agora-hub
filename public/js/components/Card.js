import { esc, when } from '../core/html.js';
import { fullDate, timeAgo } from '../core/format.js';
import { ICON } from './icons.js';
import { Tag } from './Tag.js';

export function LangBadge({ foreign, translated, lang, tag }) {
  if (!foreign) return '';
  const title = translated ? 'Traduzido automaticamente' : lang === 'pt' ? 'Tradução pendente' : 'Texto original';
  return `<span class="lang" title="${title}">${translated ? `${tag}→PT` : tag}</span>`;
}

const Thumb = (image) =>
  when(image, `<img class="thumb" src="${esc(image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`);

const Actions = ({ item, expanded, fav, read }) => `
    <div class="card-actions">
      <button class="btn small" data-act="toggle">${expanded ? `${ICON.up}Recolher` : `${ICON.read}Ler matéria`}</button>
      <button class="btn small fav" data-act="fav" aria-pressed="${fav}">${ICON.star}${fav ? 'Favoritado' : 'Favoritar'}</button>
      <button class="btn small read" data-act="read" aria-pressed="${read}" title="${read ? 'Marcar como não lida' : 'Marcar como lida'}">${ICON.check}${read ? 'Lida' : 'Marcar como lida'}</button>
      <a class="btn small ghost" data-act="site" href="${esc(item.link)}" target="_blank" rel="noopener">${ICON.ext}Abrir no site</a>
    </div>`;

/**
 * Card de notícia.
 * props: item, uid, key, title, summary, tags, badge (LangBadge props), expanded, fav, read, isNew, reader (HTML), highlight(texto)
 */
export function Card({ item, uid, key, title, summary, tags, badge, expanded, fav, read = false, isNew, reader, highlight }) {
  return `
  <article class="card ${isNew ? 'is-new' : ''} ${read ? 'is-read' : ''}" id="card-${item.id}" data-id="${item.id}" data-tts="sec|${key}|${item.id}">
    <div class="card-top">${tags.map(Tag).join('')}<span class="uid">${uid}</span></div>
    <div class="card-main">
      <h3 class="card-title" data-tts="art|${key}|${item.id}|t"><button data-act="toggle" aria-expanded="${expanded}">${highlight(title)}</button></h3>
      ${when(summary, () => `<p class="card-summary">${highlight(summary)}</p>`)}
      <div class="card-meta">
        <span class="src">${highlight(item.source)}</span><span>·</span><time datetime="${item.publishedAt}" title="${fullDate(item.publishedAt)}">${timeAgo(item.publishedAt)}</time>
        ${LangBadge(badge)}
      </div>
    </div>
    ${Thumb(item.image)}
    ${Actions({ item, expanded, fav, read })}
    ${when(expanded, reader)}
  </article>`;
}
