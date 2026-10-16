import { ICON } from './icons.js';

/** Botão "Ouvir" (seção ou matéria). `state`: 'idle' | 'playing' | 'paused'. */
const LABEL = { idle: 'Ouvir', playing: 'Pausar', paused: 'Continuar' };

export const ListenButton = ({ sourceId, act, title, state = 'idle' }) =>
  `<button class="btn small" data-act="${act}" data-listen="${sourceId}" aria-pressed="${state === 'playing'}" title="${title}">${ICON.speak}<span class="lbl">${LABEL[state]}</span></button>`;

export const listenLabel = (state) => LABEL[state];
