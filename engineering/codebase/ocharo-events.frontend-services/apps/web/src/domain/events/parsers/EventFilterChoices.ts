import { EventsFacetKind, type EventsFacet, type EventsFilterSelection } from '@wod-sdk-beta/fe-events/kit';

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
