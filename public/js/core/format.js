const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const MIN = 60;
const HOUR = 3600;
const DAY = 86400;

export const pad = (n) => String(n).padStart(2, '0');

/** "agora", "há 5 minutos", "há 2 horas" ou a data curta. */
export function timeAgo(iso) {
  const diff = (Date.parse(iso) - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < MIN) return 'agora';
  if (abs < HOUR) return rtf.format(Math.round(diff / MIN), 'minute');
  if (abs < DAY) return rtf.format(Math.round(diff / HOUR), 'hour');
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const hhmm = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export const fullDate = (iso) => new Date(iso).toLocaleString('pt-BR');

export function todayLong() {
  const s = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
