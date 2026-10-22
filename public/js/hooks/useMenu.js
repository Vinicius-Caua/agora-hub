/** Lateral em gaveta na tela estreita: ☰ abre; Esc, fundo, link ou troca de rota fecham. */
import { $ } from '../core/dom.js';

export function useMenu() {
  const button = $('#btn-menu');

  function set(open) {
    document.body.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', String(open));
  }
  const close = () => set(false);

  function bind() {
    button.addEventListener('click', () => set(!document.body.classList.contains('menu-open')));
    $('#menu-backdrop').addEventListener('click', close);
    $('#lateral').addEventListener('click', (e) => e.target.closest('a') && close());
    addEventListener('hashchange', close);
    addEventListener('keydown', (e) => e.key === 'Escape' && close());
  }

  return { bind, close };
}
