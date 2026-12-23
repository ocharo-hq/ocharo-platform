# Tests

_Last updated: 2026-12-23_

Vitest unit and component tests over happy-dom; run `pnpm test` from the workspace root after `pnpm install`. No API,
browser or network is needed: each test stubs `fetch` (the session, status, runtime-settings and mirrored Events
routes). The test names tell each case; this page says where a subject lives. Scroll loading stays the kit's own test.

## Feed

- `EventsPage`: the feed on the kit through this app's mirror (OE07): the header, the cards, the filter card over the
  server's counts, the filters in the address, bulk actions, saved filters and their offer, the attention pills, one
  event's page, stored images, and no workflow write on a visit.
- `EventsFeedActions`: the calendar download, past events to close, the way back from an event, an event opened by its
  own address, the bulk Hide, and the return to the tab.
- `EventsReturns`: the saved filters and the scroll survive an event opened and left, whatever address it was opened by.
- `BulkHide`: the undo of a bulk Hide: revisions, conflicts, failures kept for a retry, events of another page.
- `BulkHideOverlap`: Undo pressed while the next bulk Hide is being written.
- `FeedCounts`: counts that failed to load, read again by Reload and by the return to the tab.
- `EventsHiddenCards`: skipped events stay out until the stage filter names them; a hidden card leaves after the undo.
- `EventsHiddenCounts`: the total beside the matches, hidden stages named or not; the words once every card was hidden.
- `EventsFirstPaint`: what a page shows before its first read answers.
- `UsePastToClose`, `PastEventsStrip`: "Past, not closed" (OE12), the read and its strip.

## Calendar

- `CalendarPage`: the viewer, its filter card and its saved filters.
- `CalendarWindow`: the place in the address, overtaken reads, a window over the cap, the return to the tab.
- `CalendarReads`: a month that did not load, a period cut by the cap, the way back, an outage.
- `CalendarSources`: one channel of a source.
- `CalendarFilters`, `EventsCalendar`: the filters and the calendar's model without a page.

## Filter card

- `EventFilterCard`: the card alone over the kit's neutral facets: layout, pills, dropdowns, search, Clear all, notice.
- `EventFilterControls`: a pill's hint card, touch targets, and wording through the translator.
- `EventFilterChoices`, `EventFilterQuery`: the selection, and the address keys both pages share.
- `EventPillHints`, `EventPillIcons`, `EventPillOrder`: the pills' one-liners, icons and fixed order.
- `SavedFilters`, `SavedFiltersClient`, `SavedFiltersStore`, `UseSavedFilters`: the saved set from its model and its
  calls, through the order of reads and writes, to what a page does with it.
- `SavedFiltersRevision`: the revision a save names, a stale one read again and resent or yielded, a lost answer, a
  service rolled back, the tab being left.
- `SavedFiltersSequence`: the store's rule over scripted and random walks of choices, refusals, lost answers, slow and
  failed reads, sessions, pages, link pages, new tabs, people and other devices, checked after each step: no choice lost
  silently, none over a newer one or over a set its tab never read, none with another person.
- `SavedFiltersKept`: a choice kept back, one situation at a time.
- `SavedFiltersEarlyPick`, `EventsReopenedFilters`, `EventsEarlyPick`: a pick made before the read answers or after it
  failed, on a page that holds the set and in a new tab that holds none.
- `SavedFiltersFailedSaves`: two saves never answered, and a choice made while a kept one is read about.
- `EventsPastTotal`, `EventPillHintPlacement`: no total for dates reaching into the past; where a pill's card opens.

## Frame and the rest

- `EventsFrame`, `EventsSections`, `EventsNavFilters`: the shell, its places, and the filters their links carry.
- `EventsRouter`, `EventsModel`: the routes and their guards; the addresses, Ocharo's workflow and the kit's settings.
  The workflow spec must equal `deployment/events/ocharo-workflow.json`.
- `EventImages`, `OcharoAppsConfig`, `RemindersPage`, `TelegramDelivery`: one subject each, as named.
- `OcharoAppsProduction`: a production build links nothing to `localhost`, and lists only the apps given an address.
- `EventsPersonChange`: another person at the tab, with or without an expiry between: nothing of the first one stays,
  nothing of theirs is sent, their history entries lose filters and search, and another organization gets its own page.
- `EventsSessionExpiry`: a session that ends keeps the open page, its typed digest, selection and undo bar.
- `EventsSignedOut`: signed out, the sections and the banner stay, and a filter changed then is saved on sign-in.
- `EventsKeptFilters`: the Feed left and opened again signed out keeps the saved filters; a newer set elsewhere wins.
- `EventsOwnAppEntry`: Events keeps its own entry in the app menu when no address is configured for it.
- `UiMessages`, `UseUiLocale`: the interface is English only (developer, 2026-11-20); a new string needs English alone.
- `ReplayQuery`: the replay server's query engine (`dev/ReplayQuery.ts`).
- [Helpers](helpers/helpers.md): the mounts and the stub servers.
