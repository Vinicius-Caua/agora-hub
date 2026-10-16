/** Regras de texto usadas em todo o domínio (sem I/O). */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntity(match, entity) {
  if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? match;
  const hex = entity[1].toLowerCase() === 'x';
  const code = hex ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
  return Number.isFinite(code) ? String.fromCodePoint(code) : match;
}

/** HTML de feed vira texto corrido. */
export function stripHtml(html = '') {
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, decodeEntity)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Corta no último espaço antes do limite e termina com reticências. */
export function truncate(text, max = 450) {
  if (!text || text.length <= max) return text || '';
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  const end = lastSpace > max * 0.6 ? lastSpace : max;
  return `${cut.slice(0, end).replace(/[,.;:\s]+$/, '')}…`;
}

/** Remove acentos e baixa a caixa, para comparar termos. */
export function fold(text = '') {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export const countWords = (blocks) => blocks.reduce((n, b) => n + b.text.split(' ').length, 0);
