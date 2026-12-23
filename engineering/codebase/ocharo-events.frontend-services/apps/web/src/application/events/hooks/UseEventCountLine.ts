import { computed } from 'vue';
import { interpolate, useLocaleFormatters } from '@wod-sdk-beta/fe/foundation/i18n';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

/** A filter option's "1 event" or "3 events" in the interface language; undefined for an option with no count. */
export function useEventCountLine(count: () => number | undefined) {
  const { t } = useUiLocale();
  const formatters = useLocaleFormatters();
  return computed(() => {
    const value = count();
    return value === undefined
      ? undefined
      : interpolate(t(formatters.value.plural(value) === 'one' ? '{count} event' : '{count} events'), {
          count: formatters.value.number(value),
        });
  });
}
