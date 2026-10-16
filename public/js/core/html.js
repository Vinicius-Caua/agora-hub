const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapa texto para HTML. */
export const esc = (s = '') => String(s ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Junta pedaços de HTML ignorando vazios/falsos (para montar componentes sem ifs). */
export const join = (...parts) => parts.flat().filter(Boolean).join('');

/** `when(cond, html)`: o HTML se a condição for verdadeira, senão nada. */
export const when = (cond, html) => (cond ? (typeof html === 'function' ? html() : html) : '');
