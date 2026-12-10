# Presentation

_Last updated: 2026-11-25_

Pages and their parts in SDK components. `frame/` is the sidebar (`EventsNav`: the feed and the calendar, then Settings with
the reminders and, for an admin, the Telegram delivery; an icon rail when collapsed) and the phone's bottom bar
(`PhoneNav`: the same places, none behind a menu). `events/pages/EventsPage` is the feed, rendering WoW2 Events' own
screens from `fe-events`' kit (0.0.23) with Ocharo's configuration (OE07): the organization's tracking feed (`EventsFeed` v2: a
grid of the kit's `EventMediaCard`s that loads more on scroll with month dividers for each date order; skipped
and rejected hidden by default, card-level Telegram forwarding and Favorite controls, "Add event" publishing at once, Ocharo's cost
left to the detail) under the filter card it shares with the calendar (`events/EventFilterCard`; developer, 2026-11-22) and one event's detail (`EventDetail`: the facts and sources, with no tracking card until it is redesigned,
the page leaving the kit's `trackable` off); event facts come from their source and are never edited here. An image SCFD stored a copy of shows from the backend's image route on the card and in the detail (the page passes the kit's feed and detail an `imageSrc` resolver that returns the route); when the route fails to load the kit falls back to the image's source link and then to the date tile (card) or no image (detail), and an image with no copy keeps the kit's own rendering, the source image. Until the backend serves the copy (no Files key yet, or Files failing), the route redirects to the image's own source link, so the card shows the source photo as before. The kit's own heading is for screen readers only (`sr-only`), so the page's "Feed" is the one title.
The page holds the kit's filter state (`useEventsFilters`: the search, the choices and the sort, the facets with the server's counts,
the "n of N" pill; the `tracking` and `hiddenStages` options live here, not on `EventsFeed`), keeps it in the address (`filters.toRouteQuery()` written in place and `fromRouteQuery` read on load and on back
and forward, through `bindAddressFilters`; opening an event keeps the address's query), and hands it to the feed as `filters`: the feed
then lists from that state. The calendar download and optional proposal action move into the filter card through
`actions-to`. "Propose an event" is disabled for now (developer, 2026-11-22: "we'll work on it later"): the page's `offerProposal` prop is off by default, so the feed's `canPropose` is off and the button is not drawn; the proposal code and its test stay, and `offerProposal` brings it back. The page also keeps the five facet keys of those filters on the server (`useSavedFilters`, handed the page's `workspace.canRead` as its gate): a page opened with none of them in its address takes the saved set through the filter state, the card's "Clear all" (`@clear`) writes the defaults, and a page opened on a link's filters asks once, through the card's notice (`:offer`, `@accept-offer`, `@decline-offer`), whether to save them. Between the card and the grid sit the feed's attention pills, hidden at zero: the kit's own application deadlines in the next
14 days, and Ocharo's "past to close", passed in through the `attention` prop whose `#attention` slot is
`events/PastEventsStrip`: the ended events Ocharo was pursuing, each closed as Attended or Skipped in one tracking write
(OE12). The strip only shows what the page's `usePastToClose` holds, since the pill needs the count before it unfolds.
`events/pages/CalendarPage`
puts the organization's events on the SDK calendar (`EventCalendarViewer`), coloured by Ocharo's stage (an event not yet
tracked a quiet tint of the info colour, a pursued one a stronger mix of the primary), a block opening the event in the feed; the page itself carries no visible heading, only a screen-reader-only one (it is handed `canRead` by its route and keeps the same saved filters as the feed), and under the top bar sits the same filter card (`events/EventFilterCard`) above the viewer, which keeps its own toolbar (Today, previous, next, the title and the view switcher). Facet counts describe the calendar window. The date group chooses how events are placed, and the download uses the matching events.
`events/EventFilterCard` is the card both pages share: a `Card` of radius `2xl` whose padding shrinks on a phone, built from the fe sdk's input primitives (fe 0.0.64 retired its filter bar: "the SDK ships input primitives, products compose their own bars", developer, 2026-11-22; the kit's 0.0.23 filter state is headless, its facets neutral `EventsFacet`s with no icons or components). A page hands it the kit's facets with their counts (`facetDefinitions`), the kit's label props (`eventsFilterLabels`, so both pages read alike), the selection and the search (`v-model`) and the match and total counts, and takes the choices back; the card filters nothing and knows no page, and it reports "Clear all" (`clear`, after the card has emptied the choices and the search) so a page can write the defaults as the saved set. For a page opened on a link's filters (`offer`) it shows a notice at the top of the card (`data-test="saved-filters-offer"`), English only: "These filters came from a link. Save them as your filters?" with the SDK `Button`s "Save" (`saved-filters-offer-save`, `accept-offer`) and "Not now" (`saved-filters-offer-decline`, `decline-offer`); the card only shows it and reports the answer, the page decides when to offer. Its parts are small components in `events/filters/`, each with one job, which the card routes the kit's facets to by their `kind` and `placement`:

The control order and phone expansion are specified in [Events filters](../../../../../../../product/features/events-filters.md).
`EventKindSelect` switches from pills to a compact picker when the measured strip lacks room.
`EventFilterDownload` supplies the same download control to both pages. SDK pickers handle all the popups.
`EventBulkActions` sits below the card while events are selected. `EventsFeed.setTrackingStages` writes Hide and Favorite
at each event’s current revision and refreshes the feed after the batch.

`reminders/pages/RemindersPage` says the reminder settings are on their way. Each place has a route
wrapper (`*Route`) that serves only the session's own organization, to a person who may read it, and answers anything else as
not found. The session banner and the app menu icons; `delivery/` is the admins' Telegram delivery page, embedding
`fe-events`' digest editor (no back link: the sidebar leads to the feed) (`DigestsPanel`) with Ocharo's stages.
