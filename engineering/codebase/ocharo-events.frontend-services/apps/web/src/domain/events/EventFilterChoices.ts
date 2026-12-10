import {
  EventsFacetKind,
  EventsFacetPlacement,
  type EventsFacet,
  type EventsFilterSelection,
} from '@wow-two-beta/fe-events/kit';

/**
 * How the filter card reads and writes the kit's selection (`EventsFilterSelection`: the chosen values by facet key, a
 * string for a single facet, an array for a multi one, `true` for a toggle, no key for no choice).
 */

/** The values chosen in a single or multi facet; a toggle, or no choice, holds none. */
export function chosenValues(selection: EventsFilterSelection, key: string): readonly string[] {
  const value = selection[key];
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') return [];
  return typeof value === 'string' ? [value] : value;
}

/** The value chosen in a single facet, or `null`. */
export function chosenValue(selection: EventsFilterSelection, key: string): string | null {
  return chosenValues(selection, key)[0] ?? null;
}

/** Whether a toggle facet is on. */
export function isSwitchedOn(selection: EventsFilterSelection, key: string): boolean {
  return selection[key] === true;
}

/** The selection with one facet's choice stored; the key is dropped when nothing is chosen or a toggle is off. */
export function withChoice(
  selection: EventsFilterSelection,
  key: string,
  next: string | readonly string[] | boolean | null,
): EventsFilterSelection {
  const others = Object.fromEntries(Object.entries(selection).filter(([name]) => name !== key));
  const isEmpty =
    next === null ||
    next === false ||
    next === '' ||
    (typeof next !== 'string' && typeof next !== 'boolean' && next.length === 0);
  return isEmpty ? others : { ...others, [key]: next };
}

/** Whether a facet has a choice made in the selection. */
export function isChosen(selection: EventsFilterSelection, facet: EventsFacet): boolean {
  return facet.kind === EventsFacetKind.Toggle
    ? isSwitchedOn(selection, facet.key)
    : chosenValues(selection, facet.key).length > 0;
}

/** Whether any facet has a choice made: what "Clear all" shows for, with a search. */
export function hasChoices(selection: EventsFilterSelection, facets: readonly EventsFacet[]): boolean {
  return facets.some((facet) => isChosen(selection, facet));
}

/** The facets behind Filters, those the kit marks `placement: 'popover'`. */
export function popoverFacets(facets: readonly EventsFacet[]): readonly EventsFacet[] {
  return facets.filter((facet) => facet.placement === EventsFacetPlacement.Popover);
}
