# Domain

_Last updated: 2026-12-23_

Framework-free models and rules: products, prices, languages, collections, the catalogue design model and its templates, the published edition, the sections and every interface message (English shown; the uz and ru texts stay in the tables for when the language choice returns).

- **Limits**: `catalogue/CatalogueLimits.ts` and `design/DesignBounds.ts` mirror the API's `CatalogueBounds`; the fields and the validators read them there.
- **Stale saves**: `catalogue/CollectionExtensions.ts`, `catalogue/SettingsExtensions.ts` and the row extensions name what differs and merge two versions; `catalogue/MergeExtensions.ts` holds the shared rule.
- **Contact lines**: the brand kit's links come first, then the settings' lines that repeat no brand handle or address.
- **Uzbek dates**: month names come from a table, because browsers ship incomplete Uzbek date data.
- **Messages**: a key is the English text itself; `en` is set only where one phrase needs two keys, such as Editorial the app and Editorial the theme.
