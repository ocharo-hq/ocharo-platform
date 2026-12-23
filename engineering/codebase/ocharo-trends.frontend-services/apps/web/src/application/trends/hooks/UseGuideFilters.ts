import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { GuideKind } from '../../../domain/trends/Trends';

/** Manages the guide search kept in the address, so a return from a guide finds it. */
export function useGuideFilters() {
  const route = useRoute();
  const router = useRouter();

  function read(key: 'q' | 'type'): string {
    const value = route.query[key];
    return typeof value === 'string' ? value : '';
  }

  function write(key: 'q' | 'type', value: string) {
    void router.replace({ query: { ...route.query, [key]: value || undefined } });
  }

  return {
    query: computed({ get: () => read('q'), set: (value: string) => write('q', value) }),
    kind: computed({
      get: (): GuideKind | '' => GuideKind.find((kind) => kind === read('type')) ?? '',
      set: (value: GuideKind | '') => write('type', value),
    }),
  };
}
