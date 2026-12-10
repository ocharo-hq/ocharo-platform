# Events filters

*Last updated: 2026-11-25*

Feed and Calendar use one shared filter card with the same controls in the same order.

## Card layout

The Events frontend composes `EventFilterCard` from the frontend SDK’s input primitives.

1. Search by title, organizer, or city.
2. Event types, with icon pills on wide hover-capable screens and a compact picker on smaller screens.
3. Region, with independent National, Central Asia, and International pills.
4. Date sort, with Occurring, Posted to Events, and Harvested toggles.
5. Results and pagination, with the match count, Clear, and the expansion trigger. Feed loads subsequent pages on scroll.
6. Share copies the filter link.
7. Download exports an iCalendar file.

- On tablets the first row holds Search, Share, and Download. The second holds Kind, Region, Date sort, and Results.
- On phones the controls wrap inside the card. Filters opens in a sheet on phones and expands inline at wider widths.
- Filters contains Stage, City, Source, and Date range. On the Feed, Date range offers presets such as Upcoming and Past. On the Calendar, it offers a custom range.
- The saved-filter offer appears at the top when a shared link brings different choices.
- Feed uses the date group for sorting and Calendar places events by the selected date. Date selections stay in the address.
- Calendar loads one date axis and one inclusive range per request. Occurring uses overlapping event dates,
  Posted to Events uses catalog publication, and Harvested uses the earliest reported capture.

## Selected events

The always-visible selector in each card’s top-left corner uses the same dimmed glass circle as Favorites. Its colors
invert on selection, with a dark checkmark on a light circle. Selection opens a panel below the filter card with the
count, Clear selection, Forward, Hide, and Favorite. A changed filter clears the selection.

On tablets, a 28 px height aligns the action circles and source pills with the card badges. Select, Forward, Favorite, and source links retain 44 px tap targets.

- Forward opens editable Telegram drafts with event titles, dates, places, and links. Choose a channel and send in Telegram.
- Hide moves eligible events to Skipped. Favorite adds eligible untracked or default-stage events to Favorites.
- Hide and Favorite require tracking permission. Failed writes keep their events selected for retry.

## Pills

Each region pill and each kind has one line that defines it. The line is the hint card's text and the brief for its icon.

| Facet | Key | Label | One line | Icon idea |
|---|---|---|---|---|
| Region | `national` | National | Events in Uzbekistan. | a simple map outline of Uzbekistan |
| Region | `central-asia` | Central Asia | Events in Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan. | four linked dots on a map outline |
| Region | `international` | International | Events anywhere else in the world. | a globe |
| Kind | `runway` | Runway show | A fashion show where designers present collections on a catwalk. | a catwalk with a standing figure |
| Kind | `trade-fair` | Trade fair | A business fair where brands, makers and buyers meet to sell and source goods. | two stalls with a handshake |
| Kind | `market` | Market | A public pop-up market where independent brands sell straight to shoppers. | a market stall with an awning |
| Kind | `exhibition` | Exhibition | A curated display of fashion, textile or design work that people visit. | a framed piece on a wall |
| Kind | `competition` | Competition | A contest or award where designers or brands compete for a prize. | a trophy |
| Kind | `festival` | Festival | A multi-day public celebration of fashion, craft or culture. | bunting flags |
| Kind | `conference` | Conference | A talk-led gathering where the industry shares knowledge and meets. | a speaker at a lectern |
| Kind | `other` | Other | Any event that fits none of these but could still matter to Ocharo. | a sparkle |

## Icon brief

For the generated pill icons:

- One icon per row above, 11 in all, named by its key (`runway.svg`).
- Single colour, drawn with `currentColor`, on a transparent background, so it follows the theme in light and dark.
- 24 px grid, 1.75 px rounded strokes, no fills except small accents, no text, no outer frame.
- Reads at 16 px next to a label; the tooltip may show it larger.

Until the custom icons arrive each pill carries a placeholder from the lucide set, kept in one table in the Events frontend (`EventPillIcons.ts`, the one place to swap them): National a map pin, Central Asia a compass, International a globe, Runway show a shirt, Trade fair a handshake, Market a store, Exhibition a frame, Competition a trophy, Festival a party popper, Conference a microphone, Other a sparkle. The "All" pill has no icon.

