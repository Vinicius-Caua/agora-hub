/* Idioma de exibição: por seção (botão Tradutor) e por matéria aberta (escolha no leitor). */
import { prefs } from '../core/prefs.js';
import { isForeign } from './selectors.js';
import { state } from './state.js';

/** Traduzido ('pt') por padrão, até o Tradutor da seção mandar mostrar o original ('orig'). */
export function sectionLang(key) {
  state.langMode[key] ??= prefs.get(`idioma:${key}`, 'pt');
  return state.langMode[key];
}

export function setSectionLang(key, lang) {
  state.langMode[key] = lang;
  prefs.set(`idioma:${key}`, lang);
}

/** Idioma de uma matéria (card e leitor): a escolha feita nela, senão o da seção. Matéria em português: original. */
export const itemLang = (item, key) => (isForeign(item) ? state.articleLang.get(item.id) || sectionLang(key) : 'orig');
export const readerLang = itemLang;
