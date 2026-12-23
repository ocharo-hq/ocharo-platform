# OcharoCatalogue.Tests.Unit

*Last updated: 2026-12-23*

Pure logic with no I/O:

- `ProductRuleTests`: what a product save accepts, how it names a change, which variant comes next.
- `ProductPricingTests`: the retail and wholesale price of a sheet, also with an empty tier.
- `PublicPriceTests`: the prices a visitor sees when a band is not set.
- `ProductPublicationTests`: stored product JSON compatibility, locale eligibility and public prices.
- `ProductReleaseComparisonTests`: what a publish is said to change and remove, and when its fingerprint moves.
- `EarlierBuildSavePolicyTests`: whether earlier builds alone saved an item since the release shows it.
- `NamedFactPolicyTests`: whether a save would newly show the public what a person had saved.
- `PublicAddressTrackerTests`: how many addresses are counted apart, and what a further one shares.
- `HttpCatalogueCallerTests`: the person a write is recorded under, from the session's claims.
- `CatalogueDesignValidatorTests`: the rules of a design snapshot, and the products and images read out of it.
- `DesignNumberTests`: the numbers a design may hold.
- `CatalogueSlugTests`: the slug rule of ids, keys and addresses.
- `GarmentTypeDefinitionTests`: the name of a garment type in a language it leaves empty.
- `OcharoAppsSettingsExtensionsTests`: which `OcharoApps:*` addresses the runtime config may publish.

Prerequisites: none. Run `dotnet test tests/OcharoCatalogue.Tests.Unit` from the backend solution directory.
