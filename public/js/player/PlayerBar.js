import { esc } from '../core/html.js';
import { RATES } from './speed.js';

const ICONS = {
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h12v12H6z"/></svg>',
};

const Control = (p, label, icon, extra = 'ghost') =>
  `<button class="btn small ${extra}" data-p="${p}" title="${label}">${icon}<span class="sr-only">${label.replace(/ \(.*\)$/, '')}</span></button>`;

const RateSelect = (rate) =>
  `<select data-p="rate" title="Velocidade">${RATES.map((r) => `<option value="${r}" ${r === rate ? 'selected' : ''}>${String(r).replace('.', ',')}×</option>`).join('')}</select>`;

function VoiceSelect({ options, current, lang }) {
  const items = options.length
    ? options.map((o) => `<option value="${esc(o.key)}" ${o.key === current.key ? 'selected' : ''}>${esc(o.label)}</option>`).join('')
    : '<option>Voz padrão</option>';
  return `<select data-p="voice" title="Voz para ${lang.toUpperCase()}">${items}</select>`;
}

/** Barra PLAYER. props: title, playing, block, count, lang, status, rate, voiceOptions, voice */
export function PlayerBar({ title, playing, block, count, lang, status, rate, voiceOptions, voice }) {
  const info = [playing ? 'Lendo' : 'Pausado', `trecho ${Math.min(block + 1, count)} de ${count}`, lang.toUpperCase(), status].filter(Boolean);
  const toggleLabel = `${playing ? 'Pausar' : 'Continuar'} (Alt+P)`;
  return `
    <div class="wrap player-in">
      <div class="player-ctrl">
        ${Control('prev', 'Trecho anterior (Alt+←)', ICONS.prev)}
        ${Control('toggle', toggleLabel, playing ? ICONS.pause : ICONS.play, 'primary')}
        ${Control('next', 'Próximo trecho (Alt+→)', ICONS.next)}
        ${Control('stop', 'Parar', ICONS.stop)}
      </div>
      <div class="player-info">
        <strong>${esc(title)}</strong>
        <span>${esc(info.join(' · '))}</span>
      </div>
      <label class="field"><span class="sr-only">Velocidade</span>${RateSelect(rate)}</label>
      <label class="field player-voice"><span class="sr-only">Voz</span>${VoiceSelect({ options: voiceOptions, current: voice, lang })}</label>
      <span class="uid">PLAYER</span>
    </div>`;
}
