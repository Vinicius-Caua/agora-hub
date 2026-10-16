import { esc } from '../core/html.js';

const colorStyle = (cor) => `data-cor="${esc(cor || '')}" style="--c: var(--t-${esc(cor || 'cinza')})"`;

/** Etiqueta de tag no topo do card. */
export const Tag = (tag) => `<span class="tag" ${colorStyle(tag.cor)}>${esc(tag.nome)}</span>`;

/** Chips de filtro por tag (barra FILTROS). */
export const TagChips = ({ tags, selected }) =>
  '<span class="chip-label">Tags:</span>' +
  tags
    .map((t) => `<button class="chip" data-tag="${esc(t.id)}" ${colorStyle(t.cor)} aria-pressed="${selected.has(t.id)}">${esc(t.nome)}</button>`)
    .join('');
