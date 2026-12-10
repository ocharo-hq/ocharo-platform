import { computed, inject, provide, shallowRef, type InjectionKey, type ShallowRef } from 'vue';
import { useRoute } from 'vue-router';

interface EventPageTitle {
  path: string;
  name: string;
}

const eventPageTitleKey: InjectionKey<ShallowRef<EventPageTitle | null>> = Symbol('EventPageTitle');

function useTitleState(state: ShallowRef<EventPageTitle | null>) {
  const route = useRoute();
  return {
    name: computed(() => (state.value?.path === route.path ? state.value.name : null)),
    setName(name: string | null): void {
      state.value = name ? { path: route.path, name } : null;
    },
  };
}

/** Shares the loaded event name with the route's breadcrumb and document title. */
export function provideEventPageTitle() {
  const state = shallowRef<EventPageTitle | null>(null);
  provide(eventPageTitleKey, state);
  return useTitleState(state);
}

export function useEventPageTitle() {
  return useTitleState(inject(eventPageTitleKey, () => shallowRef<EventPageTitle | null>(null), true));
}
