import type { Component } from 'vue';
import { Calendar, FolderDown, createLucideIcon } from 'lucide-vue-next';

import { eventKindIcons } from '@/presentation/events/icons/EventKindIcons';
import { eventRegionIcons } from '@/presentation/events/icons/EventRegionIcons';
import { hasPillOptions, type EventPillFacet } from '@/domain/events/models/EventPillOption';

/** The icon of each region and kind, by facet key and option value: the one place to swap them. */
export const eventPillIcons: Readonly<Record<string, Readonly<Record<string, Component>>>> = {
  scope: eventRegionIcons,
  kind: eventKindIcons,
};

/** Date sort glyphs on the same 24-unit grid and stroke. */
export const eventSortIcons = {
  starts: Calendar,
  added: createLucideIcon('DateAdded', [
    ['path', { key: 'history', 'stroke-width': '2.1', d: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7.5V12l3 2' }],
  ]),
  harvested: FolderDown,
} as const;

export const ShareFiltersIcon = createLucideIcon('ShareFilters', [
  ['path', { key: 'box', d: 'M9 9H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-3' }],
  ['path', { key: 'arrow', d: 'M12 15V2m-4 4 4-4 4 4' }],
]);

/** Adds its icon to every option the table lists; other facets and options come back as they were. */
export function withPillIcons(definitions: readonly EventPillFacet[]): EventPillFacet[] {
  return definitions.map((definition) => {
    if (!hasPillOptions(definition) || !Object.hasOwn(eventPillIcons, definition.key)) return definition;
    const icons = eventPillIcons[definition.key]!;
    return {
      ...definition,
      options: definition.options.map((option) =>
        Object.hasOwn(icons, option.value) ? { ...option, icon: icons[option.value]! } : option,
      ),
    };
  });
}
