# Events tracking map: what to move out of the Events SDK into Ocharo

Read-only map, 2026-11-22. Decision input (developer): SCFD-side events do not track what subscribers do; the pipeline (shortlisted, applying, applied, confirmed, attended) lives only in Ocharo; `candidate` goes; the pipeline starts at `shortlisted`. Extra scope (developer): bookmarking is for every role that can read events (owner, admin, editor, viewer); applying, applied, confirmed, attended are decision stages for owner and admin only.

## Path keys (every `file:line` below is relative to one of these)

| Key | Root |
|---|---|
| `SB` | `WS/workbench/wow-two-sdk-beta/wow-two-sdk-beta.events/engineering/codebase/events.backend-services` |
| `SF` | `WS/workbench/wow-two-sdk-beta/wow-two-sdk-beta.events/engineering/codebase/events.frontend-services` |
| `SDK` | `WS/workbench/wow-two-sdk-beta/wow-two-sdk-beta.events` (docs, deployment, product) |
| `OC` | `WS/workbench/mfts-projects/ventures/ocharo-hq/ocharo-ws/workbench/ocharo-platform` |
| `OB` | `OC/engineering/codebase/ocharo-events.backend-services` |
| `OF` | `OC/engineering/codebase/ocharo-events.frontend-services/apps/web` |
| `DB`/`DF` | `OC/engineering/codebase/brand-workspace.backend-services` / `.frontend-services` (Desk) |

## Read this first (the findings that change the plan)

1. **The tracking list is the feed.** `GET catalogs/{c}/tracking` (`SB/packages/Abstractions/Tracking/TrackingQuery.cs:9`) is a superset of the events list (`CatalogEvents/EventQuery.cs:6`): only the tracking query has `Kinds`, `Cities`, `Sources`, `PublishedSince`, `Countries`/`ExcludeCountries`/`IncludeUnknownCountry`, `Sort` and the keyset cursor (`TrackingQuery.cs:42-94`), and only tracking has facets (`TrackingFacetsModel.cs:7`) and the deadline summary (`TrackingSummaryModel.cs:4`). Ocharo's feed, calendar, "Past, not closed" strip and filter counts all read it (section 3). Deleting tracking deletes the only rich event list unless that list moves to `events` first or Ocharo composes it itself.
2. **Tracking is woven into SCFD intake.** `SB/packages/Module/Intake/IntakeProcessor.cs:509` and `:538` keep a tracked event published when its post stops matching, goes gone or merges; `IntakeProcessor.cs:550-566` + `Intake/MergedTracking.cs:20` carry every organization's tracking to the survivor event on an SCFD merge (E18). Removing tracking changes which events intake may pull back to review, and an Ocharo-owned store keyed by event id has no signal for the merge (`EventModel.MergedInto`, `Abstractions/CatalogEvents/EventModel.cs:19`, is assigned only by the reviewer's merge, `Review/ModuleReviewBroker.cs:203`; intake reads SCFD's `mergedInto` at `Intake/IntakeProcessor.cs:488` (`ScfdEventMapper.cs:76`) but never writes it onto the event row; other `MergedInto` hits are `Shared/EventRows.cs:65` and `Persistence/CatalogEventEntity.cs:10`).
3. **Digests select by stage inside the SDK.** `Abstractions/Digests/DigestSelection.cs:37-47` (`TrackedOnly`, `Stages`, `ExcludeStages`), `Module/Digests/DigestDrafter.cs:108-134` (queries `db.Tracking`), `DigestSpecValidator.cs:125-147`. Ocharo's default digest excludes `skipped`/`rejected` and its "deadline reminder" digest selects `shortlisted/applying/applied` (`OB/tests/OcharoEvents.Tests.E2E/TelegramDeliveryRouteTests.cs:90-106`, `OF/src/domain/delivery/TelegramDelivery.ts:51`).
4. **Name overload.** `candidate` is also the review state of an event awaiting review (`EventReviewState.Candidate`, `ICatalogEventsBroker.ProposeAsync`, `/catalogs/{c}/candidates`, review queue). That is NOT the stage `candidate` and must stay. The stage `candidate` exists only as data/config: Ocharo's workflow JSON (`OC/engineering/deployment/events/ocharo-workflow.json`, default stage), `OF/src/domain/events/Events.ts:53-62`, and SDK tests/fixtures. The SDK's own default workflow has no `candidate` (`SB/packages/Module/Workflows/WorkflowStore.cs:16-22`: interested, planning, going, attended, skipped).
5. **`events:track` is also the propose permission.** `POST catalogs/{c}/candidates` needs scope `events.track` + `events:track` (`SB/service/Events.Api/CatalogEvents/Controllers/CatalogEventsController.cs:55-56`), so the scope/permission cannot simply be deleted with tracking (section 6).
6. **No other consumer** of SDK tracking exists outside the two repos: Desk has none (section 4); the only extra hits are docs/session notes and an ignored replay snapshot (section 3.6).

---

## 1. Events SDK backend

### 1.1 Contract (packages/Abstractions)

| Item | file:line | Notes |
|---|---|---|
| `IEventTrackingBroker` | `SB/packages/Abstractions/Tracking/IEventTrackingBroker.cs:8` | `ListAsync` :15, `GetAsync` :22, `PutAsync` :31, `DeleteAsync` :39, `GetHistoryAsync` :46, `GetSummaryAsync(today)` :55, `GetSummaryAsync(query)` :63 (default method), `GetFacetsAsync` :73 |
| `IEventWorkflowsBroker` | `Workflows/IEventWorkflowsBroker.cs:8` | `GetAsync` :13, `PutAsync` :19 |
| Tracking models | `Tracking/TrackingModel.cs:6`, `TrackingSpec.cs:6`, `TrackedEventModel.cs:6`, `TrackingPage.cs:6`, `TrackingHistoryEntryModel.cs:4`, `TrackingReference.cs:6`, `TrackingPriority.cs:4`, `TrackingSort.cs:5` | per-organization record: stage, priority, assignee, notes, fields, references, revision, created/updated |
| Query/facet/summary models | `Tracking/TrackingQuery.cs:9`, `TrackingFacetsModel.cs:7`, `TrackingFacetCount.cs:9`, `TrackingDeadlineFacet.cs:7`, `TrackingSummaryModel.cs:4`, `TrackingSummaryQuery.cs:6`, `UpcomingDeadlineModel.cs:6` | the "feed" half (country/city/kind/source filters, sorts, counts) is not tracking-specific |
| Workflow models | `Workflows/WorkflowModel.cs:6`, `WorkflowSpec.cs:6`, `WorkflowStageModel.cs:4`, `StageClass.cs:4` | `StageClass` Open/Active/Won/Lost; Lost leaves deadlines out of the summary |
| Import carries tracking | `Imports/EventImportTracking.cs:7`, `EventImportRow.cs:26`, `EventImportMapEntry.cs:13`, `EventImportOutcome.cs`, `EventImportReport.cs:15`, `IEventImportsBroker.cs:5` | `wow2.events-import.v1` row `tracking` block |
| Digest selection | `Digests/DigestSelection.cs:37` (`TrackedOnly`), `:42` (`Stages`), `:47` (`ExcludeStages`) | |
| Scopes/permissions | `EventsScopeConstants.cs:13` (`events.track`), `EventsPermissionConstants.cs:10` (`events:track`) | also guard propose (finding 5) |
| Routes | `EventsRouteConstants.cs:36` (`tracking`), `:39` (`api/events/v1/workflow`); `:17` `candidates` is NOT tracking | |
| Errors/limits | `EventsErrors.cs:18` (`TrackingNotFound`), `:52` (`StageUnknown`); `EventsConstants.cs:25` (`MaxNotesLength` 8000), `:40` (open-deadline window comment) | |
| Package text | `WoW.Two.Sdk.Beta.Be.Events.Abstractions.csproj:4,10`, `contract.md` (28 term lines: § Brokers :15-17, § HTTP mirror :56-62, :64-65, § Tracking list :91-142, § Digests :171-179, § Imports :224-238) | |

