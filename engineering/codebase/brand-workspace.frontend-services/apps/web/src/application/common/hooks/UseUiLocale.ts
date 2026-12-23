import { computed, ref, shallowRef, watch } from 'vue';

import { provideLocale } from '@wod-sdk-beta/fe/foundation/i18n';

import type { sdkMessages } from '@/domain/common/SdkUiMessages';
import type { translateUi, UiLocale } from '@/domain/common/UiMessages';
import { EnglishUiPhrases, fillUiPhrase } from '@/domain/common/UiPhrases';

/** The interface language: English only for now, whatever this browser stored or prefers. */
const uiLocale = ref<UiLocale>('en');
/** The Uzbek and Russian wording: outside the first script, loaded once one of those languages is on. */
const tables = shallowRef<{ translate: typeof translateUi; sdk: typeof sdkMessages }>();
watch(uiLocale, async (locale) => {
  if (locale === 'en' || tables.value) return;
  const [ui, sdk] = await Promise.all([import('@/domain/common/UiMessages'), import('@/domain/common/SdkUiMessages')]);
  tables.value = { translate: ui.translateUi, sdk: sdk.sdkMessages };
});

/** Names the document language: always English. Document content language is owned by each design. */
export function initializeUiLocale(): void {
  uiLocale.value = 'en';
  document.documentElement.lang = uiLocale.value;
}

/** Shares the operator language and its wording; authored product and catalogue copy never passes through it. */
export function useUiLocale() {
  function t(source: string, variables?: Record<string, string | number>): string {
    if (uiLocale.value !== 'en' && tables.value) return tables.value.translate(source, uiLocale.value, variables);
    return fillUiPhrase(Object.hasOwn(EnglishUiPhrases, source) ? EnglishUiPhrases[source]! : source, variables);
  }
  return { uiLocale, t };
}

/** Provides the operator language to SDK components; English keeps their own wording. */
export function provideUiLocale(): void {
  provideLocale(
    uiLocale,
    computed(() => tables.value?.sdk(uiLocale.value) ?? {}),
  );
}
