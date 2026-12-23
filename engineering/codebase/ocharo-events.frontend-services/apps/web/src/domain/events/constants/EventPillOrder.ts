import { hasPillOptions, type EventPillFacet } from '@/domain/events/models/EventPillOption';

/** The fixed order of the region and kind options, by facet key: the one place to change it. */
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

/** Puts the options the table orders in their fixed order, whatever their counts; other facets stay as they were. */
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
