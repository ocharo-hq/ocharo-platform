# Ocharo Trends frontend

*Last updated: 2026-12-23*

> Trends' pnpm workspace: the guides and the review board in `apps/web/`; run every command from this root.

## Commands

- `typecheck` (with the SFC compiler check), `lint`, `format:check`, `test`, `build`
- `deploy` builds, then copies `apps/web/dist` into the API's generated `wwwroot/`

---

## Saving a review

Each review has a version, `updatedAt`, and the API refuses a write made over an older one.

- a draft holds only the fields the person changed, by video id, and outlives filters, pages and places
- a save writes the draft's fields over the video last read, with its `updatedAt`, `null` while never reviewed
- a refusal (409) carries the stored video as `current`: the card takes it and the write is repeated on it
- a note saved by someone else is kept when this draft never edited the note
- the page asks before replacing a note saved by someone else after this note was typed, naming who saved it
- every further refusal over such a note asks again; over an unchanged note the write is repeated unasked
- a status the person did not choose is sent as the version written over holds it
- a write refused with 403 reads the board again, which drops it when the account lost access

---

## Session

- an ended session keeps the cards and drafts, with sign-in offered in another tab
- another person or organization signing in, signing out here, and a refused read drop the board
- an open overwrite question closes with a no when the session ends or the board drops
