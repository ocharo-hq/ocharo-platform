# Tests

_Last updated: 2026-11-22_

Vitest unit and component tests over happy-dom; run `pnpm test` from the workspace root after `pnpm install`. No API, browser or
network is needed: each test stubs `fetch` (the session, status, runtime-settings and mirrored Events routes).

- `EventsPage.test.ts` — the feed on `fe-events`' kit (0.0.23, v2) through this app's mirror (OE07): the header as the title alone and the
  kit's own heading only for screen readers, one tracking request with skipped and rejected left out, the shared filter card (the "n of N" pill, Ocharo's
  region pills (National, Central Asia, International), kind dropdown and stages with the server's counts, one facets read per query change, no v1 `variant` or `shownFields`, the kit's own toolbar left out), the sort and the
  month dividers, region pills and the hidden-stages choice sent server-side, titles in English, a quick Shortlist from the card's overflow menu,
  "Add event" (the country through the kit's picker), one event's detail with its facts and no tracking section (no stage, priority, notes, fields
  or history, and no tracking read), no workflow write on a visit (any role, any stored workflow), Ocharo's stage labels in the feed; and the attention pills between the filter card and the cards: the kit's deadlines pill and its
  list with links, the past pill with its count, a past event closed from the slot's strip, no pill at zero, both read again
  after a write in the feed. Scroll loading stays the kit's own test.
  The filter card above the feed: one card holding the search, the region pills, the kind dropdown, the Filters button and the match pill in one row (read on DOM hooks:
  `event-filters`, `event-filter-row`, `event-region-pills`, `event-kind-select`, `event-filters-button`, `event-filter-match`, `event-selected-pill`, `event-filter-clear`), the feed's sort and overflow controls in its one
  actions row at the end of that row, and no "Propose an event" (disabled for now, developer, 2026-11-22: off for an owner, an editor and a viewer; the proposal flow still passes when
  the page is mounted with `offerProposal`, and a viewer is offered none then either); the region pills' and the kind rows' hints, the 5 second open delay and 200 ms fade, a region pill at count 0 greyed and still pressable;
  the region as a single choice with All first and the kind as an SDK dropdown of several (a combobox, no native `<select>` of the card's own: the only one is the kit's sort); the kinds in the dropdown's fixed order
  (the facets route lists runway first, the dropdown Trade fair first) each with its icon; the Filters popover listing the stages, city and the date presets, a chosen stage as a removable chip whose removal reads the feed again;
  a chosen kind written to the address as `kinds` and the feed listed with it; the region, search, sort and the picks behind Filters under the kit's keys with the other query
  kept, and the defaults left out; the page opened on an address's filters and following it on back and forward; a search with a trailing space kept as typed; and
  the filters kept in the address while an event is open and when it is closed; the region pills and the kinds in their fixed order and each with its icon from the one table, the All pill and the other facets with none.
  Saved filters on the feed (the stub holds the saved set; a page opened with it takes it into the address and the pills and writes nothing back; the
  search and sort the address holds kept and not saved; an address with filters wins and reads nothing; no read before the session may read; a chosen kind
  writes `kinds` to the address and saves the five keys once after the pause; "Clear all" writes the empty set with a `PUT` and never a `DELETE`; a failing
  route leaves the filters working and warns once); a refresh of the tab on the address a choice wrote shows the same filters and asks nothing. The offer to
  save a link's filters (the notice `saved-filters-offer` at the top of the card with `saved-filters-offer-save` and `saved-filters-offer-decline`, English only): shown for a
  link whose filters differ from the saved set or when nothing is saved, not when they are equal, not for an address with no filters or only a search or sort,
  not before the saved read has answered nor before the session may read; Save writes once now; Not now writes nothing and the next change writes the whole
  set once; Not now remembered across a remount on the same address and asked again for another set; withdrawn by a change.
  Event images: a card whose image has a `fileRef` shows the backend route (not the source link, not the file id), lazy, with no referrer
  and the title as its alt text; a card with no image keeps the date tile; an image with no copy keeps the kit's own source image; a failed
  stored copy falls back to the source link and then the date tile, and a failed source image to the date tile; the detail shows each stored copy through the route of its own place.
- `EventImages.test.ts` — the image route's path under the organization's prefix, and the `imageSrc` resolver: an image with a `fileRef` resolves to
  the route, absolute against the origin, numbered by its index; one with no copy (none, null or blank) resolves to `null`.
- `CalendarPage.test.ts` — the calendar place: the visible month read through the feed's calls and paged by cursor (capped at 1000),
  all-day and month-only events, stage colours, a new read for the next month and none inside the days read, loading, failure with retry,
  a block opening its event in the feed; and the shared filter card: one card under the heading and above the viewer (a `Card` of radius `2xl`, padding
  shrinking on a phone), never in the viewer's toolbar, which keeps Today, previous, next, the title and the view switcher; Region (All, then the
  three regions, one choice at a time) as pills and Kind as a dropdown (every kind in the fixed order with its count, the panel read from its rows) with their counts counted client-side over the window, the rest behind Filters, the match pill "n of m" and the
  kit's search placeholder; a chosen kind narrowing the drawn events and writing `kinds` to the address with nothing read again; a chosen region narrowing them
  while the region counts stay and the kind counts follow; the choices under the kit's keys (`regions`, `kinds`, `stages`, `cities`, `sources`, `q`) kept in the
  address with the other query, the feed's `when` and `sort` included, opened from the address the feed writes and followed when it changes, and a region that is none ignored;
  the search over titles, cities and organizers; Stage, City and Source selections in their dropdowns, deselection from an option; "Clear all"; the hints, their timing and the greyed
  empty pills and dropdown rows (a chosen empty kind keeping its chosen look); no native `<select>` or `<datalist>` in the card and no mount for the feed's controls; the card shown with no counts and no pill during the bare loading skeleton and counted once the calendar mounts; the region pills and the kinds in
  their fixed order, each with its icon; and the saved filters shared with the feed (the saved set taken on an empty address, an address with filters
  winning (read, not applied), nothing read before the session may read, a chosen kind saved once after the pause, "Clear all" writing the empty set with a `PUT`;
  and the offer to save a link's filters: shown, Save writing once, Not now writing nothing and the next change writing once, and the Not now remembered on a refresh).
- `EventsCalendar.test.ts` — the calendar's model: the window each view reads, all-day blocks with an inclusive end, timed blocks in the
  event's zone shown in the browser's, events with no day and closed stages left out, titles in English, stage colours (theme variables only,
  never a hex; an untracked event never the muted surface), and an event's scope from its country: UZ National, KZ KG TJ TM Central Asia, RU AZ AF and the rest International, no country in none.
- `CalendarFilters.test.ts` — the calendar's filters over six drawn events and two left out: each facet's filter (region with its semantics, kind,
  stage with an untracked event as Candidate, city, source in any spelling and curated), several values at once, facets combined, the search (title in
  any language, city, organizer, case, blank); the counts (each facet counted with the others' choices and the search applied but not its own, the
  catalog's kinds and open stages with their labels, cities and sources most first, a kind or a chosen value the window lacks kept, an empty window,
  the match and drawn totals); the city and source values as Events stores them (trimmed, lowercase); and the address's reading and writing under the kit's keys
  (the region as the kit reads it: the first value, only when it is a region; the old keys and the feed's `when` and `sort` unread) and the filter card's
  selection (the region as one value, the "All" pill choosing none).
- `EventFilterCard.test.ts` — the filter card alone over real `v-model` state, on the kit's neutral facets (no page, no network): the layout (one `Card` of radius `2xl`; the search, the
  region pills, the kind dropdown, Filters and the match pill in one row in that order; the mount for the page's controls last in the row and absent without an id; no chips row and no
  Clear all while nothing is chosen; the phone classes: the search, the Kind dropdown and the mount across the width, the region pills on one scrolling row); the region pills (one choice with
  All first, the order fixed whatever the service sends, choosing another replacing the first and the chosen one clearing it, a count of 0 muted and still pressable, an icon on each but All);
  the Kind dropdown (one SDK `ChipSelect` combobox named Kind, no native select; every kind in the fixed order with an icon, label and count; a kind at 0 greyed (`data-empty`) and selectable;
  several kinds picked with the panel left open; icon-only chips named by their labels; the hints with their 5 second delay and 200 ms fade; a chosen kind shown as chosen); the Filters popover (closed
  until pressed; the facets the kit places behind it with a picker or a switch and its count; a toggle turned on and off; a multiple picker with its counts and `2 selected`; a single picker with its
  Any row; the number of choices on the button; the chips below the row, one choice removed by its chip, a toggle's chip; left out when the kit places nothing behind it; no native select);
  the match pill (`n of m`, the number alone, nothing without a count, a polite live region always mounted, a long count in the reader's locale); the search; "Clear all" (shown for a choice or a search, empties
  both and reports once); and the notice for a link's filters (first in the card, English, Save and Not now reporting the answer, absent without `offer`).
- `EventFilterChoices.test.ts` — the card's reading and writing of the kit's selection: the values of a facet as a list and the one of a single facet, a toggle on only for `true`, a choice stored under
  its key and the key dropped for nothing chosen (null, an empty list, an empty text, a toggle off), the selection never mutated, whether a facet or any facet is chosen, the facets behind Filters,
  and the chips (one for each chosen value behind the button and one for a toggle on, none for an inline facet, a value the facet does not list kept as typed, one value removed from a multiple facet, a
  single facet or a toggle removed by its key).
- `EventFilterQuery.test.ts` — the page-neutral address keys and values: a repeated key read once each and trimmed with no split at a comma, nothing for an
  absent or blank key, the list written back as a list, the search text under `q`; the six keys both pages share and the feed's two more; and the shared keys of
  an address written after a path for a link to the other page, every other key left behind.
- `EventPillHints.test.ts` — the pill hints, on the kit's `EventsFacet` types: the 11 one-liners (3 regions, 8 kinds) as the pills doc has them and covering every region and kind Ocharo
  offers, the 5 second open delay and 200 ms fade, scope and kind options decorated with `hint: { description }` while other facets, toggles and
  options with no line stay the same objects, and no hint for a value that is a member of every object.
- `EventPillOrder.test.ts` — the pills' and the Kind dropdown's fixed order, on the kit's `EventsFacet` types: the table (regions near to far with All first, the eight kinds with `other` last, covering every region and
  kind Ocharo offers), options put in order whatever they came in, an option the table does not know after the known ones and before `other`, no reordering by
  count, the options and their counts kept, and other facets, toggles and facets already in order returned as the same objects.
- `EventPillIcons.test.ts` — the pill icons, on the kit's `EventsFacet` types: the one table of 3 regions and 8 kinds to `lucide-vue-next` icons covering every region and kind (none for All),
  scope and kind options decorated with `icon`, and other facets, toggles and options with no icon, and a value that is a member of every object, left as they were.
- `SavedFilters.test.ts` — the saved filters model: the five address keys (not the search, date or sort), a set read from a query (trimmed, once, nothing else), whether a
  query holds any of the five, the set as one text to compare (order of choices ignored, none empty) and as query values, and the route in the organization.
- `SavedFiltersClient.test.ts` — the client: `GET` answering the set or `null`, `PUT` with the five keys under `filters`, `DELETE` on a 204, the organization in the
  route, and a 400, 401, 404 or 500 problem, a refused connection and an answer of another shape each a failure result and never a throw.
- `UseSavedFilters.test.ts` — the composable over a page's filter state: the saved set applied on an address with none of the five keys (the search and sort kept), an
  address with filters winning (the set read, not applied, nothing written until a change), nothing read or written before the session may read, a choice made before the read
  answers kept, one write for a run of changes after 600 ms with the five keys only, no write for an applied set, a set equal to the one read or written (in any
  order) or a change of the search alone, the empty set written when the last choice goes, a waiting write sent when the page closes, "Clear all" writing the
  defaults with a `PUT` at once and never a `DELETE` (creating the row when nothing is saved, then not again), and a failing call silent with one warning for the session and a retry at the next change.
  The offer to save a link's filters: shown once the read has answered and the filters differ from the saved set or none is saved; not before the read, not before the session may read,
  not when equal in any order, not for an address with no filters or filters the page reads as none, not when the read fails; Save writes once now; Not now writes nothing and the next
  change writes the whole set once; withdrawn by a change or Clear all; Not now remembered in `sessionStorage` per organization for that exact set (any order), asked again for another
  set, another organization or a new tab, and storage that throws ignored.
- `EventsNavFilters.test.ts` — the Feed and Calendar links in the sidebar and on the phone bar carrying the open address's shared filter keys (`q`,
  `stages`, `kinds`, `cities`, `sources`, `regions`) and no other (`when`, `sort`, a stray key), clean when it holds none and for Reminders and Telegram
  delivery, and a filter set on the Calendar there on the Feed and back.
