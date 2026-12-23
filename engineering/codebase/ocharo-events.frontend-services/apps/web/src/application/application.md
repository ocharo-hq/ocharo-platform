# Application

_Last updated: 2026-12-23_

Orchestration hooks by domain; `common/` holds what every domain asks for. `product/features/events-filters.md` has the
filter rules, this file how the hooks keep them.

## Common

- `UseIdentitySession`: the Ocharo session over the SDK's; reading follows `events:read`, tracking `events:track` and
  the Telegram delivery `events:admin`, and the API checks each again.
- `UseServedOrganization`: only the session's own organization is served, to a person who may read its events; anything
  else reads as not found, as the API answers. Every route asks it before it renders. It answers for the user last
  signed in at the tab, so a session that ends keeps the open page, with what was typed and selected on it.
- `UseUiLocale`: English only until the SDKs' translation layer improves; a stored or browser language is ignored and
  left as it is, and the uz and ru tables stay for when the choice returns.
- `UseOcharoApps`: the app menu's addresses from `/api/runtime-config`, within a bounded wait, else the build-time ones.
  The local-run addresses stand under both in development only. Served over HTTPS, Events with no address stands at the
  one it is served from; another app without one is left out of the menu.
- `UseFeedback`: the toast bus and the one confirmation dialog; another person starts with no toast or open question.
- `UseUncoveredFocus`: keeps a focused field clear of a notice that sticks over the page's scrolling region.
- `UseNextPerson`: when another person or organization signs in at the tab, the frame drops the open place, clears the
  address's query and builds the place anew, so no filter, selection, question or typed field crosses over. A person of
  another organization is moved to the same section of their own (`ownPath`).
- `UseFocusRefetch`: calls back when the tab is returned to, at most once a minute.
- `UseBuildIdentity`: the API's version for the account menu and the frame's version badge.

## Client and navigation

- `UseEvents` creates the page's `fe-events` client. A visit reads the workflow and never writes it: the deploy does.
- One page serves the Feed and one event (`useEventsNavigation`): the Feed stays mounted behind the event, a move is
  held while the session signs out, and the address keeps its query, so the Feed's filters survive the event.
- An opened event carries its origin in the history entry's state (`eventsOrigin`); its back link goes back in history
  when the entry before is that page, so the page keeps its place, and opens it otherwise.
- The Feed mounts when it is first shown, so an event opened by its own address reads nothing for it.
- `UseEventsSections`: the sidebar's places; the Feed's and the Calendar's links carry the open address's filter keys.
  They follow the person last signed in, so a session that ends keeps them.

## Filters and the address

- `bindAddressFilters` keeps a page's filters and its address in step under the kit's keys, so one address means the
  same filters on both pages. A choice replaces the entry in place, and the query's other keys are left alone.
- Each side acts only when the other differs, and the address is not read while a write is on its way to it.
- The filters own the address only while `active`: the Feed neither reads nor writes the address of an open event.
- Back on the Feed, an entry left before the filters reached it, or one that names none, takes the filters held; any
  other entry's filters win and are shown.
- Filters an address brought are never saved by themselves (`followed` tells `useSavedFilters`); only a choice is.

## Saved filters

- `UseSavedFilters` serves both pages: it reads the saved set when a page opens without filters, applies it through the
  page's own filter state, and offers once to save a link's filters. A tab remembers "Not now" per person.
- Both pages write through one `SavedFiltersStore` per organization and tab: a change waits 600 ms, one write runs at a
  time, only the latest set follows it, and a page reads only after the writes before it have answered.
- A read overtaken by a write changes nothing the store knows; a set equal to the stored one is not written again.
- A write names the revision the server last answered, and none while none was answered. Refused as stale (409), it reads
  again and sends the newest choice on the new revision; a choice taken back to the set last answered takes the server's,
  which the open page then shows. Three refusals give the set up as a failure.
- After a failed save, a lost answer included, the last answer is forgotten, so no later choice counts as taken back.
- Refused as a bad request while naming a revision, a write drops it and goes once more: the service was rolled back.
- When the tab is left, the unsent set, or one on its way under a revision, goes out on a request that outlives it, in
  place of the write underway, naming no revision: nothing would hear a refusal, and it stands whichever lands first.
- A write refused because the session ended is held: it goes out when the same person signs in again.
- Another person at the tab drops every store: nothing unsent goes out, and a page of the last one reads and saves no more.
- A failure is silent for the person and logs one warning a session.

## The Feed

- `createFeedReads` is the client the Feed reads through. It remembers the first page, the counts and each listed
  event's tracking revision, so a return to the tab starts the Feed over only when something is new.
- `withoutHiddenEvents` is what the Feed lists, counts and downloads through: skipped and rejected events stay out
  until the stage filter names them.
- It also knows when the counts failed to load. The kit's Reload reads the list alone, so the page then reads the counts
  again as soon as the list answers; a return to the tab reads them again too, and moves nothing else.
- The Feed does not start over under a selection, once it is scrolled, or while the keyboard stands on a card.
- `UseEventSelection` holds the selected events with the newest tracking the page has seen.
- `UseStageWrites` writes several stages, each at the revision the page last knew: through the Feed for an event it
  lists at that revision, so the card follows in place, and directly for any other. A write goes on after the page is
  left. Runs asked for meanwhile wait their turn, so an Undo pressed during a Hide follows it. Another person at the tab
  ends a run: the rest is neither sent nor reported.
- `UseBulkHide` moves the selection to Skipped and offers Undo, which writes the earlier stages back at the revision the
  Hide left. An event someone changed since stays as it is and is reported; one whose write failed stays in the bar,
  beside the events of a Hide that landed meanwhile. The bar does not close by itself while the session is ended. A
  hidden card stays while the bar or a write `holds` its event.
- `UsePastToClose` reads the ended events Ocharo was still pursuing (OE12) by stage and start day, and keeps those whose
  last day has passed. A failed read keeps the list; a close that meets a newer version reads it again.
- `UseFeedDownload` pages the Feed's own query for the calendar file: the kit's export takes only dates, text, one kind
  and one country, so it would hold events the Feed does not show.

## The Calendar

- `UseEventsCalendar` holds the view, the focused day and the filters, all in the address, and reads the tracking list
  for the days the view shows. A change inside the days already read asks for nothing.
- The filters narrow the events read, in the browser; the facet counts describe that window, never the Feed's range.
- `readTrackedEvents` keeps at most 1,000 events and reads at most 20 pages of 100. By event date a shorter range
  reaches the rest. By posting or harvest date Events serves the newest first with no upper bound, so older events of a
  period can stay out of reach, and the page says so without promising a way.
- A window that did not load has no counts and no download; the events of the last good read stay on screen.
