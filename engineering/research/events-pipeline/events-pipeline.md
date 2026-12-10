# Events pipeline ownership

*Last updated: 2026-11-22*

The plan to move the event pipeline (who saved, applied to or attended an event) out of the Events SDK and into
Ocharo. Evidence, with `file:line` for every claim: [tracking-map.md](tracking-map.md) (read-only map, 2026-11-22).
Nothing here is built yet; the card's bookmark still writes through the SDK's tracking until step 2 ships.

## Decided

Developer, 2026-11-22:

- The Events SDK (the SCFD side) must not track what subscribers do with events; where it does, that is removed.
- The pipeline is tracked only on the Ocharo side: `shortlisted`, `applying`, `applied`, `confirmed`, `attended`.
- The stage `candidate` is removed: the pipeline starts at `shortlisted`, and an event nobody saved has no stage.
- Bookmark: one click saves an event (`shortlisted`), another click removes it. For later stages the click will open
  an overlay with when it was applied, attended and so on, with timestamps; that overlay is a later step.
- Bookmarking is for every role that can read events; the later stages are for the roles that make decisions.
- The event card is product design: it moves from the kit to Ocharo (recommended 2026-11-22, not yet confirmed).

Roles in Ocharo's Identity: `owner`, `admin`, `editor`, `viewer`, `billing` (fixed, no custom roles). Events
permissions today: owner and admin hold read, track, review, admin; editor read and track; viewer read; billing none.

---

## Findings that shape the plan

1. The SDK's tracking list is Ocharo's feed: only it has the kind, city, source and country filters, the sort, the
   cursor, the facet counts and the deadline summary. The plain events list has none of them.
2. Tracking is woven into SCFD intake: a tracked event stays published when its post goes away, and tracking follows
   a merged duplicate to the survivor. An Ocharo store gets no merge signal today.
3. Digests select events by stage inside the SDK; Ocharo's default digest and its deadline reminder both use stages.
4. `candidate` is also the SDK's review state (an event awaiting review). That one stays; only the stage goes, and the
   stage exists only as Ocharo's workflow configuration and test data.
5. `events:track` is also the permission to propose an event, so it cannot be deleted with tracking.
6. Ocharo hosts no Events module, only the HTTP client, and its mirror re-exposes the tracking routes one to one: it
   can switch to its own store behind the same routes. Desk has no tracking. No other consumer exists.

---

## Open decisions

| # | Decision | Default until answered |
|---|---|---|
| 1 | A bookmark belongs to the organization (shared shortlist) or to each user | organization, with who and when |
| 2 | `skipped` and `rejected`: today they hide an event from the feed, calendar, digests and deadlines | dropped |
| 3 | Where stage-based digests and reminders live once the SDK has no stages | open |
| 4 | The feed's filters, sort and counts: the SDK's events list gains them, or Ocharo composes the feed itself | open |
| 5 | A merged duplicate's stage: the SDK signals the merge, or the behaviour change is accepted | open |
| 6 | Which optional tracking fields survive (priority, assignee, notes, fields, references) | only what the UI reads |

- Decision stages can use the existing `events:admin` (exactly owner and admin): no Identity change, no new scope.
- A bookmark for viewers needs only `events:read`, once the store is Ocharo's; today a viewer cannot write tracking.

---

## Order

The SDK keeps tracking until Ocharo no longer calls it: an older Ocharo against an SDK without the routes gets 404.

| Step | Repo | Content | Safe to stop after |
|---|---|---|---|
| 0 | none | The open decisions above | — |
| 1 | SDK, additive, optional | The events list gains what the feed needs from the tracking list; skip if Ocharo composes | yes |
| 2 | Ocharo backend | Own stage table and append-only history (migration `003`, the saved-filters pattern), a one-time copy from the SDK with counts verified, the mirror's routes re-implemented over the SDK events list and Ocharo's store | yes: the SDK still holds the data |
| 3 | Ocharo frontend and deploy | The pipeline starts at `shortlisted`; `candidate` leaves the code, workflow file and docs; bookmark for all four roles, decision stages for owner and admin; the workflow job stops | yes |
| 4 | Ocharo and SDK | Digest and reminder selection by stage, per decision 3 | yes |
| 5 | SDK, breaking | Tracking and workflow leave the contract, module, client, service and kit; a new migration drops the tables (never an edit of an applied one); database backup first | Ocharo must be on step 3 |
| 6 | Ocharo | Re-pin the SDK packages; remove the last tracking and workflow references | done |

---

## Risks

- Dropping the tables is final: copy first, verify counts and history, back up, and keep the SDK tables for one deploy
  cycle after Ocharo runs on its own store.
- Without step 1 or an Ocharo-composed feed, the feed and calendar lose filters, sorts and counts.
- A stage filter spans two stores (events in the SDK, stages in Ocharo): the Ocharo backend filters in memory over a
  small catalog, or the SDK list gains an event-id filter.
- Every place that read an untracked event as `candidate` needs a rule: facet counts, deadlines, calendar tones, digests.
- Saved filters hold a `stages` list per person; values naming removed stages are dropped by the page, no migration.
- Unverified: production row counts (no database read; dev held 68 trackings on 2026-11-10).
