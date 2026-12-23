import { useUiLocale } from '../shared/UseUiLocale';

/** Provides access to the interface language's wording for the languages and lists of editions. */
export function useEditionText() {
  const { uiLocale } = useUiLocale();

  return {
    /** Resolves an authored language's name, such as `Uzbek` for `uz`. */
    language: (code: string): string => new Intl.DisplayNames([uiLocale.value], { type: 'language' }).of(code) ?? code,
    /** Joins names into one phrase, such as `Uzbek and Russian`. */
    list: (names: ReadonlyArray<string>): string =>
      new Intl.ListFormat(uiLocale.value, { type: 'conjunction' }).format(names),
  };
}
