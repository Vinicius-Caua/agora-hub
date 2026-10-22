const MAX_NOTA = 1000;
const MAX_PROJETO = 100;

/**
 * "Usar no trampo": itens guardados com uma nota (e o projeto, opcional).
 * Guarda uma cópia completa do item, então ele sobrevive à limpeza de 14 dias do Radar.
 * `repo.items` é um objeto id -> { item, nota, projeto, savedAt }; `items(id)` acha o item no Radar.
 */
export function createSavedItems({ repo, items, now = Date.now }) {
  const list = () => Object.values(repo.items).sort((a, b) => b.savedAt.localeCompare(a.savedAt));

  /** null = item desconhecido (nem no Radar, nem já guardado). Nota vazia: Error. */
  function save(id, { nota, projeto } = {}) {
    const text = String(nota ?? '').trim().slice(0, MAX_NOTA);
    if (!text) throw new Error('A nota não pode ficar vazia');
    const item = items(id) || repo.items[id]?.item;
    if (!item) return null;
    const entry = { item: { ...item }, nota: text, projeto: String(projeto ?? '').trim().slice(0, MAX_PROJETO), savedAt: new Date(now()).toISOString() };
    repo.items[id] = entry;
    repo.save();
    return entry;
  }

  function remove(id) {
    if (!repo.items[id]) return false;
    delete repo.items[id];
    repo.save();
    return true;
  }

  return { list, save, remove };
}
