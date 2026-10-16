/* Botões IDs e Tema do topo (salvos no navegador). */
import { $ } from '../core/dom.js';
import { prefs } from '../core/prefs.js';

const THEMES = ['auto', 'light', 'dark'];
const THEME_NAMES = { auto: 'Auto', light: 'Claro', dark: 'Escuro' };

export function useIds() {
  const btn = $('#btn-ids');
  const apply = (on) => {
    document.body.classList.toggle('no-ids', !on);
    document.documentElement.classList.remove('pre-no-ids');
    btn.setAttribute('aria-pressed', String(on));
  };
  apply(prefs.get('ids', 'on') === 'on');
  return {
    toggle() {
      const on = document.body.classList.contains('no-ids');
      prefs.set('ids', on ? 'on' : 'off');
      apply(on);
    },
  };
}

export function useTheme() {
  const saved = prefs.get('tema', '');
  let theme = THEMES.includes(saved) ? saved : 'auto';
  const apply = () => {
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    $('#theme-label').textContent = THEME_NAMES[theme];
  };
  apply();
  return {
    next() {
      theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
      if (theme === 'auto') prefs.remove('tema');
      else prefs.set('tema', theme);
      apply();
    },
  };
}
