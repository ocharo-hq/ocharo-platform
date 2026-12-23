# Domain

_Last updated: 2026-12-23_

Framework-free models and copy.

## Common

- `OcharoWorkflow`: the catalog's key and Ocharo's eight stages with their labels, classes and custom fields.
  `engineering/deployment/events/ocharo-workflow.json` mirrors the spec and a test keeps them equal; the deploy writes
  it with `workflow put --spec`, a visit never does.
- `workflowForPage`: the stored workflow with Ocharo's labels filling what it lacks. Favorites always takes Ocharo's
  label, and Events' default workflow (revision 0) reads as the spec.
- `EventsAddresses`: every place's address and the reading of one; `EventsSections`: the places as the frame lists them.
- `UiMessages`: a phrase's key is its English text. The tables hold uz and ru texts that are not shown for now.
- `OcharoApps`: the app menu.

## Events

- `models/Events`: kinds, scopes, how a member adds an event, the origin of an opened event and a tracking write's spec.
  Scopes come from the country: National (UZ), Central Asia (KZ, KG, TJ, TM), International (every other country). An
  event with no country stands in none, reads "Scope unknown" (OE08) and is kept by no chosen scope.
- `models/EventFavorite`: the star's state. It moves an event between the default stage and Favorites; at a later stage
  it is filled and writes nothing.
- `models/EventSourceLinks`: a source's channel by its web address, and the key one channel is filtered by.
- `models/SavedFilters`: the five address keys kept on the server, compared as one text whatever the order chosen.
- `builders/EventImages`: the backend route of an image's stored copy. The kit falls back to the source link and then to
  the date tile (card) or no image (detail); an image with no copy keeps its source link.
- `builders/EventForward`: Telegram drafts of the chosen events, split below Telegram's text limit.
- `builders/HiddenEvents`: which stages hide an event, and the Feed's query with them left out.
- `constants/`: the pills' one-line hints and their fixed order, as `product/features/events-filters.md` lists them.
- `parsers/`: the address keys and values the Feed and the Calendar share, and the filter card's selection.

## Calendar

- `models/EventsCalendar` decides the days a view reads. The month grid always draws 42 days, so day, week and month
  read the month with a week before it and two after; the year reads its year, the agenda its 31 days.
- An event stands on the days it names, both ends included; one with a start time stands at that time, read in its own
  zone and shown in the browser's. An event known only to its month or year is not drawn.
- By posting or harvest date an event stands at that moment instead.
- A block's colour is its stage: pursued (Favorites, applying, applied), taken part in (confirmed, attended) or not
  tracked. The colours are theme variables the page's own text reads on in both colour modes.
- `models/CalendarFilters` narrows the drawn events. A facet with no choice keeps every event; an event with no value
  for a chosen facet is kept by no choice. Each facet is counted under the search and every other facet's choices, not
  its own, and a chosen value the window no longer holds stays listed so it can be undone.
- City and source names compare trimmed and lowercase, as Events stores them; one channel of a source is a value too.

## Delivery

- `delivery/TelegramDelivery`: Ocharo's default digest (O17): weekly on Monday at 09:00 in Tashkent, in Uzbek, to every
  member, with new events, starts within 30 days and deadlines within 14, without skipped and rejected events (OE05).
- An event's link in a message is its page on this origin, `{id}` filled by Events.
