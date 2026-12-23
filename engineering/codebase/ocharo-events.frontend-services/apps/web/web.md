# Web

*Last updated: 2026-12-23*

Events' Vue 3 operator app on the shared `AppFrame`, with its own side navigation like Brand's.

- Built on `@wod-sdk-beta/fe` 0.0.97 and `@wod-sdk-beta/fe-events` 0.0.28 (the Feed and one event's page).
- Places: the Feed, the Calendar, and Settings with the reminders and, for an admin, the Telegram delivery. A phone
  shows the same places in a bottom bar.
- [`src/`](src/src.md): the sources, by layer.
- [`tests/`](tests/tests.md): the unit and component tests.
- `public/`: files with a stable name (icons, splash, first-paint styles).
- [`dev/`](dev/dev.md): development-only helpers. `pnpm dev:replay` serves `/api` from a stored snapshot, no backend.
