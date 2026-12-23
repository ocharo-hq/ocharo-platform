# Events

*Last updated: 2026-12-23*

Ocharo Events is one feed of every event where Ocharo could show its products — national fairs and fashion weeks in
Uzbekistan, weeks across Central Asia, and international fairs and competitions. It answers three questions:
what is coming, what must be decided before a deadline, and where Ocharo stands with each event. WoD Events holds the
events and Ocharo's tracking; the app renders them with WoD Events' own screens (OE07).
[Contract](../../engineering/architecture/events-contract.md).

| Capability | Acceptance |
|---|---|
| Feed | Events grouped by month; undated events kept visible; past events hidden unless asked for; more load a page at a time, with no cap |
| Filters | One [filter card](events-filters.md) for the Feed and the Calendar: region (National · Central Asia · International, derived from the country: Uzbekistan; Kazakhstan, Kyrgyzstan, Tajikistan and Turkmenistan; every other country; an event with no country reads "Scope unknown" and no pill selects it), kind, stage, city, source, dates and free-text search, each with its count |
| Deadlines first | A pill above the cards counts the application deadlines of the next 14 days and opens the five nearest with days left; skipped, rejected and cancelled events never appear there |
| Honest dates | Exact, month-only, expected-from-earlier-editions and not-announced dates read differently; a start time names its zone only when it differs from the reader's |
| Pipeline | Candidate → Favorites → applying → applied → confirmed → attended; skipped and rejected kept as record, out of the feed until the stage filter names them, still counted |
| Close-out | An ended event Ocharo was still pursuing (Favorites, applying, applied or confirmed) waits behind the "past to close" pill above the Feed until one click records it as Attended or Skipped; an ended event Ocharo never tracked asks nothing |
| Calendar | The calendar place draws each event with a known day as a block, coloured by Ocharo's stage, under the same filter card, whose counts are of the loaded window; no region chosen shows every event, those with no country included; the choice stays in the address (`?regions=national&regions=central-asia`) |
| Review | Found events arrive untracked; an editor adds one to Favorites with its star, or selects several and moves them to Favorites or hides them; a Hide can be undone. Adding an event by hand is off for now (developer, 2026-11-22) |
| Event | Facts as the source gave them (ticket price apart from Ocharo's own cost, address, organizer site, each source by name with its listing state), the title in English when the event has one, a calendar file and forwarding to Telegram. The tracking form is off until it is redesigned |

Unknown cost stays unknown, never zero. Ocharo Events never applies, registers or pays on Ocharo's behalf.
Later slices: linking events to the products or catalogue edition shown, and Marketing campaigns attached to an event.
