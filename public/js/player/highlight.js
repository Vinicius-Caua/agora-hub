const TOP_MARGIN = 80;

/** Destaca no texto o trecho sendo lido (elemento com data-tts igual à marca). */
export function createHighlighter() {
  let mark = null;

  function apply(scroll = false) {
    for (const el of document.querySelectorAll('.tts-on')) el.classList.remove('tts-on');
    const el = mark && document.querySelector(`[data-tts="${CSS.escape(mark)}"]`);
    if (!el) return;
    el.classList.add('tts-on');
    if (scroll) keepVisible(el);
  }

  function keepVisible(el) {
    const r = el.getBoundingClientRect();
    const bar = document.getElementById('player')?.offsetHeight || 0;
    const hidden = r.top < TOP_MARGIN || r.bottom > innerHeight - bar - 20;
    if (hidden) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return {
    set(next) {
      mark = next;
      apply(true);
    },
    clear() {
      mark = null;
      apply();
    },
    /** Reaplica depois que a tela é redesenhada. */
    refresh: () => apply(),
  };
}
