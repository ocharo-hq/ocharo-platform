import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { useIdentitySession } from '@/application/common/hooks/UseIdentitySession';
import { withSharedFilters } from '@/domain/events/parsers/EventFilterQuery';
import { isEventIdentifier } from '@/domain/common/EventsAddresses';
import {
  EventsGroupLabels,
  EventsSectionGroup,
  eventsSectionPath,
  visibleEventsSections,
  type EventsSectionLink,
} from '@/domain/common/EventsSections';

/** Provides the sections the session is offered, addressed for its organization, grouped and flat. */
export function useEventsSections() {
  const { organization, canAdmin } = useIdentitySession();
  const route = useRoute();
  const links = computed<readonly EventsSectionLink[]>(() => {
    const id = organization.value?.id.toLowerCase();
    if (!id || !isEventIdentifier(id)) return [];
    return visibleEventsSections({ canAdmin: canAdmin.value }).map((entry) => {
      const path = eventsSectionPath(entry.id, id);
      return { ...entry, href: entry.sharesFilters ? withSharedFilters(path, route.query) : path };
    });
  });
  /** The sidebar's groups in order, each with its heading (none for the main group); an empty group is left out. */
  const groups = computed(() =>
    Object.values(EventsSectionGroup)
      .map((group) => ({
        group,
        label: EventsGroupLabels[group],
        sections: links.value.filter((section) => section.group === group),
      }))
      .filter((entry) => entry.sections.length > 0),
  );
  return { groups, links };
}
