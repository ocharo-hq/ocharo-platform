import { ref } from 'vue';

import { translateUi, type UiLocale } from '@/domain/common/UiMessages';

/** The interface language: English only, whatever is stored or the browser prefers. */
const uiLocale = ref<UiLocale>('en');

/** Names the document language: always English. */
export function initializeUiLocale(): void {
  uiLocale.value = 'en';
  document.documentElement.lang = uiLocale.value;
}

/** Shares the interface language; any language but English is ignored, and nothing is stored. */
export function useUiLocale() {
  function setUiLocale(value: string): void {
    if (value !== 'en') return;
    uiLocale.value = value;
    if (typeof document !== 'undefined') document.documentElement.lang = value;
  }
  return {
    uiLocale,
    setUiLocale,
    t: (source: string, variables?: Record<string, string | number>) => translateUi(source, uiLocale.value, variables),
  };
}
