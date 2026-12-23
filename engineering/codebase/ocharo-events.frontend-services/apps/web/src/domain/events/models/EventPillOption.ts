import type { Component } from 'vue';
import type { EventsChoiceFacet, EventsFacetOption, EventsToggleFacet } from '@wod-sdk-beta/fe-events/kit';

/** The description and optional illustration for a filter tooltip. */
export interface EventPillHint {
  /** The one-line definition under the label. */
  readonly description: string;
  readonly imageSrc?: string;
  readonly imageAlt?: string;
}

/** One choice of a facet, with the icon and hint Ocharo adds. */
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

/** A facet as the card reads it: decorated choices, or the kit's toggle. */
export type EventPillFacet = EventPillChoiceFacet | EventsToggleFacet;

/** Whether a facet offers choices (it has `options`); a toggle has none. */
export function hasPillOptions(facet: EventPillFacet): facet is EventPillChoiceFacet {
  return 'options' in facet;
}
