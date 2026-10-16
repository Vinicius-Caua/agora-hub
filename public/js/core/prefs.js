/**
 * Preferências do navegador (localStorage com prefixo "feira:").
 * Pode falhar em janela anônima ou com dados bloqueados; aí vale o padrão.
 */
export const prefs = {
  get(key, fallback) {
    try {
      return localStorage.getItem(`feira:${key}`) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`feira:${key}`, value);
    } catch {}
  },
  remove(key) {
    try {
      localStorage.removeItem(`feira:${key}`);
    } catch {}
  },
};
