/* Marcar como lida: no card, na seção inteira, automático ao abrir, e "Esconder lidas". */
import { toast } from '../components/Toast.js';
import { prefs } from '../core/prefs.js';
import { api } from '../services/api.js';
import { sectionLists } from '../state/selectors.js';
import { state } from '../state/state.js';
import { renderAll, renderSections } from '../views/render.js';

const CONFIRM_MS = 4000;

export function useReads() {
  let confirmTimer;

  const setConfirm = (key) => {
    clearTimeout(confirmTimer);
    state.confirmReadSection = key;
    renderSections();
    if (key) confirmTimer = setTimeout(() => setConfirm(null), CONFIRM_MS);
  };

  /** Marca na tela na hora e avisa o servidor; se o servidor recusar, desfaz. */
  async function mark(ids, { keep = false } = {}) {
    const fresh = ids.filter((id) => !state.readIds.has(id));
    if (!fresh.length) return 0;
    fresh.forEach((id) => state.readIds.add(id));
    if (keep) fresh.forEach((id) => state.keepVisible.add(id));
    renderAll();
    try {
      await api.markRead(fresh);
    } catch (e) {
      fresh.forEach((id) => state.readIds.delete(id));
      renderAll();
      toast(`Não foi possível marcar como lida: ${e.message}`);
    }
    return fresh.length;
  }

  async function unmark(id) {
    state.readIds.delete(id);
    renderAll();
    await api.unmarkRead(id).catch((e) => toast(e.message));
  }

  return {
    mark,

    /** Abriu a matéria ou o site: conta como lida, mas o card fica na tela até a próxima visita. */
    opened: (id) => mark([id], { keep: true }),

    toggle: (id) => (state.readIds.has(id) ? unmark(id) : mark([id])),

    /** Primeiro clique pede confirmação; o segundo (em até 4 s) marca a seção. */
    async section(key) {
      if (state.confirmReadSection !== key) return setConfirm(key);
      setConfirm(null);
      const list = sectionLists(state).find((s) => s.key === key)?.list || [];
      const ids = list.map((i) => i.id).filter((id) => !state.readIds.has(id));
      const count = await mark(ids);
      if (count) toast(`${count} marcadas como lidas`, { label: 'Desfazer', run: () => ids.forEach(unmark) });
    },

    toggleHide() {
      state.hideRead = !state.hideRead;
      state.keepVisible.clear();
      prefs.set('esconder-lidas', state.hideRead ? 'on' : 'off');
      renderAll();
    },
  };
}
