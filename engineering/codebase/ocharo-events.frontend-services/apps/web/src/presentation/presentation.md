# Presentation

_Last updated: 2026-12-23_

Pages and their parts in SDK components. A route wrapper (`*Route`) serves only the session's own organization, to a
person who may read it, and answers anything else as not found (`common/pages/NotFoundPage`).

## Frame

- `frame/EventsNav`: the sidebar, the Feed and the Calendar, then Settings with the reminders and, for an admin, the
  Telegram delivery. As an icon rail the labels show as tooltips; the frame owns the collapse control.
- `frame/PhoneNav`: the same places in the phone's bottom bar, none behind a menu.
- `common/IdentityConnection`: the session banner; it offers sign-in in another tab, so edits here stay. It sticks
  under the bar while the page scrolls, and a focused field is scrolled clear of it.
- `common/FeedbackHost`: the toast host, built anew for another person, and the one confirmation dialog.

## Feed and event

`events/pages/EventsPage` renders WoD Events' own screens from `fe-events`' kit (OE07). Events' facts come from their
source and are never edited here; Ocharo Events never applies, registers or pays.

- The Feed is the kit's `EventsFeed` under the filter card, with month dividers for each date order, and the page's
  "Feed" is the one title: the kit's own heading is for screen readers. Skipped and rejected events show only where the
  stage filter names them.
- A card carries Ocharo's own pills, meta line and sources (`events/cards/`), with Telegram forwarding and the Favorites
  star in its top end (`EventCardActions`).
- The selector on a card opens `EventBulkActions` below the filter card. Hide asks first about an Applied or Confirmed
  event; the bar at the bottom undoes it, and stays with "Try again" for events it could not move back. A hidden card
  stays while the bar holds it, then leaves without a new read, and a month left empty goes with it. Under a stage
  filter that does not name Skipped the Feed reads its list again and the card leaves at once.
- Once every card has left and no Hide can be undone, the page shows the kit's words for an empty Feed in their place.
- The kit's `UndoBar` knows no bottom bar, so on a phone the page lifts it above the frame's own (`.ocharo-undo`), and a
  Hide by keyboard moves the focus into it.
- What the kit draws under 44 px grows to it under touch, in the page's own styles.
- Between the filter card and the cards sit the attention pills, hidden at zero: the kit's application deadlines of the
  next 14 days, and "past to close", whose body is `PastEventsStrip`.
- The calendar file holds the events the Feed's filters list; a line says so when a cap cut it short.
- "Propose an event" is off (developer, 2026-11-22): the page's `offerProposal` prop brings it back.
- One event is the kit's `EventDetail` with its facts and sources. The tracking form stays off until it is redesigned.
  The back link returns to the page the event was opened from.
- An image with a stored copy shows through the backend's route; when that fails the kit shows the source link, then the
  date tile (card) or no image (detail).

## Calendar

`events/pages/CalendarPage` puts the organization's events on the SDK's `EventCalendarViewer`, under the same filter
card.

- The viewer keeps its own toolbar for the period and the view; a block opens its event, whose back link returns to the
  same period, view and filters.
- The card shows no counts until the window shown has loaded, and Download waits for it too.
- The skeleton stands as tall as the calendar did when it was left, so the scroll position holds on the way back.

## Filter card

`events/filters/EventFilterCard` is the card both pages share. A page hands it the kit's facets with their counts, the
labels, the selection and the search, and takes the choices back; the card filters nothing and knows no page. The
control order and the phone layout are in [Events filters](../../../../../../../product/features/events-filters.md).

- `EventRegionPills` and `EventKindSelect` hold the inline facets, each option an `EventFilterPill` with its hint card
  (`EventPillHintContent`). The kinds show as pills once the measured strip has room, whatever the pointer is.
- `EventMoreFilters` lays out the pickers behind the filters button: `EventFacetPicker` for a facet, `EventSourcePicker`
  for the sources and their channels. They unfold in the card, and open in a sheet on a phone.
- `EventFilterDownload` is the download button of both pages.
- The notice for a link's filters stands at the top of the card; the page decides when to offer.
- `events/icons/` holds the pills' and sources' icons, one table each.

## Reminders and delivery

- `reminders/pages/RemindersPage` says the reminder settings are on their way.
- `delivery/pages/TelegramDeliveryPage` embeds `fe-events`' digest editor (`DigestsPanel`) for admins; a member who may
  read the events but not set their delivery is told so.
