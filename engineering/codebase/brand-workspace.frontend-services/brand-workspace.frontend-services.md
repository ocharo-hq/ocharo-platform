# Desk frontend

*Last updated: 2026-12-23*

> Desk's pnpm workspace: the operator app in `apps/web/`; run every command from this root.

## Commands

- `typecheck` (with the SFC compiler check), `lint`, `format:check`, `test`, `build`
- `build` also copies `apps/web/dist` into the API's generated `wwwroot/`

---

## Kept work

What a page asks about before it is left is kept in the tab when its session ends, in one way for drafts, products and designs:

- a kept text is one version of one record, with its owner, its time and the revision it was typed over; versions wait side by side, none replaces another, and only their owner sees them
- a version waits until it is saved or discarded; restoring one first keeps what is on screen as a version of its own
- a restored draft or product is saved against the revision it was typed over; when a newer one is there, the page names who saved since and where the two differ, and asks before it saves over it, as often as it takes. A no sends nothing and keeps the text. A design comes back as a new copy
- the words of a field still being typed in belong to the text, whether the session ends, the page is left or another version is restored
- words typed for one design element stay with it: a press elsewhere hands them over before the page answers it, a finger only when it lifts, so a scroll leaves the field alone
- the note says "kept" when the tab holds all of it, that the last edits are lost when it holds an earlier part, and "lost" when it holds none

`KeptVersions.ts` stores the versions, `UseTypedCopy.ts` and `UseDesignRecovery.ts` offer them, `UseTypingHandover.ts` hands a field's words over, `UseSaveOver.ts` asks about a newer revision; `KeptWork.test.ts` walks the rule. A page joins with `useTypedCopy`, the release note with its products; the supplier, brand, media and catalogue-settings forms have not joined, and their note says "lost". The catalogue's publication note says beside its field that it is not kept.
