import { hasPillOptions, type EventPillFacet } from '@/domain/events/models/EventPillOption';

/** The one line of each region and kind, by facet key and option value. */
export const eventPillHints: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  scope: {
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

/** Adds its hint to every option the table lists; other facets and options come back as they were. */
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
