import { hasPillOptions, type EventPillFacet } from '@/domain/events/EventPillOption';

/**
 * The descriptions for the region buttons and selected Kind pills, keyed by facet and option value.
 */
export const eventPillHints: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  scope: {
    all: 'Events in all regions.',
    national: 'Events in Uzbekistan.',
    'central-asia': 'Events in Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan.',
    international: 'Events anywhere else in the world.',
  },
  kind: {
    runway: 'A fashion show where designers present collections on a catwalk.',
    'trade-fair': 'A business fair where brands, makers and buyers meet to sell and source goods.',
    market: 'A public pop-up market where independent brands sell straight to shoppers.',
    exhibition: 'A curated display of fashion, textile or design work that people visit.',
    competition: 'A contest or award where designers or brands compete for a prize.',
    festival: 'A multi-day public celebration of fashion, craft or culture.',
    conference: 'A talk-led gathering where the industry shares knowledge and meets.',
    other: 'Any event that fits none of these but could still matter to Ocharo.',
  },
};

/** The hover or focus delay for filter hints, in ms. */
export const pillHintOpenDelay = 350;

/** How long a hint card takes to fade in and out, in ms; a starting value like `pillHintOpenDelay`. */
export const pillHintFadeDuration = 200;

/**
 * The facets with a hint on each choice that has one: every option of the `scope` and `kind` facets whose value
 * `eventPillHints` lists gets `hint: { description }`; every other option and facet, a toggle among them, comes back as
 * it was. It takes the kit's facets (`EventsFacet`) and any facet already decorated (`EventPillFacet`), and hands back
 * decorated ones.
 */
export function withPillHints(definitions: readonly EventPillFacet[]): EventPillFacet[] {
  return definitions.map((definition) => {
    if (!hasPillOptions(definition) || !Object.hasOwn(eventPillHints, definition.key)) return definition;
    const hints = eventPillHints[definition.key]!;
    return {
      ...definition,
      options: definition.options.map((option) =>
        Object.hasOwn(hints, option.value)
          ? { ...option, hint: { ...option.hint, description: hints[option.value]! } }
          : option,
      ),
    };
  });
}