HTTP routes (contract.md:56-65; controllers):

| Route | Controller:line | Policy (scope, person permission) |
|---|---|---|
| `GET catalogs/{c}/tracking` | `SB/service/Events.Api/Tracking/Controllers/TrackingController.cs:24-25` | `events.read`, `events:read` |
| `GET …/tracking/facets` | `TrackingController.cs:35-36` | read |
| `GET …/tracking/summary` | `TrackingController.cs:47-48` | read |
| `GET …/tracking/{eventId}` | `TrackingController.cs:73-74` | read |
| `PUT …/tracking/{eventId}` | `TrackingController.cs:84-85` | `events.track`, `events:track` |
| `DELETE …/tracking/{eventId}` | `TrackingController.cs:96-97` | `events.track`, `events:track` |
| `GET …/tracking/{eventId}/history` | `TrackingController.cs:109-110` | read |
| `GET api/events/v1/workflow` | `Workflows/Controllers/WorkflowController.cs:20-21` | read |
| `PUT api/events/v1/workflow` | `WorkflowController.cs:29-30` -> policy `events.workflow.write` (`Auth/EventsAuthConstants.cs:10`; `EventsAuthServiceCollectionExtensions.cs:25`) | scope `events.track` + person `events:admin` |
| Query binding | `Tracking/Models/TrackingQueryParameters.cs:11` | |

### 1.2 Persistence (packages/Module)

| Table | Migration | Columns / key | file:line |
|---|---|---|---|
| `events_workflows` | `002-catalog` | PK `(issuer, organization_id)`; `stages` jsonb, `default_stage`, `fields` jsonb, `revision`, `updated_at` (no author) | `SB/packages/Module/Migrations/002-catalog/Apply.sql:160-170`; entity `Persistence/WorkflowEntity.cs`; map `EventsDbContext.cs:110-118` |
| `events_tracking` | `002-catalog` | PK `id` (uuid v7); unique `(issuer, organization_id, event_id)` `ux_events_tracking_event` :193; `stage`, `priority` (high/normal/low), `assignee`, `notes` (<=8000), `fields` jsonb, `refs` jsonb, `revision`, `created_at`, `updated_at`; FK `event_id` -> `events_catalog_events` (no cascade) | `Apply.sql:172-193`; entity `Persistence/TrackingEntity.cs`; map `EventsDbContext.cs:120-130` |
| `events_tracking_history` | `002-catalog` | `tracking_id` FK ON DELETE CASCADE, `from_stage`, `to_stage`, `actor_issuer`, `actor_subject`, `at`; index `(tracking_id, at)` | `Apply.sql:195-207`; entity `TrackingHistoryEntity.cs`; map `EventsDbContext.cs:132-136` |
| `events_import_map.tracking_id` | `002-catalog` | nullable uuid, no FK, set by imports | `Apply.sql:217`; `Persistence/ImportMapEntity.cs:12` |
| `events_digests.selection` (jsonb) | `005-digests` | holds `stages`/`excludeStages`/`trackedOnly` inside the JSON | `005-digests/Apply.sql:15` |
| Rollback of 002 | | drops history, tracking, workflows (and everything else) | `002-catalog/Rollback.sql:4-6` |

Migrations present: 001-baseline, 002-catalog, 003-review-actor, 004-post-catalog, 005-digests, 006-event-source-state, 007-source-matching (`SB/packages/Module/Migrations/`); next number is 008. Only 002 and 005 touch tracking data. `DbSet`s: `EventsDbContext.cs:23-25`.

### 1.3 Module code

Tracking-only (delete with the feature):

| File | file:line | What |
|---|---|---|
| `Module/Tracking/ModuleTrackingBroker.cs` | `:26` (class), `:29` List, `:69` Facets, `:88` Get, `:104` Put, `:158` Delete, `:179` History, `:199/:203` Summary | 329 lines |
| `Module/Tracking/TrackingFilter.cs` | `:12` | list/facet filter (199 lines) |
| `TrackingFacets.cs:15`, `TrackingOrder.cs:18` (uses `Shared/KeysetCursor.cs`), `TrackingRows.cs:8`, `TrackingRules.cs:10`, `TrackingTarget.cs:10`, `TrackingValues.cs:10`, `TrackedRow.cs:7` | | |
| `Module/Workflows/ModuleWorkflowsBroker.cs:19`, `WorkflowStore.cs:9` (default workflow `:12-24`) | | |
| `Module/Intake/MergedTracking.cs:20` | | E18 carry |
| DI | `Module/EventsModuleServiceCollectionExtensions.cs:82-83` (and usings :24-28) | |
| `Shared/KeysetCursor.cs` | used only by `ModuleTrackingBroker.cs` and `TrackingOrder.cs` (grep); events list uses `PageCursor` | go with tracking, or become the events list's cursor |

**Shared helpers that live in `Module/Tracking/` and must be relocated, not deleted:**

| File | Also used by (grep) |
|---|---|
| `EventListFilter.cs:18`, `EventListQuery.cs:11` | `Calendar/ModuleCalendarBroker.cs`, `CatalogEvents/ModuleCatalogEventsBroker.cs`, `Imports/ModuleImportsBroker.cs`, `Intake/IntakeProcessor.cs` |
| `EventModels.cs:10` | `CatalogEvents/ModuleCatalogEventsBroker.cs`, `Review/ModuleReviewBroker.cs` (a second `EventModels` exists in `Module/CatalogEvents/EventModels.cs`) |
| `StoreErrors.cs:7` | `Imports/ModuleImportsBroker.cs`, `Digests/DigestRunner.cs`, `Workflows/ModuleWorkflowsBroker.cs` |
| `JsonComparison.cs:6` | `Imports/ModuleImportsBroker.cs`, `Intake/IntakeProcessor.cs:151` |

Cross-cutting readers of tracking inside the Module:

| Where | file:line |
|---|---|
| Intake keeps tracked events published (unmatched/gone/merged holds) | `Intake/IntakeProcessor.cs:509`, `:538-539`, docs `:23-24`, `:455-475` |
| Intake carries tracking on SCFD merge | `IntakeProcessor.cs:550-566` -> `MergedTracking.CarryAsync` |
| Imports validate against the workflow and write tracking + history | `Imports/ImportValidation.cs:80-90`, `ImportRowInput.cs:12,20`, `ImportWrites.cs:22,31`, `ModuleImportsBroker.cs:64-66,123,183-221,267-339,359,364` |
| Digest selection | `Digests/DigestDrafter.cs:50-55,108-134` (and `Module.Workflows` using :7), `DigestSpecValidator.cs:125-147`, `ModuleDigestsBroker.cs` (selection mapping) |
| Archive keeps tracking | `Abstractions/CatalogEvents/ICatalogEventsBroker.cs:52` (doc) |

### 1.4 Client, Testing, Events.Api

