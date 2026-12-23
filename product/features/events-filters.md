# Events filters

*Last updated: 2026-12-23*

Feed and Calendar use one shared filter card with the same controls in the same order.

## Card layout

The Events frontend composes `EventFilterCard` from the frontend SDK’s input primitives.

1. Search by title, organizer, or city.
2. Event types, with icon pills where the card has room for all eight, under a mouse and a finger alike, and a compact
   picker elsewhere.
3. Region, with independent National, Central Asia, and International pills.
4. Date sort, with Occurring, Posted to Events, and Harvested toggles.
5. Results and pagination, with the match count, Clear, and the expansion trigger. Feed loads subsequent pages on
   scroll.
6. Share copies the filter link.
7. Download exports an iCalendar file.

- On phones and upright tablets Search and Kind hold the first row, the other controls follow in rows as they fit, and
  Filters opens in a sheet.
- At 1024 px and wider the controls share one row and Filters expands inline. Where one row is too short for all of
  them, Search and Kind take the first row, as on a phone.
- Under touch every control is at least 44 px. A search field too narrow for its hint reads "Search…".
- A count whose read failed shows a dash, and Reload reads it again.
- The count reads "matches out of total". The total holds every upcoming event the Feed can list: a skipped or rejected
  one only while Stage names its stage. A date range that reaches into the past has no total: the matches stand alone.
- Filters contains Stage, City, Source, and Date range. On the Feed, Date range offers presets such as Upcoming and
  Past. On the Calendar, it offers a custom range.
- The saved-filter offer appears at the top when a shared link brings different choices.
- Feed uses the date group for sorting and Calendar places events by the selected date. Date selections stay in the
  address.
- The calendar file and the Calendar's period each stop at 1,000 events. The page says so and how to reach the rest:
  narrower dates or filters for the file, a shorter period for the Calendar.
- Calendar loads one date axis and one inclusive range per request. Occurring uses overlapping event dates, Posted to
  Events uses catalog publication, and Harvested uses the earliest reported capture.

## Selected events

The always-visible selector in each card’s top-left corner uses the same dimmed glass circle as Favorites. Its colors
invert on selection, with a dark checkmark on a light circle. Selection opens a panel below the filter card with the
count, Clear selection, Forward, Hide, and Favorite. A changed filter clears the selection.

On tablets, a 28 px height aligns the action circles with the card badges. Select, Forward, Favorite,
and source links retain 44 px tap targets.

- Forward opens editable Telegram drafts with event titles, dates, places, and links. Choose a channel and send in
  Telegram.
- Hide moves eligible events to Skipped, and asks first when one of them is Applied or Confirmed. Once every card of the
  Feed is hidden and no Undo is offered, the Feed says that it has no events.
- The bar after a Hide undoes it. An event changed by someone else meanwhile stays as they left it, and the bar says how
  many. An event that could not be moved back stays in the bar with "Try again" and "Dismiss". A Hide by keyboard moves
  the focus to the bar, which then stays open.
- Favorite adds eligible untracked or default-stage events to Favorites.
- Hide and Favorite require tracking permission. Failed writes keep their events selected for retry, also events of
  another page of the feed.

## Pills

Each region pill and each kind has one line that defines it. The line is the hint card's text and the brief for its
icon.

| Facet | Key | Label | One line | Icon idea |
|---|---|---|---|---|
| Region | `national` | National | Events in Uzbekistan. | an Uzbek doppi cap |
| Region | `central-asia` | Central Asia | Events in Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan. | a yurt |
| Region | `international` | International | Events anywhere else in the world. | a globe |
| Kind | `runway` | Runway show | A fashion show where designers present collections on a catwalk. | a catwalk with a standing figure |
| Kind | `trade-fair` | Trade fair | A business fair where brands, makers and buyers meet to sell and source goods. | two stalls with a handshake |
| Kind | `market` | Market | A public pop-up market where independent brands sell straight to shoppers. | a market stall with an awning |
| Kind | `exhibition` | Exhibition | A curated display of fashion, textile or design work that people visit. | a dress form on a stand |
| Kind | `competition` | Competition | A contest or award where designers or brands compete for a prize. | a trophy |
| Kind | `festival` | Festival | A multi-day public celebration of fashion, craft or culture. | bunting flags |
| Kind | `conference` | Conference | A talk-led gathering where the industry shares knowledge and meets. | a speaker at a lectern |
| Kind | `other` | Other | Any event that fits none of these but could still matter to Ocharo. | a sparkle |

## Icon brief

The icons are drawn to this brief and kept in `EventRegionIcons.ts` and `EventKindIcons.ts` of the Events frontend,
joined in one table, `EventPillIcons.ts`:

- One icon per row above, 11 in all, under its key.
- Single colour, drawn with `currentColor`, on a transparent background, so it follows the theme in light and dark.
- 24 px grid, rounded strokes of one weight in the card, no fills except small accents, no text, no outer frame.
- Reads at 16 px next to a label; the tooltip may show it larger.

## Order

Decided with the developer on 2026-11-22. The pills stand in a fixed order on the Feed and the Calendar, whatever their
counts are, so a count that changes never moves a pill and a person finds each where they last left it.

