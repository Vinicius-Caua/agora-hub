export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Converte HTML (um elemento raiz) em nó. */
export function toElement(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  return tpl.content.firstChild;
}

/** Chave da seção onde o elemento está (id "sec-<chave>"). */
export const sectionKeyOf = (el) => el?.closest('.section')?.id.replace(/^sec-/, '') || '';

/**
 * Delegação de cliques por `data-act`: `handlers[act](botão, evento)`.
 * Um ouvinte por região em vez de um por botão (os cards são re-renderizados o tempo todo).
 */
export function onAction(root, handlers) {
  root.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-act]');
    handlers[btn?.dataset.act]?.(btn, event);
  });
}
