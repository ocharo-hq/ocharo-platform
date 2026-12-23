import { ref } from 'vue';

import { translateUi, type UiLocale } from '../../domain/shared/UiMessages';

/** @internal The interface language: English only until the SDKs' translation layer improves. */
const uiLocale = ref<UiLocale>('en');

/** Names the document language: always English. Document content language is owned by each design. */
export function initializeUiLocale(): void {
  uiLocale.value = 'en';
  document.documentElement.lang = uiLocale.value;
}

/** Provides access to the interface language and its messages; any language but English is ignored. */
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
