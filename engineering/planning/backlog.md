# Ocharo Platform — Backlog

*Last updated: 2026-12-24*

## Features

Build order set by the owner on 2026-10-08: **Events → Sourcing → Catalogue**. Later slices of a vector wait until the vectors before it are confirmed.
Owner focus from 2026-10-24: **Events and Sourcing only**, then WoD File Storage and Identity adoption; the dev follow-ups below wait.

| Feature | State | Spec |
|---|---|---|
| Workspace and approvals | shipped v0.1 | [preparation.md](../../product/features/preparation.md) |
| Catalogue editions | shipped v0.1 | [catalogue.md](../../product/features/catalogue.md) |
| Image processing | shipped v0.1 | [image-processing.md](../../product/features/image-processing.md) |
| Sourcing: suppliers, contacts, shared media | shipped v0.1 | [sourcing.md](../../product/features/sourcing.md) |
| Events: showcase events feed | shipped v0.1, on WoD Events since v0.3 | [events.md](../../product/features/events.md); served from WoD Events since 2026-11-10 ([events-adoption.md](../research/events-adoption.md)) |

## Specced next

ChatGPT builds these in the pull order of wow-two-ws `system/sessions/events-integration/tasks/tasks.md`; each row's spec is its id in the named file there. Delete a row when it ships, with any older row it covers.

| Item | Type | Notes |
|---|---|---|
| O13 Prod promotion audit for Ocharo's Events app | engineering | spec in `tasks-platform.md` |
| O15 Ocharo prod Identity keys for Events | engineering | spec in `tasks-platform.md` |
| O16 Promote Ocharo's Events app to prod and read back | engineering | spec in `tasks-platform.md` |
| O01 Sourcing service and app out of Desk (R1) | engineering | spec in `tasks-platform.md` |
| O02 Desk's Sourcing slice leaves; every app links Sourcing (R2) | engineering | spec in `tasks-platform.md` |
| O03 Image service: background-removal relay out of Desk | engineering | spec in `tasks-platform.md` |
| O05 Brand takes the brands list and business cards | engineering | spec in `tasks-platform.md` |
| O07 Catalogue: per-image rights approval | feature | spec in `tasks-platform.md` |
| O09 Catalogue receives Studio's creative imports (E6) | engineering | spec in `tasks-platform.md` |
| O12 Remove Desk; organization switch moves to the frame | engineering | spec in `tasks-platform.md` |
| E31 Add a triage view for untracked sourced events | product | spec in `tasks-events-path.md` |
| OE09 Bind sourced events to SCFD's event entity | feature | spec in `tasks-ocharo-events.md` · harvest, then events; one event per occurrence across sources instead of one per post · held: entities |
| OE10 Show the expected next edition from SCFD's cadence | feature | spec in `tasks-ocharo-events.md` · events + this repo; replaces "estimated from earlier editions" with SCFD's predicted next edition · held: entities, selector |
| OE11 Assign a teammate to a tracked event | feature | spec in `tasks-ocharo-events.md` · Events tracking stores `assignee`, Ocharo never sends or shows it |

## Product and delivery

