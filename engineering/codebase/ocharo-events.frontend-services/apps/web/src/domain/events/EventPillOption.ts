import type { Component } from 'vue';
import type { EventsChoiceFacet, EventsFacetOption, EventsToggleFacet } from '@wow-two-beta/fe-events/kit';

/**
 * The shapes of the region and kind pills once Ocharo has decorated the kit's neutral facets (`EventsFacet`, which carry no
 * rendering) with an icon and a hint: the kit's own option plus the two things the filter card adds. The decoration is
 * done by `withPillIcons` (`EventPillIcons`) and `withPillHints` (`EventPillHints`); the order by `withPillOrder`
 * (`EventPillOrder`).
 */

/** The description and optional illustration for a filter tooltip. */
export interface EventPillHint {
  /** The one-line definition under the label. */
  readonly description: string;
  readonly imageSrc?: string;
  readonly imageAlt?: string;
}

/** One choice of a facet with what Ocharo adds: the kit's value, label and count, then an icon and a hint when the tables list them. */
export interface EventPillOption extends EventsFacetOption {
  /** The icon from `EventPillIcons`, when the option has one. */
  readonly icon?: Component;
  /** The hint card (`EventPillHints`); none for an option with no line. */
  readonly hint?: EventPillHint;
}

/** A choice facet whose options may be decorated. */
export interface EventPillChoiceFacet extends Omit<EventsChoiceFacet, 'options'> {
  /** The choices, in display order. */
  readonly options: readonly EventPillOption[];
}

/** A facet as the card reads it: a choice facet with decorated options, or the kit's toggle, which has no options to decorate. */
export type EventPillFacet = EventPillChoiceFacet | EventsToggleFacet;

/** Whether a facet offers choices (it has `options`); a toggle has none. */
export function hasPillOptions(facet: EventPillFacet): facet is EventPillChoiceFacet {
  return 'options' in facet;
}