| Project | file:line |
|---|---|
| Client | `SB/packages/Client/Tracking/ApiEventTrackingBroker.cs:9` (99 lines), `Workflows/ApiEventWorkflowsBroker.cs:9`, DI `EventsClientServiceCollectionExtensions.cs:66-67`, `README.md:4` |
| Testing | `SB/packages/Testing/Conformance/EventTrackingBrokerConformance.cs:14` (22 tests, 450 lines), `EventWorkflowsBrokerConformance.cs:10` (6 tests, 90 lines), `EventsBrokerSet.cs:17-18,27-28` (`Tracking`, `Workflows` members); touched: `CatalogEventsBrokerConformance.cs:45,63`, `EventDigestsBrokerConformance.cs:126-147`, `EventImportsBrokerConformance.cs:15,32-40,102`; `README.md:7,12`, csproj `:4` |
| Events.Api | controllers above; `Auth/EventsAuthConstants.cs:10`, `EventsAuthServiceCollectionExtensions.cs:21,25`, `EventsConsoleSettings.cs:19`; `CatalogEvents/Controllers/CatalogEventsController.cs:55-56` (propose scope); `Imports/Controllers/ImportsController.cs:15` (doc) |
| Operator verb `workflow put` | `SB/service/Events.Api/Provisioning/ProvisionArguments.cs:29,67-69,76-86`, `ProvisionCommand.cs:14-27,99-100,135-265`; registered `Configurations/EventsVerbs.cs:13,22`; `Program.cs:5` (doc). `catalog ensure`, `import`, `event show` are separate and stay |
| Deploy docs | `SDK/engineering/deployment/deployment.md:30,90-104` (`workflow put` usage), `SDK/engineering/deployment/deploy.yml:8`, `SDK/product/product.json:5` |

### 1.5 Tests covering the SDK backend (counts)