| Item | Type | Notes |
|---|---|---|
| Photos above 20 megapixels | fix | Preparation and background removal refuse them, so a 24 MP phone photo cannot have its background removed. |
| Desk commerce on large drafts and editions | engineering | Edition media is looked up one file at a time, the edition form is copied whole in memory and a product save compares products by linear search; commerce is planned to leave Desk (O12). |
| Desk closed sets and bounds | engineering | Commerce, preparation and design hold closed sets as strings and write limits as literals. |
| Desk touch targets | fix | Text links are 20-24 px tall on touch screens. |
| Desk forms without kept work | fix | Supplier, brand, media and catalogue-settings forms and the catalogue's publication note do not come back when a session ends; a page joins with `useTypedCopy`. |
| Desk saved copies | fix | "Save copy" keeps the design's public address, so two catalogues claim one until the copy's is changed. |
| Desk files of refused rows | fix | A brand image, organization image or export whose row is refused stays in Files, still referenced; supplier uploads give theirs back. |
| Desk dropdown stays open | fix | Picking the already chosen option leaves the list open (`DeskSelect.vue`); the cause is in the shared fe SDK picker (`SelectPicker`). |
| Per-address limits behind a proxy | engineering | The public limits trust the ingress alone, so behind a Cloudflare proxy visitors would share addresses: restore each visitor's first. |
| Image publish per architecture | engineering | Declare `RuntimeIdentifiers` in the backends' `Directory.Build.props`, so a publish takes `-a` instead of pruning other platforms' files afterwards. |
| Re-pin the WoD packages | engineering | When their publishing resumes (paused on 2026-12-23): fe `0.0.104` tells sign-out from expiry, fe `0.0.114` needs no `AbortSignal.any`, be `11.0.33` brings the PostgreSQL key store, whose keys must be copied once; fe `0.0.119` changed the type of `TextInput`'s number value. |
| Events smoke in CI | engineering | Run `events-e2e-smoke.sh` on released WoD images as a manual CI job; it needs a repository secret. |
| Sidebar tooltips | design | The sidebar's rail (collapsed) shows icons with no labels, so each menu item needs the fe sdk's own tooltip with its label and any badge or state; build it once in the SDK's `SidebarMenu` so every Ocharo app gets it, and keep phone navigation unaffected (developer, 2026-11-22). |
| Remove events without a source link | data cleanup | Queued. `w2 - scfd ig integration` reported its local study complete on 2026-11-23. Recheck published `ocharo-fashion` records across all origins in the owning Events database for a valid external source URL. Hard-delete the matches and their dependent tracking rows and import mappings in one transaction, then verify the remaining records. Preserve original SCFD posts and entities. The replay showed 17 Desk imports and one manually added record without a source URL. Add backend source URL validation. Trace whether Events persists copies of SCFD events and diagram the event, source and entity tables and their foreign keys. |
| Focus under a stuck notice | engineering | Events' `UseUncoveredFocus.ts` keeps a focused field clear of the sign-in banner that sticks over the page. It is generic, so it belongs in the shared frame (the fe sdk's `AppFrame`), where every Ocharo app's notice gets it. |
| Tooltip timing convention | design | Find a good open delay and fade-in time for tooltips by trying them on the Events filter pills (the developer asked for a 5 second pause there), then write them down as a W2 convention and make them the fe sdk `Tooltip` defaults (developer, 2026-11-22). |
| Touch alternative for hover actions | design | Decide one W2 rule for everything that appears on hover (tooltips, hint cards, quick actions), so a phone gets the same content without hover: pick by input capability (`hover: none`), not by screen width; analysis in the 2026-11-22 chat, then built once in the fe sdk and written as a W2 convention (developer, 2026-11-22). |
| Tooltip on a tapped control | fix | The fe sdk's `Tooltip.vue` opens on any focus, and Chromium focuses a tapped button, so a tap leaves its card open over what is near. Open on focus only when the trigger matches `:focus-visible`. Until then Events opens a touched pill's card below it, clear of the sign-in notice (2026-12-23). |
| Ocharo light theme | design | The light theme does not look light (developer, 2026-11-22): review it on every Ocharo app, then tune `ocharoLight`, its ambient and its glass in the fe sdk `Authored.ts`; the dark theme (`ocharoDark`) is approved as it is and stays the reference. |
| Re-enable Propose an event | feature | Open. The Feed's "Propose an event" is disabled for now (developer, 2026-11-22: "we'll work on it later"): `EventsPage` offers it only when its `offerProposal` prop is on, and it is off by default. The proposal code and its test stay; turning the prop on in `EventsRoute` brings the button back. |
| Provider delivery | feature | Connect one authorized provider with durable send receipts. |
| Publishing recovery | engineering | Verify restart, lease expiry and crash-after-send reconciliation. |
| Metrics observations | feature | Distinguish unknown, stale, unsupported and measured zero. |
| Campaign recurrence | feature | Explicit schedules, channel formats and review collaboration. |
| Brand vector masters | feature | Sanitized source SVG and exported brand guidelines. |
| Merchant evidence | feature | Validate order evidence and real workflow attribution. |
| Companion consolidation | engineering | Retained Brand/Catalogue pilots sign in through Ocharo's Identity since 2026-11-03 (G4); consolidating their stores with Desk stays open. |
| Shared app shell | engineering | Ocharo's seven operator apps adopt the one shell the fe sdk lane builds in `@wod-sdk-beta/fe` (`events-integration #59`, `#60`), so the frame matches across apps. Inventory of what each local shell does beyond the frame, what the shell must accept for it and the adoption order: [shell-adoption.md](../research/shell-adoption.md) #1–#5. The shell shipped as `AppFrame` in fe `0.0.45`; all seven apps render through it on dev since 2026-11-10 (shell-adoption.md #6, v0.3 Iteration 7). Left: one home for the copied Ocharo frame pieces and the cross-app theme and language choice (#2, #3). |
| Hosted rollout | engineering | Verify backups, keys, provider configuration and target approval. |
| Identity cutover | engineering | Ocharo people sign in by Telegram through Ocharo's WoD Identity, local → dev → prod, then every app; track: [identity-cutover.md](../research/identity-cutover.md). |
| Own-phone check | verification | Verify Maftuna adds her own phone through the bot's add-phone link, then signs in on her own phone, not through her trusted contact; deferred by the owner on 2026-11-03 (identity-cutover.md #46). |
| Dev sign-in checks | verification | Deferred by the owner on 2026-11-04 (identity-cutover.md #49): read Desk's `GET /api/identity/session` on dev for Ocharo and `desk:*`, run an invite on dev, and complete a sign-in on Marketing, Editorial and Studio, which needs the owner's phone. Also parked by the owner on 2026-11-08 (identity-cutover.md #53, #54): a new browser's wait for a trusted contact's press in Telegram, which needs the owner's phone and a contact, and an own-phone change in a browser, which needs a second number. |
| Dev and prod follow-ups | engineering | Deferred by the owner on 2026-10-24: Marketing's card preview answers 500 on dev; Motion's private site gets no route; dev Desk has no operator yet; prod has never been deployed. |
| Ocharo File Storage adoption | engineering | Brand, Catalogue, Desk and the Assets release store on WoD Files, as do Blog, Marketing and Studio in their repositories: tenant `ocharo` on the shared files host, one bucket per environment. Left: the dev read-back of Desk's export download and commerce, and a later tenant move to Ocharo's own instance ([files-adoption.md](../research/files-adoption.md) § Status). |
| Brand localization | feature | Brand's pages are English only since 2026-11-20: bring uz, ru and a language choice back once the SDKs' translation layer allows it (`CLAUDE.md` § Interface language). |
| Retire the SQLite volumes | engineering | Once `import-sqlite` has run on dev and prod for Brand and Catalogue, drop the `brand-data` and `catalogue-data` volumes' retired SQLite stores and file key rings, the `LegacySqlite` settings, `BrandStorageMovingMiddleware` and its Catalogue twin, the `import-sqlite` verbs and `Microsoft.Data.Sqlite`; blobs stored before WoD Files stay until their migration (Studio's row, `ocharo-studio` backlog). |
| Sweep exceptions | engineering | Four convention rows that v0.2 kept in part still stand, each with what lifts it ([convention-sweep.md § Exceptions](../research/convention-sweep.md#exceptions)): Catalogue's public feed shape until Marketing tolerates omitted nulls (C-3); jobs and the image worker without `config check` until the be sdk has a worker host (D-14); the migration stamp without `+commit` until the be sdk widens its version column (D-32); Desk's HTTPS-only dev server under Ocharo's override (D-40). |

## Owner review

Built in v0.1 and checked by tests or the agent; the owner confirms each in the running app.
Interfaces are English only since 2026-11-20 (`CLAUDE.md` § Interface language), so the interface-language steps wait.

| Item | Type | Notes |
|---|---|---|
| Workspace and build identity | verification | Sign in shows only current memberships; About shows dev with the source revision on local builds. |
| Catalogue editions and languages | verification | Saved edition gives an immutable PDF matching the editorial pages; Uzbek interface edits English content; product edit refreshes a catalogue and keeps its layout; randomize then undo restores every media choice; Arabic, Persian and Urdu show RTL text and exported glyphs; a missing or unconfirmed translation drops the product from web and its bound page from PDF. |
| Image editing | verification | Editing an image leaves the source media unchanged. |
| Named catalogues | verification | Create, rename, duplicate, activate and archive keep history; content language stays independent of the interface; web-only, PDF-only and combined catalogues open the matching designer; web and PDF pages edit independently; theme, copy, media and price flags match the released reader; confirming one product language clears only its indicator; an open review question keeps the product out of public output; 1–9 and 10+ UZS prices persist and reset price confirmation; legacy pricing stays until an explicit edit; a deactivated page leaves preparation and output; unconfirmed products drop their PDF page but web keeps confirmed siblings; publication keeps prior downloads immutable; revoked approval withholds a stale PDF; a second named catalogue in the same language stays separate. |
| Native Catalogue app | verification | Open `https://localhost:8282` without Desk; product edits keep approvals, two UZS bands, image groups and history; the final active image blocks an invalid save; Uzbek interface with an English catalogue; a named Web/PDF catalogue reopens by revision and slug; whole and per-page PDF exports match the designer; explicit publish uses immutable reviewed content; a stale preparation is rejected; blurred dialogs on desktop and full forms on small screens; `import-sqlite` copies an existing SQLite store with IDs and history intact. |
| Catalogue header, launcher and palette | verification | Tablet and phone navigation stays reachable beside branding and Settings; branding stays clear across Uzbek, Russian, English and light and dark; the logo menu opens a responsive grid of app names; focus enters it and Escape returns; another app opens beside unsaved edits; the public reader has no launcher; chevron and hover show the menu; product media and PDF pages stay independent of the theme. |
| Catalogue settings and reliability | verification | One Settings entry holds interface, defaults and data tools; language switches keep authored copy and unsaved defaults; appearance persists after reload; the public reader's Settings holds appearance and language only; a catalogue made in the IDE-run app reopens its designers; a rotated development certificate reaches the restarted frontend; a failed request shows one localized toast and keeps confirmed content; a pending write keeps rows and forms unchanged; a successful write refreshes its region; a failed write removes nothing; refresh shows the mounted colour mode; empty and failed reads show plain labels; table refresh keeps headers and last values; cancelling a draft discard loses no edits; designers open at editing geometry; Rider resolves the local SDK. |
| Desk draft canvas | verification | The restored canvas edits pages and grids. |
| Sourcing in Desk | verification | Supplier routes, people and gallery open with a stepping lightbox; the same photo twice reports the existing item; the shawl bundle twice creates nothing and keeps Desk edits; the owner confirms the slice with real supplier data; populated Sourcing and View settings screens after sign-in; the material-first workbench proposal. |
| Ocharo frame | verification | Desk, Catalogue, Studio, Marketing, Editorial and Brand frames on desktop and phone. |
| Desk on dev | verification | Deploy Desk to dev through Wheelhouse and sign in as the owner. |
| Files review | verification | Product editing layouts and light and dark readability on desktop and mobile; Desk media prepared on dev reads back from Files. |

## Catalogue integration

The reader serves only explicitly published releases; see [catalogue outputs](../architecture/catalogue-outputs.md).

| Item | Type | Notes |
|---|---|---|
| Saved catalogue page titles | fix | Saved page titles keep their old text; reproduce before fixing. |
| Catalogue and Desk ownership | engineering | Reconcile Catalogue and authenticated Desk product and edition ownership through an explicit migration; no cross-store writes or synchronization exist. |
| Saved products | feature | Synchronize signed-in saved products; guest saving stays in the browser. |
| Application lockup | feature | Reuse the reviewed application lockup in Studio and other suitable Ocharo apps. |
| Language typography | verification | Review additional-language typography and authored translations; the 25-language registry does not imply translated content or owner approval. |
| Catalogue designer saves | fix | A design's "Keep mine on the latest" goes over a second later save without saying so; after Undo of a restored design copy the next edit shows the old conflict again with Save off; the edition review closes without a word when a colleague publishes that edition. |
| Catalogue designer focus and drag | fix | Save moves the focus to "Publication and saved history"; the first drag of an element right after typing into it does nothing. |
| Catalogue reads that lag | fix | The sign of unpublished changes reads again when its tab is shown, not when two windows stand side by side; the kept prices of an ended session are described by the list read before it ended. |
| Price saved while leaving Prices | fix | A price saved while leaving the Prices page whose save gets no answer is not kept; only the notice says so. |
| Withdrawal across a restart | verification | Add a named test for a withdrawal that a restart must not undo. `Boot_ShouldLeaveTheFeedEmpty_WhenTheReleaseWasWithdrawnOnPurpose` and `..._WhenTheReleaseWasWithdrawnBeforeTheRollback` exist, so name the uncovered case first. |
| A hidden product back after a rollback | fix | After a rollback, a product that a person's unpublished save had hidden and the old build then showed and archived is public again after the upgrade (it is listed under "removed" on the Releases page). |

## Desk sourcing and event integrations

Design and sources: [analysis](../research/desk/2026-10-09-sourcing-events-integrations.md).

| Item | Type | Notes |
|---|---|---|
| Material requests and offers | feature | Add material requests, supplier offers, quotation evidence and sample review before price comparison. |
| Dev bot token | fix | Revoke and replace `@ocharo_dev_bot`'s token in BotFather, then update Wheelhouse's dev vault; it was briefly pasted into a secret note, since cleared (owner, 2026-11-02). |
| Desk MCP on Identity agent tokens | engineering | Parked: an MCP client gets its own Identity OAuth token, not Desk's browser session, and MCP stays off until then (owner, 2026-11-02). The ticket-authenticated surface left on 2026-11-05; restore its read tools, UI panel and tests from commit `ce3ad7b`. Activation on the intended server and a trusted client follow. |
| Calendar OAuth | feature | Add only after calendar selection and outbound synchronization rules are agreed. |
| SDK refresh timing in Desk | engineering | Adopt it from a released frontend SDK; Desk pins `0.0.97` now, so check whether that release carries the orchestration exports. |
