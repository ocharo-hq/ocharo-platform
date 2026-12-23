# OcharoCatalogue.Tests.Unit

*Last updated: 2026-12-23*

Pure logic with no I/O:

- `ProductRuleTests`: what a product save accepts, how it names a change, which variant comes next.
- `ProductPricingTests`: the retail, wholesale and lowest price of a sheet, also with an empty tier.
- `ProductPublicationTests`: stored product JSON compatibility, locale eligibility and public prices.
- `CatalogueDesignValidatorTests`: the rules of a design snapshot, and the products and images read out of it.
- `DesignNumberTests`: the numbers a design may hold.
- `CatalogueSlugTests`: the slug rule of ids, keys and addresses.
- `GarmentTypeDefinitionTests`: the name of a garment type in a language it leaves empty.
- `OcharoAppsSettingsExtensionsTests`: which `OcharoApps:*` addresses the runtime config may publish.

Prerequisites: none. Run `dotnet test tests/OcharoCatalogue.Tests.Unit` from the backend solution directory.
