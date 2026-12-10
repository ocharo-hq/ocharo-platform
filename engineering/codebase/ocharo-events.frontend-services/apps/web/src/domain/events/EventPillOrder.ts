import { hasPillOptions, type EventPillFacet } from '@/domain/events/EventPillOption';

/**
 * The fixed order of the region and kind pills (`product/features/events-filters.md` § Order), by facet key: the same
 * order on the Feed and the Calendar, whatever the counts are, so a pill stays where the person last found it.
 *
 * - Regions go near to far: National (Uzbekistan), Central Asia, International.
 * - Kinds go by what an Ocharo brand sells and shows first, then what the public visits, then what the industry shares:
 *   `trade-fair` (where it sells to buyers) and `runway` (where it shows a collection), then `exhibition`, `market` and
 *   `festival` (the public's events), then `competition` and `conference` (the industry's), and `other`, the catch-all,
 *   always last, whatever else a service sends.
 *
 * A value the table does not know keeps its place among the unknown ones, after every known value and before `other`.
 * This is the one place to change the order; a facet not listed here is left as it came.
 */
export const eventPillOrder: Readonly<Record<string, readonly string[]>> = {
  scope: ['national', 'central-asia', 'international'],
  kind: ['trade-fair', 'runway', 'exhibition', 'market', 'festival', 'competition', 'conference', 'other'],
};

/** The value that always sorts last in a facet it appears in: the catch-all kind. */
const catchAllValue = 'other';

/** Where a value sorts: a listed value at its place, an unlisted one after them all, the catch-all after everything. */
function rank(order: readonly string[], value: string): number {
  if (value === catchAllValue) return order.length + 1;
  const place = order.indexOf(value);
  return place === -1 ? order.length : place;
}

/**
 * The facets with the options of `scope` and `kind` in the fixed order (`eventPillOrder`); every other facet, a toggle
 * among them, comes back as it was, and so does a facet whose options already stand in order. Only the value decides the
 * place, never a count, so a count that changes moves nothing. It takes the kit's facets (`EventsFacet`) and any facet
 * already decorated (`EventPillFacet`), and hands back the same kind.
 */
export function withPillOrder<Facet extends EventPillFacet>(definitions: readonly Facet[]): Facet[] {
  return definitions.map((definition) => {
    if (!hasPillOptions(definition) || !Object.hasOwn(eventPillOrder, definition.key)) return definition;
    const order = eventPillOrder[definition.key]!;
    const sorted = definition.options
      .map((option, index) => ({ option, index }))
      .sort((a, b) => rank(order, a.option.value) - rank(order, b.option.value) || a.index - b.index)
      .map(({ option }) => option);
    return sorted.every((option, index) => option === definition.options[index])
      ? definition
      : ({ ...definition, options: sorted } as Facet);
  });
}