| Area | File (tests) | Tracking/workflow tests |
|---|---|---|
| Conformance suites | `Testing/Conformance/EventTrackingBrokerConformance.cs` (22), `EventWorkflowsBrokerConformance.cs` (6); run by `tests/Events.Tests.Conformance/Module/ModuleConformanceTests.cs:31,39` and `Client/ClientConformanceTests.cs:31,39` (fixtures `ModuleEventsFixture.cs:43-44`, `ClientEventsFixture.cs:63-64`) | 28 tests x 2 forms = 56 runs |
| Integration | `Tracking/TrackingBrokerTests.cs` (13), `TrackingListQueryTests.cs` (15), `Workflows/WorkflowsBrokerTests.cs` (6), `Workflows/OcharoWorkflow.cs` (helper, stage `candidate` :10,28) | 34 |
| Integration, mixed | `Intake/IntakeLifecycleTests.cs` (16; tracking-bound: :66, :125, :170, :199, :242, :260, :279, :307, :443), `Imports/ImportsBrokerTests.cs` (7; :22 stage history, :85 stage, :141 evidence) + `DeskBundle.cs:38,56`, `Digests/DigestDeliveryTests.cs` (11; :193, :224) + `DigestHost.cs:112-140` (`TrackAsync`, `RestageAsync`, `WorkflowAsync`), `CatalogEvents/CatalogEventsBrokerTests.cs:73-81,309-312` (1), shared helpers `Tracking/CatalogSeed.cs`, `Tracking/TestResults.cs` (namespace `Events.Tests.Integration.Tracking` used by Calendar, Digests, Imports, Workflows tests: relocate, do not delete) | about 9 + 3 + 2 + 1 |
| E2E | `tests/Events.Tests.E2E/TrackingListApiTests.cs` (4), `ProvisionCommandTests.cs` (18; workflow-put tests :53-228 = 10, plus :252/:280/:303 call `workflow put` as setup), `EventsApiAuthTests.cs:66` (1) | 15 + 3 setups |
| Unit | `Events.Tests.Unit/Client/EventsClientWireTests.cs:68,83,100` (3 of 12), `Digests/DigestSpecValidatorTests.cs` (stage cases :24-39, :50-69; 2 of the file's 2 tests), `Shared/KeysetCursorTests.cs` (scope string only) | 5 |
| Migrations | `tests/Events.Tests.Migrations/MigrationTests.cs`, `MigrationRulesTests.cs` | generic apply/rollback; no table names, so a new migration is covered automatically |

---

## 2. Events SDK frontend (`SF/packages/fe-events`, `SF/apps/web`)

| Layer | Item | file:line |
|---|---|---|
| contracts | tracking mirror | `src/contracts/TrackingModels.ts` (57 term lines; priorities :6, sorts :10, `TrackingQuery` :51, `TrackingSpec` :96, summary :130, facets :166) |
| contracts | workflow mirror | `src/contracts/WorkflowModels.ts:4-24` |
| contracts | routes | `src/contracts/EventsRoutes.ts:16,19,50-56,65,96-140` (`trackingQueryParams`, `trackingFacetsQueryParams`, `trackingSummaryQueryParams`) |
| contracts | digest/import mirrors | `DigestModels.ts:44-51`, `ImportModels.ts:3,9-24,40`, exports `index.ts:62-86,94,131-133`, permissions `EventsConstants.ts:27,36` |
| kit client | calls | `src/kit/client/CreateEventsClient.ts:121-161` (interface: `listTracking`, `getTrackingFacets`, `getTrackingSummary`, `getTracking`, `putTracking`, `deleteTracking`, `getTrackingHistory`, `getWorkflow`, `putWorkflow`), impl `:292-321` |
| kit client | decoders | `src/kit/client/EventsDecoders.ts:48-50,84-105` |
| kit hook | filter state, dual mode (`tracking` on/off) | `src/kit/hooks/UseEventsFilters.ts:49-54` (options `tracking`, `workflow`, `hiddenStages`), `:77-96`, `:121`, `:157-172` (reads `getWorkflow`), `:215-247` (stage/priority/hidden -> `stages`/`excludeStages`/`priority`), `:251-252` (facets calls), `:335-356` (stage facet and "Show hidden"), `:389-391` ("High priority" toggle), `:422-424`, `:439-449`, `:474-495` (sort), `:514-520` |
| kit components | `EventsFeed.vue` | props `workflow` :85, `quickStages` :89, `canTrack` :90, emit `tracked` :135, write `putTracking` :184, summary :193, list :206, quick-stage write :320-331, proposal tracking :355-359, :426, :441, card wiring :491-494 |
| kit components | `EventMediaCard.vue` / `EventMediaCardSlots.ts` | props :64-92, emit `track` :103, stage pill :143-153,:306, quick menu :159-162, high-priority mark :164,:322-336; slots `:6,35-56` |
| kit components | `EventsFeedActions.vue` | sort (tracking only) :12,29,37,45,64 |
| kit components | `EventsDeadlines.vue` | summary + stage badge :5,16,28,42,113 |
| kit components | `TrackingForm.vue` (333 lines) | reads workflow/tracking/history, writes/deletes :46-73,148-166; exported `kit/index.ts:118` |
| kit components | `EventDetail.vue` | `trackable`, `shownFields`, `hiddenFields` :56-63, `getTracking` :105, `trackingSaved` :98,:192-194, form :419 |
| kit components | `EventProposalForm.vue` | `initialTracking` :28-30, writes tracking after create :67-78,:88-91; `EventProposalOptions.ts:5-7` |
| kit text/helpers | labels, messages, facets, fields | `text/EventsLabels.ts:58-61,106,116-118`; `text/EventsMessages.ts:61-117` (`untrackedMarker` :70 is defined and used nowhere), `:310-324`, `:511-517`; `facts/TrackingFields.ts:4-104` (exported `kit/index.ts:76`); `facts/EventRegions.ts:35-41`; `facts/EventsFacets.ts:33,55`; `kit/index.ts:76,118` |
| admin | digest stage pickers | `src/admin/presentation/DigestEditor.vue:34-35,64-66,83-92,113-114,148-159,200-212,455-499` (`trackedOnly` :455-457); `DigestsPanel.vue:6,34-42,163`; `admin/digests/DigestDraft.ts:27-29,73-75,108-110` |
| admin | not tracking | `CatalogEventsTable.vue`, `EventSourcesPanel.vue`, `ImportPanel.vue`, `IntakeStatusPanel.vue`, `Review*.vue`, `Observations*.vue` (no term hits) |
| package gate | export check | `scripts/check-package.mjs:46-66,96,107` (lists tracking exports), `README.md` (42 term lines) |
| apps/web console | none | `src/presentation/{review,events,digests,imports,intake,observations}/pages/*` have no tracking logic (`EventsPage.vue`, `ReviewPage.vue` 1 incidental hit each); console composes `./admin` (CLAUDE.md:33) |
| apps/web dev pages | feed + card galleries use tracking | `feed.html`, `cards.html`, `src/bootstrap/feed.ts`, `presentation/gallery/FeedGallery.vue:12-13,32-35,71-73,86`, `FeedFake.ts:16-24` (workflow default `candidate`) and `:82-150,:160`, `CardSamples.ts:12-19` (`sampleDefaultStage = 'candidate'`, quick stages), `CardGallery.vue:9-12,77-83` |

FE tests (its): `tests/TrackingFeed.test.ts` 30, `TrackingScreens.test.ts` 26, `EventMediaCard.test.ts` 51 (49 term lines), `EventsFilters.test.ts` 18, `EventsFeed.test.ts` 20, `EventsClient.test.ts` 23, `KitHelpers.test.ts` 15, `DigestsPanel.test.ts` 21, `DigestDraft.test.ts` 8, helpers `FeedPage.ts`, `Fixtures.ts`; `apps/web/tests/FeedGallery.test.ts` 3, `CardGallery.test.ts` 1. Not tracking: `EventDates`, `CatalogEventsTable`, `EventSourcesPanel`, `ImportPanel`, `ReviewQueue`, console `Pages`, `Session`, `Architecture` tests (0 term lines).

---

## 3. Ocharo Events app

### 3.1 Backend: a pass-through over the Events HTTP client; no tracking table of its own

| Question | Answer | file:line |
|---|---|---|
| Hosts the Events module in process? | No. It registers the HTTP client only (Form 2/3) | `OB/OcharoEvents.Api/Configurations/HostConfiguration.Extensions.cs:79-88` (`AddEventsClient`); pins `OB/Directory.Packages.props:18-19` (`Events.Abstractions`, `Events.Client` 10.0.22-beta); no `Events.Module` reference anywhere (grep) |
| Own PostgreSQL | schema `ocharo_events`: Data Protection keys + saved filters only | `OB/OcharoEvents.Persistence/Migrations/001-baseline/Apply.sql:1-12`, `002-user-events-filters/Apply.sql` |
| Tracking routes it exposes (1:1 mirror of the SDK's) | list, facets, summary, get, put, delete, history | `OB/OcharoEvents.Api/Events/Controllers/EventsApiController.cs:29-32` (route `api/organizations/{organizationId}/events-api/api/events/v1`, `[Authorize]`, `[OrganizationAccess]`), `:42-106` |
| Workflow routes | GET `:140-142`; PUT `:146-150` (admin only, "no page calls it", deploy writes it) | same file |
| Propose | `:135-137` (`candidates`) | review-state meaning, stays |
| Calls into SDK | `OB/OcharoEvents.Infrastructure/Events/Services/EventsApiService.cs:23-25` (constructor takes `IEventTrackingBroker`, `IEventWorkflowsBroker`), `:32-62` tracking, `:72-78` workflow | compile-time dependency on the removed interfaces |
| Query binding | `OB/OcharoEvents.Api/Events/Models/TrackingQueryParameters.cs:11` | |
| Permission checks | `EventsPermissions.cs:7,10,14`; `OrganizationAccess.cs:9` (`CanTrack`, `CanAdmin`); `EventsApiController.cs:175-179` (`RefuseUntracked` = `CanTrack`) | |
| Digests (stage selection passes through) | `OB/OcharoEvents.Api/Delivery/Delivery.md:12-14`, `Delivery/Controllers/DigestsController.cs:74` (`CanAdmin`), `Infrastructure/Delivery/Services/EventDigestsService.cs` | |
| Docs | `Events/Events.md` (13 term lines), `Delivery.md`, `Access.md`, `OcharoEvents.Domain.md`, `OcharoEvents.Infrastructure.md:5-6`, `ocharo-events.backend-services.md:7`, `OcharoEvents.Tests.E2E.md` | |

**The saved-filters `Preferences` code (the new Ocharo-owned persistence pattern), per person and organization:**

| Layer | file | Notes |
|---|---|---|
| Migration | `OB/OcharoEvents.Persistence/Migrations/002-user-events-filters/{Apply,Rollback}.sql`; `Migrations/Migrations.md` | table `ocharo_events.user_events_filters`, PK `(user_id text, organization_id uuid)`, `filters jsonb`, `updated_at_utc`; applied migrations never change, next is `003` |
| Repository | `OB/OcharoEvents.Persistence/Preferences/Repositories/UserEventsFiltersRepository.cs:15` | raw `NpgsqlDataSource`, parameterized SQL, no EF; contract `OcharoEvents.Application/Preferences/Repositories/IUserEventsFiltersRepository.cs:6` |
| Models/constants | `Application/Preferences/{Constants/EventsFiltersConstants.cs:24-25,Models/EventsFiltersModel.cs:16-17,Models/SavedEventsFiltersModel.cs}` | the saved set has a `stages` list |
| Service/parser | `OB/OcharoEvents.Infrastructure/Preferences/Services/UserEventsFiltersService.cs` (55), `Parsers/EventsFiltersParser.cs:72,85` (125) | validation, 8 KB cap |
| API | `OB/OcharoEvents.Api/Preferences/Controllers/EventsFiltersController.cs:22-25` (route `api/organizations/{organizationId}/me/events-filters`, `[Authorize]`, `[OrganizationAccess]`; GET :28, PUT :37, DELETE :61), `Mappers/SavedEventsFiltersMapper.cs:21`, `Models/EventsFiltersDto.cs:12-13`, `SavedEventsFiltersDto.cs`, `SavedEventsFiltersEnvelopeDto.cs`; doc `Preferences/Preferences.md` | access = signed-in person within the session's organization, `events:read` only |
| Registration | `HostConfiguration.cs:29`, `HostConfiguration.Extensions.cs:136-143` | |
| FE | `OF/src/integration/events/SavedFiltersClient.ts`, `domain/events/SavedFilters.ts:18,29`, `application/events/UseSavedFilters.ts:92` | |
| Tests | `OB/tests/OcharoEvents.Tests.E2E/EventsFiltersRouteTests.cs` (15), `Tests.Unit/EventsFiltersParserTests.cs` (24), `UserEventsFiltersServiceTests.cs` (6); FE `SavedFilters.test.ts` 7, `SavedFiltersClient.test.ts` 10, `UseSavedFilters.test.ts` 41 | |

### 3.2 Frontend: every tracking touch point

| Thing | Where | file:line |
|---|---|---|
| Stage vocabulary, `candidate` default | eight stages, labels, classes | `OF/src/domain/events/Events.ts:53-62,64-73,79-88` |
| Closed stages (hidden stages) | `ocharoClosedStages = [skipped, rejected]` | `Events.ts:90-91`; used `EventsPage.vue:20,100` (`hiddenStages`), `UseEventsCalendar.ts:17,56`, `EventsCalendar.ts:11,176`, `CalendarFilters.ts:12,272-274`, `TelegramDelivery.ts:3,51` |
| Quick stages | `[shortlisted, skipped]` | `Events.ts:92-93`; `EventsPage.vue:23,185` -> kit `EventsFeed` `quickStages` |
| Pursuing/closing stages | `[shortlisted, applying, applied, confirmed]`, `[attended, skipped]` | `Events.ts:94-97` |
| Workflow spec and page read | `ocharoWorkflowSpec` :108-131, `ocharoWorkflow` :134-137, `workflowForPage` :168-176; JSON twin `OC/engineering/deployment/events/ocharo-workflow.json` (`defaultStage candidate`; fields participation, cost, sourceUrl); `UseEvents.ts:27-29` (`getWorkflow` override) | test keeps the two equal (`OC/engineering/deployment/deployment.md:296`) |
| Tracking feed (stage facet, priority toggle, counts, sort) | `useEventsFilters({ tracking: true, workflow, hiddenStages })` | `OF/src/presentation/events/pages/EventsPage.vue:92-101,181-186`; stage facet/"Show hidden"/"High priority" are the kit's (`SF .../UseEventsFilters.ts:335-356,389-391`) |
| Stage facet in the card and address | `EventFilterQuery.ts:15` (`stage` -> `stages`), `UseEventsSections.ts:19`, `EventMoreFilters.vue:21` (doc), `EventFilterChips.vue:21` (doc "High priority") | |
| Calendar stage tones | `EventsCalendar.ts:49-65` (tone table, `candidate` neutral), `:80-85` (`untrackedStage = 'candidate'`), `:168-183` (block colour); filters `CalendarFilters.ts:36,45-46,59,94,151,173,197,220-224,264-276` (untracked = `candidate`); `CalendarPage.vue:83` (Stage facet); `UseEventsCalendar.ts:52-56` (`listTracking` with `excludeStages`) | |
| Pills | stage pill and high-priority mark are the kit card's (`SF .../EventMediaCard.vue:306,322-336`); Ocharo only hints/orders pills (`EventPillHints/Icons/Order.ts`, no stage logic) | |
| Past, not closed (OE12) | `UsePastToClose.ts:44-48` (`listTracking` stages pursuing, `to` yesterday), `:60-74` (one `putTracking` write at the read revision, resends priority/assignee/notes/fields/references); `PastEventsStrip.vue:13,33-41,89-103` | |
| Tracking writes | quick stage (kit) `SF EventsFeed.vue:320-331`; past-close `UsePastToClose.ts:74`; proposal initial tracking `Events.ts:204-209` (`shortlisted`, `normal`, `sourceUrl`) via kit `EventProposalForm.vue:67-78` | no tracking form: `EventsPage.vue:37-42,223` (EventDetail without `trackable`, developer 2026-11-20) |
| Permission gate | `canTrack = workspace.canEdit` `EventsPage.vue:82-83`; `IdentitySession.ts:14` (`EventsPermission.Track`), `UseIdentitySession.ts:31`; `PastEventsStrip.vue:35,92` | |
| Digest/Telegram | `TelegramDelivery.ts:37-51` (`excludeStages` default), `UseTelegramDelivery.ts:7,23` (`ocharoWorkflow()` for the editor), `TelegramDeliveryPage.vue:16,49` -> kit `DigestsPanel` | |
| Reminders page | `OF/src/presentation/reminders/pages/RemindersPage.vue` / `RemindersRoute.vue`: a placeholder ("The reminder system is not built yet"), reads nothing; route `EventsRouter.ts:70-72`, place type `Events.ts:257-258`, section `domain/shared/EventsSections.ts:10`, nav `presentation/frame/{EventsNav,PhoneNav}.vue`, `ShellIcons.ts`. Planned design reads tracking stages: `WS/system/sessions/events-integration/reminders/ocharo-reminders-analysis.md:97,133,159,169-170,349-355` (not built) | |
| Replay dev tool | `OF/dev/ReplayApi.ts` (29 term lines), `dev/ReplayQuery.ts` (83): serves tracking list/facets/summary from a snapshot (`tracking-all.json`, `.local/events-replay/`); `dev/dev.md:12-30`. It already re-implements the tracking list's filter/sort/facet logic in TypeScript (useful prototype for an Ocharo-side composition) | |
| Other | `IdentitySession`, `UiMessages` strings mentioning stages: `domain/shared/EventsUiMessages.ts:14,55`, `EventsCommonUiMessages.ts:22` | |
| kit imports | Ocharo uses `createEventsClient`, `useEventsFilters`, `EventsFeed`, `EventDetail`, `DigestsPanel` (`EventsPage.vue:4`, `UseEvents.ts`, `TelegramDeliveryPage.vue`); it does NOT use `TrackingForm`, `EventsDeadlines` (grep) | pin `OF/package.json:22` `@wow-two-beta/fe-events 0.0.23` |

### 3.3 Ocharo deploy/ops that touch the workflow

| Item | file:line |
|---|---|
| Wheelhouse job `workflow put --owner-org <org> --spec -` writes the workflow after each deploy | `OC/engineering/deployment/deployment.md:292-311,341`; `OC/engineering/deployment/events/events.md:25-27`; `OC/engineering/scripts/events-e2e-smoke.sh:30,396` |
| E2E drive expects default stage `candidate` for an untracked event | `OC/engineering/scripts/events-e2e-drive.py:374-411`; `deployment.md:348` |
| Identity roles to `events:*` | `OC/engineering/deployment/deploy.yml:268-281` (owner/admin: read, track, review, admin; editor: read, track; viewer: read); clients `:446-454` (client 11 `ocharo-events`: scopes `events.read`, `events.track`, `events.admin`; client 10 console adds review/import) |

### 3.4 Ocharo tests touching tracking (counts)

| File | Tests (term lines) |
|---|---|
| `OB/tests/OcharoEvents.Tests.E2E/EventsApiRouteTests.cs` | 19 (98) ; tracking-bound: :33, :79, :98, :119, :132, :171, :186, :210, :223, :241, :293, :331 |
| `AccessTests.cs` | 6 (22); `Viewer_ShouldRead_ButNeitherProposeNorTrack` :87-105 |
| `TelegramDeliveryRouteTests.cs` | 4 (13); :78-106 stage selections |
| `Harness/RecordingEventsBrokers.cs:17,90,156-159`, `Harness/EventsHost.cs:59,61`, `Harness/EventsTestIdentity.cs:94-99` (role -> permission fixture) | harness |
| `Tests.Unit/EventsQueryParametersTests.cs` | 7 (32) |
| FE `OF/tests`: `EventsPage.test.ts` 66 its (117 term lines), `CalendarFilters.test.ts` 36 (36), `CalendarPage.test.ts` 48 (26), `EventsModel.test.ts` 14 (48), `ReplayQuery.test.ts` 20 (65), `UsePastToClose.test.ts` 7 (29), `EventFilterCard.test.ts` 32 (19), `EventsCalendar.test.ts` 18 (17), `EventsFrame.test.ts` 15 (13), `EventFilterChoices.test.ts` 13 (15), `TelegramDelivery.test.ts` 9 (14), `PastEventsStrip.test.ts` 6 (9), `RemindersPage.test.ts` 1 (8), `EventsRouter.test.ts` 12 (7), `EventPillHints/Icons/Order.test.ts` 8/7/12 (7 each), `EventsSections.test.ts` 4 (6), `EventsNavFilters.test.ts` 4 (5), `EventFilterQuery.test.ts` 11 (4), `UiMessages.test.ts` 6 (2); helpers `helpers/EventsApp.ts` (11) | about 25 files |

### 3.5 Ocharo docs that name the pipeline or tracking (update with the change)

`OC/product/features/events.md:8,17-19` (Pipeline row "Candidate -> shortlisted -> ... "), `product/features/events-filters.md:5,12,54,60`, `engineering/architecture/events-contract.md` (17 term lines; routes :28-39, saved filters :68), `engineering/research/events-adoption.md` (24), `events-app.md` (6), `planning/version-track/v0.3/v0.3.md` (29), `planning/backlog.md` (3), `deployment/deployment.md` (14), `deployment/deploy.yml` (6). Workspace notes: `WS/system/sessions/events-integration/tasks/tasks-ocharo-events.md` (39), `events-integration.md` (27), `tasks-events-path.md` (25), `events-ui/ocharo-events-ui-analysis.md` (21), `tasks-platform.md` (9), `reminders/ocharo-reminders-analysis.md` (8). SDK docs: `SDK/product/product.md` (27), `engineering/planning/version-track/v0.1/v0.1.md` (96), `engineering/planning/backlog.md` (8), `engineering/architecture/{contract,architecture}.md`, `engineering/deployment/deployment.md` (12), `engineering/development/{frontend-guidelines,rules}.md`, `.claude/rules/file-references.md`, `CLAUDE.md:3`, `README.md`.

### 3.6 Other consumers found outside the two code repos

None in code. Only: the ignored replay snapshot `OC/.local/events-replay/workflow.json` (and `tracking-all.json`), `.local/` migration snapshots under `ocharo-ws` that mention the package names (not code), `WS/workbench/wow-two-sdk-beta/wow-two-sdk-beta.fe/engineering/planning/version-track/v0.1/v0.1.md` (a doc line about `fe-events`), and `wow-two-sdk-beta.harvest` migration `011-taxonomy` (matches `events/v1`: SCFD wire, unrelated). `OC/engineering/scripts/sourcing/build_shawl_import_bundle.py` "stage" is a supplier-lead stage, not event tracking.

---

## 4. Desk (brand-workspace)

No use of tracking, stages or workflow, and no Events adapter remains.

| Finding | file:line |
|---|---|
| Desk's own events store was retired: `events.showcase_events` and schema `events` dropped (68 rows exported and imported into Events first) | `DB/BrandWorkspace.Persistence/Migrations/014-events-retire/Apply.sql:1-11`; original `008-events/Apply.sql:4` |
| The "Events adapter" is history: `OC/engineering/planning/version-track/v0.3/v0.3.md:374` ("Run Desk's backend tests on the Events adapter -> 158 unit and 182 E2E pass") | doc only |
| Desk's Events page is a redirect to the Events app (no data) | `DF/apps/web/src/bootstrap/router/DeskRoutes.ts:55`, `DF/apps/web/src/presentation/common/pages/EventsRedirectPage.vue` (reads `OcharoApps` address only), icon `presentation/frame/ShellIcons.ts:27,50` |
| Runtime config carries the Events app address only | `DB/tests/BrandWorkspace.Tests.E2E/RuntimeConfigTests.cs:28,57` |
| Greps of Desk back end and front end (excluding build output) for `events-api`, `IEvent*Broker`, `fe-events`, `Events.Client`, `events:track`, tracking/workflow/stage terms | no hits |

Other Ocharo apps (brand, catalogue, trends, image, sso): no hits.

---

## 5. NOT tracking (stays in the SDK; the removal boundary)

| Capability | Where (file:line) | Why it stays |
|---|---|---|
| Catalogs | `IEventCatalogsBroker`; `Module/Catalogs/ModuleCatalogsBroker.cs`; table `events_catalogs` (`002-catalog/Apply.sql:8`) | owner/visibility, kinds |
| Catalog events (list/get/create/update/archive/propose) | `ICatalogEventsBroker`; `CatalogEvents/Controllers/CatalogEventsController.cs:23-80`; `Module/CatalogEvents/*` | propose uses `events.track` (finding 5) |
| Review (accept/reject/merge/split, observations) | `IEventReviewBroker`; `Review/Controllers/ReviewController.cs:15`; `Module/Review/ModuleReviewBroker.cs`; `candidate` here = review state (`EventReviewState.Candidate`) | scope `events.review` |
| Intake / SCFD pull, freshness | `Module/Intake/*` (except `MergedTracking.cs` and the two tracked checks), `IntakeController.cs:13`, `CatalogFreshnessController.cs:15` | scope `events.admin` / `events.read` |
| Curation, facts, sources, observations | `EventFacts*`, `EventSourceEntity`, `ObservationEntity`, `SourcePostEntity` (`Persistence/`) | |
| Imports (the events part) | `ModuleImportsBroker.cs`, `ImportsController.cs:22` (scope `events.import` + `events:admin`) | drop only the `tracking` block |
| Calendar export (.ics) | `Calendar/Controllers/CalendarController.cs:27`, `Module/Calendar/ModuleCalendarBroker.cs` (uses `EventListQuery`/`EventListFilter`, now in `Module/Tracking/`) | |
| Digests (the scheduler, delivery, recipients, runs) | `IEventDigestsBroker`; `DigestsController.cs:14`; `Module/Digests/*` | only the `trackedOnly`/`stages`/`excludeStages` selection part is tracking |
| Operator verbs `catalog ensure`, `intake check`, `import`, `event show` | `Configurations/EventsVerbs.cs:13,22`, `IntakeCheck/*` | `workflow put` is the tracking one |
| Console BFF | `Events.Api/Auth/EventsConsoleSettings.cs:19` lists `events.track` among console scopes | revisit scope list |
| FE: facts, dates, calendar download, glyphs, regions, sources, image/media card shell, proposal form (minus `initialTracking`), review/observations/intake/digests/import admin | `SF/packages/fe-events/src/kit/{dates,facts,calendar}`, `admin/*` | |

---

## 6. Data, row semantics and permissions

### 6.1 What is lost or migrated

| Data | Granularity | Who/when columns | Fate |
|---|---|---|---|
| `events_workflows` | one row per organization (issuer + org id) | `updated_at` only, no author | Ocharo's 8 stages live in `OC/engineering/deployment/events/ocharo-workflow.json`; the row is regenerable; the Ocharo copy becomes constants in the new store/app |
| `events_tracking` | one row per organization per event (`ux_events_tracking_event`, `Apply.sql:193`), shared by the whole team | `created_at`, `updated_at`, `revision`; **no creator column**; `assignee` = a subject | migrate, then drop. Volume: 68 trackings on dev for the single Ocharo organization after the Desk import (`OC/engineering/planning/version-track/v0.3/v0.3.md:44-51`, 2026-11-10); members have tracked more since; production count unknown (no database was queried) |
| `events_tracking_history` | one row per stage change (not per priority/notes change): from, to, actor issuer + subject, `at` | actor is a person's subject, the import caller, or `source:{instance} merged post … into …` (`Intake/MergedTracking.cs:27-33`) | migrate with timestamps and actors; this is the only audit trail |
| `events_import_map.tracking_id` | links an import row to its tracking | `imported_at`, `updated_at` | column becomes dangling; drop or null it in the new migration |
| `events_digests.selection` jsonb | per digest, stage keys inside JSON | revision, updated | digests whose selection names stages (Ocharo's default digest `excludeStages [skipped, rejected]`, and the reminder digest `stages [shortlisted, applying, applied]`) need a decision (section 7 risk 3) |

Carried but not edited by Ocharo's UI today: `priority` (only echoed on write, `UsePastToClose.ts:67`; "High priority" toggle and mark come from the kit), `assignee`, `notes`, `references` (`UsePastToClose.ts:65-72`), `fields` (`participation`, `cost`, `sourceUrl`; `sourceUrl` is written by the proposal, `Events.ts:204-209`). No tracking form is shown (`EventsPage.vue:37-42`).

### 6.2 What the Ocharo-owned replacement needs

| Need | Current SDK semantics | Proposal |
|---|---|---|
| Scope of a stage | per organization (team-shared) | pipeline stage per organization: key `(organization_id, event_id)`; this matches "tracked only on the Ocharo side". **Decision for the developer**: if "bookmark" means a personal shortlist, use `(user_id, organization_id, event_id)` like `user_events_filters` instead; do not mix the two |
| Stage set | 8 stages incl. `candidate` (default), `skipped`, `rejected` | `shortlisted, applying, applied, confirmed, attended`; an event with no row simply has no stage (no default stage, no "untracked reads as candidate"). **Open**: `skipped` and `rejected` are not in the developer's list but today they hide events from the feed, calendar, digests and deadlines (`Events.ts:90-91`); decide whether "not interested" survives (a hidden flag) or goes |
| History with timestamps | `from_stage`, `to_stage`, actor issuer+subject, `at` | append-only table `(event_id, organization_id, from_stage, to_stage, actor user_id, at)`; keep SDK ids (UUID v7 of the event) |
| Optional fields | priority, assignee, notes, fields, references | keep only what the UI will read; the rest migrate as an opaque `jsonb` or are dropped by decision |
| Concurrency | `revision` + `expectedRevision` (409) | keep (the kit's quick-stage and past-close paths send it: `EventsFeed.vue:320-331`, `UsePastToClose.ts:72`) |
| Event identity | SDK event id; merges re-point tracking inside the SDK (E18) | needs a signal for merged/duplicate events (finding 2) or Ocharo resolves duplicates itself |
| Pattern | | follow `Preferences` (3.1): migration `003-…` in `ocharo_events`, `NpgsqlDataSource` repository, service, controller under `api/organizations/{organizationId}/…`, `[Authorize]` + `[OrganizationAccess]`, CSRF on unsafe verbs |

### 6.3 Permission per current write path, and what changes

Roles (Ocharo Identity, `OC/engineering/deployment/deploy.yml:268-281`; test fixture `OB/tests/OcharoEvents.Tests.E2E/Harness/EventsTestIdentity.cs:94-99`): owner and admin = `events:read`, `events:track`, `events:review`, `events:admin`; editor = `events:read`, `events:track`; viewer = `events:read`. The SDK module itself checks no `events:*` permission (only the HTTP policies do: `SB/service/Events.Api/Auth/EventsAuthServiceCollectionExtensions.cs:19-26`); there is no per-stage rule anywhere today (grep).

| Write path | Today (scope + person permission) | Roles that pass today | Change |
|---|---|---|---|
| `PUT tracking/{eventId}` (any stage) | `events.track` + `events:track` (`TrackingController.cs:84-85`); Ocharo mirror `CanTrack` (`EventsApiController.cs:87-90,175-179`) | owner, admin, editor (viewer refused: `AccessTests.cs:87-105`, `EventsApiRouteTests.cs:331-345`) | moves to Ocharo. Bookmark (`shortlisted`): `events:read` (all four roles, viewer included). Decision stages (`applying`, `applied`, `confirmed`, `attended`): owner and admin only |
| `DELETE tracking/{eventId}` | same | same | un-bookmark: `events:read`; removing a decision-stage row: owner/admin |
| Past-close (Attended/Skipped) | via `PUT` | editor+ | `attended` is a decision stage: owner/admin only; `skipped` follows the decision made about `skipped/rejected` (6.2) |
| `PUT workflow` | `events.track` scope + `events:admin` (`EventsAuthConstants.cs:10`); mirror `CanAdmin` (`EventsApiController.cs:146-149`) | owner, admin | disappears (stages become constants in Ocharo) |
| `POST candidates` (propose an event) | `events.track` + `events:track` (`CatalogEventsController.cs:55-56`); mirror `CanTrack` (`EventsApiController.cs:135-137`) | owner, admin, editor | **unchanged** (it is not tracking): editors+ propose; viewers still cannot. If the developer wants viewers to propose, that is a separate change to the SDK policy |
| Import with `tracking` | `events.import` + `events:admin` (`EventsAuthServiceCollectionExtensions.cs:23`) | owner, admin | tracking block removed; the rest unchanged |
| Digest selection by stage | digests are `events.admin` + `events:admin` (`DigestsController.cs:14`) | owner, admin | selection by stage needs a new home (risk 3) |
| Reads (list/facets/summary/get/history, workflow GET) | `events.read` + `events:read` | all four | Ocharo-owned reads need only `events:read` (`EventsPermissions.cs:6-7`) |

How to express "decision stage = owner/admin" with existing permissions: Ocharo already derives `CanAdmin` from `events:admin` (`OrganizationAccess.cs:9`), held by exactly owner and admin (`deploy.yml:274,278`); `events:review` is also owner/admin-only but is reserved for SCFD review and unused by the app (`deploy.yml:438-441`). Use `events:admin` for decision stages: no Identity change, no new scope. A new permission name would need `deploy.yml` role entries for owner/admin and Ocharo client scopes. The token exchange to the SDK is unaffected because the Ocharo store never calls the SDK. After removal, `events.track`/`events:track` means only "propose events": keep the name for now (renaming touches `SB EventsScopeConstants.cs:13`, `EventsPermissionConstants.cs:10`, `EventsAuthServiceCollectionExtensions.cs:21,25`, `SF .../contracts/EventsConstants.ts:27,36`, `OB .../EventsPermissions.cs:10`, `OF/src/integration/common/IdentitySession.ts:14`, `deploy.yml:272-280,446-454`, plus Identity clients 10 and 11), and do it once as a coordinated Identity change.

---

## 7. Removal order, breakpoints, sizes, risks

Constraint that fixes the order: Ocharo's back end builds against the Client package whose `IEventTrackingBroker`/`IEventWorkflowsBroker` it injects (`EventsApiService.cs:23-25`) and its front end against `fe-events` 0.0.23 (`OF/package.json:22`); a newer SDK service without the routes would return 404 to an older Ocharo. So: SDK keeps tracking until Ocharo no longer calls it.

| Step | Repo | Content | Breakpoint (safe to stop/deploy here) | Rough size |
|---|---|---|---|---|
| 0 | none | Decisions: per-organization vs per-user; fate of `skipped`/`rejected`; where stage-based digests/reminders live; how the Ocharo feed gets its filters/sort/facets; merge signal; which optional fields survive | n/a | 0 |
| 1 | SDK (additive, optional) | Give `events` list what Ocharo's feed needs from `TrackingQuery`: `kinds`, `cities`, `sources`, `publishedSince`, countries, `sort`, keyset cursor, facets endpoint, deadline summary without stages; relocate the five shared helpers out of `Module/Tracking/`; possibly an event-id filter and a merged-into signal for SCFD merges. Skip if Ocharo composes the feed itself (the catalog is about a hundred events: `contract.md:142`; `OF/dev/ReplayQuery.ts` already does it in TypeScript) | SDK still has all tracking; nothing breaks; Ocharo re-pins optionally | Abstractions about 6 files, Module about 8, Client 2, Api 3, FE contracts/kit 4; clone about 15 integration + 4 E2E + conformance tests for the events list |
| 2 | Ocharo BE | Migration `003` in `ocharo_events` (stage table + append-only history), repository/service/controller after the Preferences pattern, a one-time copy from the SDK (read `tracking` list + per-event history over the existing client, write Ocharo tables; verify counts against the SDK, 68+ on dev), keep the mirror's wire shape so the kit and Ocharo FE need no change: re-implement `tracking/*` (list, facets, summary, get, put, delete, history) and `workflow` inside `EventsApiController`/`EventsApiService` over (SDK events list + Ocharo store) | SDK tracking untouched and still holds the data (rollback = flip the mirror back); deploy and verify here | about 12 to 15 new BE files, 2 SQL, edits to 4 (`EventsApiController`, `EventsApiService`, `HostConfiguration.Extensions.cs`, `OrganizationAccess`); about 25 to 35 new tests; reuse `RecordingEventsBrokers` harness for the events list only |
| 3 | Ocharo FE + deploy | Pipeline starts at `shortlisted`: remove `candidate` from `Events.ts:53-62,66,80,111`, `ocharo-workflow.json`, `EventsCalendar.ts:57,81`, `CalendarFilters.ts:197`, sample data, docs, `events-e2e-drive.py:401`, `deployment.md:348`; permissions: bookmark for all four roles (`events:read`), decision stages for `CanAdmin` (`EventsPage.vue:82-83`, `PastEventsStrip.vue:35,92`, mirror write checks); stop the `workflow put` Wheelhouse job (`deployment.md:292-311,341`, `events-e2e-smoke.sh:396`) and `getWorkflow` override (`UseEvents.ts:27-29`) | Ocharo no longer reads or writes SDK tracking/workflow | about 25 source files + about 25 test files edited (counts in 3.4), about 8 docs |
| 4 | Ocharo + SDK | Digest/reminder selection by stage: decide (Ocharo-side digest, or SDK digest takes an allow/deny list of event ids from Ocharo, or drop stage selection). Update `Delivery.md:12-14`, `TelegramDelivery.ts:37-51`, kit editor | SDK digest still reads `db.Tracking` until step 5; keep until the decision ships | depends; SDK side `DigestSelection`, `DigestDrafter`, `DigestSpecValidator`, `DigestEditor.vue`, 2 integration tests, 1 conformance test |
| 5 | SDK (breaking release) | Remove tracking and workflow from Abstractions (about 28 files incl. constants/errors/routes), Module (about 33 files: 14 tracking, 2 workflows, 3 entities + `EventsDbContext.cs:23-25,110-136`, `MergedTracking.cs`, intake call sites `IntakeProcessor.cs:509,538,550-566` and their hold policy, digests/imports edits), Client (2 + DI), Testing (2 suites + `EventsBrokerSet.cs`), Events.Api (3 + auth + `workflow put` verb), FE contracts/kit/admin, `check-package.mjs`, README, docs; **new migration `008-drop-tracking`** (`Apply.sql` drops `events_tracking_history`, `events_tracking`, `events_workflows`, and the `events_import_map.tracking_id` column; `Rollback.sql` can only recreate empty tables; never edit `002-catalog`/`005-digests`); tags `be-v*` and `fe-v*`, image via the version track | Ocharo must already be on step 3; take a database backup first (the drop is irreversible) | SDK BE about 70 source files, about 40 tests removed/rewritten (34 integration, 15 E2E, 5 unit, 2 conformance suites = 56 runs, mixed files trimmed); FE about 25 source files, about 150 `it`s removed or trimmed; docs about 15 files |
| 6 | Ocharo re-pin | Bump `Events.Client` (`OB/Directory.Packages.props:18-19`, 10.0.22-beta) and `fe-events` (`OF/package.json:22`, 0.0.23) to the post-removal releases; remove `IEventTrackingBroker`/`IEventWorkflowsBroker` from `EventsApiService.cs:23-25`, the harness (`EventsHost.cs:59,61`, `RecordingEventsBrokers.cs:17`), `ocharo-workflow.json`, `ocharoWorkflowSpec` | done | about 6 BE files, about 8 FE files |

Risks and open points:

1. **Feed parity (finding 1).** Without step 1 or Ocharo-side composition, removing `TrackingQuery` removes country/city/kind/source filters, sorts and facet counts for the feed and calendar. Filtering by stage across two stores (events in the SDK, stages in Ocharo's DB) cannot be pushed to the SDK; the Ocharo BE must page and filter in memory over a small catalog, or the SDK list gains an event-id filter.
2. **SCFD merges (finding 2).** Today tracking follows a merged duplicate to its survivor (E18, 4 integration tests: `IntakeLifecycleTests.cs:125,170,199,242,260`); an Ocharo store would orphan the duplicate's stage. Also intake stops treating tracked events as protected (`IntakeProcessor.cs:509,538`): events a team shortlisted could be pulled back to review by an SCFD "unmatched/gone" change. Needs a contract signal (merged-into) or an accepted behaviour change.
3. **Stage-based digests and reminders (finding 3).** Two live digests use stages; the planned reminder system (`reminders/ocharo-reminders-analysis.md`) also does. Decide before step 5.
4. **Data loss is final** after `008`. Mitigate: copy first, verify counts and history, back up the database, keep the SDK tables until Ocharo has run on its own store for a deploy cycle.
5. **`candidate` default removal semantics.** Today an untracked event reads as `candidate` in the feed filter counts (`stages` facet), summary (`upcomingDeadlines` with `tracked: false`), calendar tones and digest `excludeStages`. After the change an untracked event has no stage; every place that treated it as `candidate` needs a rule (the "New" marker `untrackedMarker` is dead text at `SF .../EventsMessages.ts:70`).
6. **`events:track` overload.** Keep it as the propose permission; viewers stay unable to propose even though they can bookmark.
7. **Saved filters** hold a `stages` list per person (`OB .../EventsFiltersConstants.cs:24-25`, `OF/src/domain/events/SavedFilters.ts:18`): values naming removed stages are the page's to drop (`Preferences.md`), so no migration is needed, but the facet vocabulary changes.
8. **Package/gate coupling.** `fe-events` export check lists tracking symbols (`check-package.mjs:46-66,96,107`); the SDK repo's `core`/conformance workflows run the suites being deleted; `Events.Tests.Integration.Tracking` namespace hosts shared helpers used by Calendar, Digests, Imports and Workflows tests.
9. **Unverified**: production row counts (no DB read); whether the SCFD-merge path ever sets `EventModel.MergedInto` (grep says only the reviewer's merge does); the SDK repo's CI workflow names that reference the conformance classes were not opened.

---

## Re-grep log (every term re-run at the end)

Terms: tracking, Tracking, track, workflow, Workflow, stage, Stage, candidate, shortlisted, skipped, rejected, `events:track`, defaultStage, quickStages, tracking-all, hiddenStages, reminders, priority/highPriority.

| Tree | Files with a hit (source, excl. bin/obj/node_modules/dist/wwwroot/.local) | Reconciled against this map |
|---|---|---|
| `SB` | 126 (includes `AsNoTracking` noise in about 25 files, ignored) | all tracking files are in 1.1-1.5; the rest are EF `AsNoTracking`, review-state `candidate`, or digest/intake mentions listed in 1.3 |
| `SF` | 47 | sections 2; `skipped`/`rejected`/`candidate` hits in `ReviewItem.vue`, `ReviewQueue.vue`, `ReviewAttribution.vue`, `ReviewFactsEditor.vue`, `IntakeStatusPanel.vue`, `ImportPanel.vue`, `EventSourcesPanel.vue`, `ReviewModels.ts`, `IntakeModels.ts` are the review state, not tracking |
| `OB` | 23 | 3.1, 3.4 |
| `OF` | 59 | 3.2, 3.4; `tracking-widest`/`tracking-tight` CSS (`index.css`), boot "stages" (`BootSplash.ts`, `AppRoot.vue`), `rejected` promise/validation words (`UseFeedback.ts`, `UseOcharoApps.ts`) are noise |
| Desk BE/FE, brand, catalogue, trends, image, sso | 0 real hits | section 4 (the only `shortlisted` matches are built SPA assets under `bin/`) |
| Whole workspace (`system/`, `conventions/`, other SDK repos) | docs and session notes only | 3.5, 3.6 |

Term `reminders`: only the Ocharo placeholder page, its route/nav/messages, one digest named "Deadline reminders" (`SB/tests/Events.Tests.Integration/Digests/DigestDeliveryTests.cs:241`), the Ocharo digest test (`TelegramDeliveryRouteTests.cs:95-101`) and the planning note; no SDK reminders code. Term `tracking-all`: `OF/dev/*` and `.local/events-replay` only. Term `quickStages`/`hiddenStages`/`highPriority`: SDK kit (+ gallery) and `OF` `EventsPage.vue:100,185` / `Events.ts:93`.
