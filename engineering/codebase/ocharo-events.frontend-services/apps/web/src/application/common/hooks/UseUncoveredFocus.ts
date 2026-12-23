import { onScopeDispose, watch, type ShallowRef } from 'vue';

/** The room in px kept above a stuck notice, and between the notice and the field under it. */
const gap = 8;

/** The fields a person types or picks in; anything else is left to the browser's own focus scrolling. */
const fields = 'input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]';

/** Keeps the focused field clear of a notice stuck to the top of the page's scrolling region. */
export function useUncoveredFocus(notice: Readonly<ShallowRef<HTMLElement | null>>): void {
  /** The scrolling region the notice is stuck to; `null` while no notice shows. */
  let region: HTMLElement | null = null;
  let resizes: ResizeObserver | undefined;
  let frame = 0;

  function uncover(): void {
    const field = document.activeElement;
    if (!notice.value || !(field instanceof HTMLElement) || !field.matches(fields) || !region?.contains(field)) return;
    const cover = notice.value.getBoundingClientRect();
    const box = field.getBoundingClientRect();
    const covered = cover.bottom + gap - box.top;
    // A field scrolled wholly above the notice is out of sight by the person's own scrolling.
    if (covered > 0 && box.bottom > cover.top) region.scrollTop -= covered;
  }

  /** Looks once the browser has laid the page out, however many reasons came before that. */
  function later(): void {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(uncover);
  }

  /** Keeps the browser's own scrolling to a field below the notice too. */
  function fit(): void {
    if (!notice.value || !region) return;
    region.style.scrollPaddingTop = `${notice.value.getBoundingClientRect().height + 2 * gap}px`;
    later();
  }

  function leave(): void {
    cancelAnimationFrame(frame);
    resizes?.disconnect();
    if (region) region.style.scrollPaddingTop = '';
    region = null;
  }

  watch(
    notice,
    (shown) => {
      leave();
      region = shown?.closest('main') ?? null;
      if (!shown || !region) return;
      fit();
      resizes = new ResizeObserver(fit);
      resizes.observe(shown);
    },
    { flush: 'post' },
  );

  document.addEventListener('focusin', later);
  onScopeDispose(() => {
    document.removeEventListener('focusin', later);
    leave();
  });
}
