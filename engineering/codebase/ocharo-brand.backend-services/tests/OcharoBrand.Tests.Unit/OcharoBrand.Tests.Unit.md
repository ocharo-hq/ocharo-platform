# OcharoBrand.Tests.Unit

*Last updated: 2026-12-23*

Pure logic with no I/O: `OcharoAppsSettingsExtensionsTests` decide which `OcharoApps:*` addresses the runtime config may publish; `BrandDraftDifferencesTests` keep the draft's unpublished-change labels English (`Name: … → …`, `Texts`, `Colors`, `Fonts`, `Links`, `Logo {slot}: {file or removed}`); `BrandCommandValidatorTests` hold each input limit at its last accepted and first refused value; `PublicKitCacheTests` and `ConsumerTouchTrackerTests` cover what a replica remembers.

Prerequisites: none. Run `dotnet test tests/OcharoBrand.Tests.Unit` from the backend solution directory.