- Region, near to far: National, Central Asia, International. Empty selection means all regions.
- Kind, from what an Ocharo brand sells and shows, through what the public visits, to what the industry shares: Trade
  fair, Runway show (where a brand sells and shows its collection), Exhibition, Market, Festival (the public's events),
  Competition, Conference (the industry's), and Other, the catch-all, always last.
- A kind or region the table does not know keeps its place after the known ones; Other stays last.
- The order lives in one table in the Events frontend (`EventPillOrder.ts`), so a change is one edit. Stage, city and
  source behind Filters keep the order they had.

## Saved filters

Decided with the developer on 2026-11-22. A person's filters are kept on the server and applied on every device, so
opening the Feed or the Calendar anywhere starts where they left off.

- What is saved: the choices of Region, Kind, Stage, City and Source, under the address keys `regions`, `kinds`,
  `stages`, `cities` and `sources`. The search text, the date preset and the sort are not saved.
- One saved set per person and organization serves the Feed and the Calendar: a filter set on one is there on the other.
- Opening a page with none of the five keys in its address reads the saved set and applies it, so the address then shows
  it. A new tab opened with no filter keys reads the saved set from the server in the same way.
- A choice made before the saved set arrives never replaces it (2026-12-23). A tab that holds a set shows it at once,
  and the choice builds on that. A tab that holds none shows the choice and holds it until the first read answers: only
  the filters the person changed are laid over the stored set, which the page then shows and saves; "Clear all" in that
  moment clears all. A tab left before the answer saves nothing of it. After a first read that failed, a choice is kept
  back: it gives way to a stored set, and the page says so.
- An address that holds filters, such as a shared link, wins: the saved set is not applied and nothing is written until
  the person answers or changes a filter. A refresh of the same tab keeps the same filters, since the address holds
  them.
- A link's filters are offered once. A notice at the top of the filter card, in English only, says "These filters came
  from a link. Save them as your filters?" with two buttons: **Save** writes the address's filters now; **Not now**
  saves nothing now, and the person's next change of any filter saves the whole current set as usual. Either button
  closes the notice, and so does changing a filter.
  - It is not shown when the address's filters equal the saved set, when the address holds no filters, or before the
    saved read has answered, so it never flashes. When nothing is saved and the address holds filters, it is shown.
  - "Not now" is remembered for the tab session (browser `sessionStorage`, one key per organization, the value a
    canonical signature of the five keys), so a refresh of the same tab on the same address does not ask again; a
    different set of filters in the address asks again. Storage that is blocked is ignored.
- Every change the person makes is saved after a 600 ms pause, so a run of clicks is one write. Applying a read never
  writes, and a set equal to the one last read or written is not written again.
- "Clear all" in the card writes the defaults: a `PUT` of the empty set, so the stored row exists and holds nothing
  chosen (developer, 2026-11-22). Nothing in the app deletes the saved set.
- Only the person's own choice is saved. Filters that arrive with an address, by a link, Back or Forward, are shown and
  never saved by themselves, so going back from an event never empties the saved set.
- Writes leave in order. When the tab is left, a change still waiting, or a save on its way that the server could still
  refuse, is sent at once and stands whichever of the two the server takes first. Should that last request arrive after a
  choice made later elsewhere, it replaces it.
- The newest choice is kept across tabs and devices: a save made over a set that has since changed elsewhere is sent
  again over the newer one. A person who had already taken that choice back is shown the set saved elsewhere instead.
  After a failed save, a lost answer included, the next choice is sent whatever it is, as what was stored is not known.
- A choice that could not be saved at once, because the session had ended or the save failed, stays with the tab: every
  page opened meanwhile shows it, and it is saved when its person signs in again or opens a page. It gives way when the
  saved set changed elsewhere since, or was never read: the page then shows that set and says "Your last filter change
  was not saved" (2026-12-23).
- A page opened while nothing can be read shows the set last read in that tab, so a choice adds to it.
- A service rolled back to one that counts no revisions refuses a save that names one; that save goes once more
  without it.
- A session that ends keeps the open page, with what was typed and selected on it, while the person signs in again.
- Another person or organization signing in at the same tab gets none of it: the open page is built anew with no filter,
  search, selection, undo bar, notice or half-typed field of the one before, and nothing unsent is saved as theirs.
  Back and Forward open an earlier page without its filters and search, the last person's "Not now" does not answer for
  them, and a person of another organization lands on their own organization's page.
- Apart from a choice that gave way it is silent: a failing read or write changes nothing the person sees, the filters
  keep working on this device, and one warning per session reaches the browser console. Nothing is read before the
  session is signed in with `events:read`.
- The backend serves it at `api/organizations/{organizationId}/me/events-filters` (`GET`, `PUT` with `{ "filters": { … },
  "expectedRevision": 3 }`, `DELETE`); the replay server keeps it in memory and counts no revision.

## Pill anatomy

The region pills, the kind pills and the date sorts are icons alone; the rows of the Kind dropdown carry icon, label and
count.

- An icon pill's label and count are in its hint card and its accessible name.
- The count is in tabular figures and counts what choosing the pill would match (the other facets applied, not its own).
- A pill or dropdown row with a count of 0 is greyed (muted text and icon) but stays pressable, so an address that names
  it can still be undone.
- A chosen pill is filled; a chosen dropdown row carries a check, and the kind shows in the field as an icon-only chip.
- The hint card (a pill's, or a dropdown row's, which opens beside the row) holds the icon, the label, the one-liner and
  the number of events in view. It opens after 350 ms on hover or focus (`pillHintOpenDelay`), changed on 2026-12-10
  from the 5 seconds of 2026-11-22; see the tooltip convention in the backlog. Under touch a pill's card opens below it,
  as a tapped pill keeps it open and the sign-in notice stands above (2026-12-23).
- On a phone there is no hover: the tooltip is reached by long press, or the pill shows its icon and count only.

## Delivery order

1. Finish the filter and phone UI fixes and Telegram forwarding.
2. Build notification configuration.
3. Finish the responsive design pass.