- `EventsSections.test.ts` — the sections, their groups and addresses, and Telegram delivery for an admin only.
- `RemindersPage.test.ts` — the reminder settings' placeholder.
- `UsePastToClose.test.ts` — "Past, not closed" (OE12): the query by stage and last start day, an ended confirmed event listed and a
  running or untracked one not, Attended or Skipped as one tracking write that keeps the rest, a conflict reloading the list, another failure
  kept with the list, and the count of events waiting.
- `PastEventsStrip.test.ts` — the strip (the attention pill's body) over what the hook holds: the ended events with their dates and stage, Attended
  and Skipped asking to close, a viewer offered no action, the changed notice, a failure with its reload, and an event opened in the page.
- `EventsModel.test.ts` — Ocharo's kit configuration (workflow, kinds, scopes with their keys, labels and countries, proposal) and the page's addresses; the
  workflow spec equals `deployment/events/ocharo-workflow.json`, and what the page shows of a stored workflow.
- `EventsFrame.test.ts` — the Ocharo frame: bar, version badge, account menu with versions and no language list, English kept when another is asked, apps menu; the sidebar's
  places for an admin and a member, the open one following the route, the icon rail's stored choice, the phone's bottom bar with every
  place and no More.
- `EventsRouter.test.ts` — `/` to the session organization's feed, the feed, calendar and reminders places, other organizations and missing
  permission as not found, and no Deadlines place.
- `OcharoAppsConfig.test.ts` — the Events entry of the apps menu and its runtime and build-time addresses.
- `TelegramDelivery.test.ts` — the digest editor's defaults (the digest named "Ocharo events", its content in Uzbek) and the mirrored digest routes; no "Deadline reminders" offer.
- `UiMessages.test.ts` — a phrase with no entry answers its English source (new strings need English only), existing entries keep a well-formed
  uz and ru text and their `{params}`, the kit's labels carry English, and no "Showcase events" string is left in the source.
- `UseUiLocale.test.ts` — the interface is English only (developer, 2026-11-20): a stored or browser language is ignored and left as it is, and a
  change to another language is a no-op that stores nothing.
- `ReplayQuery.test.ts` — replay mode's query engine (`dev/ReplayQuery.ts`, over a small inline fixture): a kind and a country filter (unknown countries only when
  let in), an untracked event read as the default stage, a date window (overlap, month precision, undated only when asked), sort by start, publication and deadline,
  facet counts without the facet's own selection, the summary by stage with its nearest deadlines, paging by cursor, and the query strings.
- `helpers/` — the app mount and the router.
