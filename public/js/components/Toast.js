import { $ } from '../core/dom.js';
import { esc } from '../core/html.js';

/** Aviso flutuante. `action` opcional: { label, run }. */
export function toast(message, action) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(message)}</span>`;
  if (action) {
    const button = document.createElement('button');
    button.textContent = action.label;
    button.onclick = () => {
      action.run();
      el.remove();
    };
    el.append(button);
  }
  $('#toasts').append(el);
  setTimeout(() => el.remove(), action ? 9000 : 4000);
}