## Order

Decided with the developer on 2026-11-22. The pills stand in a fixed order on the Feed and the Calendar, whatever their counts are, so a count that changes never moves a pill and a person finds each where they last left it.

- Region, near to far: National, Central Asia, International. Empty selection means all regions.
- Kind, from what an Ocharo brand sells and shows, through what the public visits, to what the industry shares: Trade fair, Runway show (where a brand sells and shows its collection), Exhibition, Market, Festival (the public's events), Competition, Conference (the industry's), and Other, the catch-all, always last.
- A kind or region the table does not know keeps its place after the known ones; Other stays last.
- The order lives in one table in the Events frontend (`EventPillOrder.ts`), so a change is one edit. Stage, city and source behind Filters keep the order they had.

## Saved filters

Decided with the developer on 2026-11-22. A person's filters are kept on the server and applied on every device, so opening the Feed or the Calendar anywhere starts where they left off.

- What is saved: the choices of Region, Kind, Stage, City and Source, under the address keys `regions`, `kinds`, `stages`, `cities` and `sources`. The search text, the date preset and the sort are not saved.
- One saved set per person and organization serves the Feed and the Calendar: a filter set on one is there on the other.
- Opening a page with none of the five keys in its address reads the saved set and applies it, so the address then shows it. A choice made before the saved set arrives wins over it. A new tab opened with no filter keys reads the saved set from the server in the same way.
- An address that holds filters, such as a shared link, wins: the saved set is not applied and nothing is written until the person answers or changes a filter. A refresh of the same tab keeps the same filters, since the address holds them.
- A link's filters are offered once. A notice at the top of the filter card, in English only, says "These filters came from a link. Save them as your filters?" with two buttons: **Save** writes the address's filters now; **Not now** saves nothing now, and the person's next change of any filter saves the whole current set as usual. Either button closes the notice, and so does changing a filter.
  - It is not shown when the address's filters equal the saved set, when the address holds no filters, or before the saved read has answered, so it never flashes. When nothing is saved and the address holds filters, it is shown.
  - "Not now" is remembered for the tab session (browser `sessionStorage`, one key per organization, the value a canonical signature of the five keys), so a refresh of the same tab on the same address does not ask again; a different set of filters in the address asks again. Storage that is blocked is ignored.
- Every change the person makes is saved after a 600 ms pause, so a run of clicks is one write. Applying a read never writes, and a set equal to the one last read or written is not written again.
- "Clear all" in the card writes the defaults: a `PUT` of the empty set, so the stored row exists and holds nothing chosen (developer, 2026-11-22). Nothing deletes the saved set; the client's `DELETE` call stays but is not used.
- It is silent: a failing read or write changes nothing the person sees, the filters keep working on this device, and one warning per session reaches the browser console. Nothing is read before the session is signed in with `events:read`.
- The backend serves it at `api/organizations/{organizationId}/me/events-filters` (`GET`, `PUT` with `{ "filters": { … } }`, `DELETE`); the replay server keeps it in memory.

## Pill anatomy

The region pills and the rows of the Kind dropdown read alike.

- Left to right: icon (16 px), label, count.
- The count is muted, in tabular figures, and counts what choosing the pill would match (the other facets applied, not its own).
- A pill or dropdown row with a count of 0 is greyed (muted text and icon) but stays pressable, so an address that names it can still be undone.
- A chosen pill is filled; a chosen dropdown row carries a check, and the kind shows in the field as an icon-only chip.
- The tooltip (a pill's, or a dropdown row's, which opens beside the row) is a mini card: the one-liner under the label, with the icon or an image above it, and the number of events in view. It opens after 5 seconds on hover or focus (developer, 2026-11-22). The fade-in time is open: see the tooltip convention in the backlog.
- On a phone there is no hover: the tooltip is reached by long press, or the pill shows its icon and count only.

## Delivery order

1. Finish the filter and phone UI fixes and Telegram forwarding.
2. Build notification configuration.
3. Finish the responsive design pass.
