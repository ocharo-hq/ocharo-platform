import { useUiLocale } from '../shared/UseUiLocale';

/** Provides access to the interface language's wording for the languages, lists and times of editions. */
export function useEditionText() {
  const { uiLocale } = useUiLocale();

  return {
    /** Resolves an authored language's name, such as `Uzbek` for `uz`. */
    language: (code: string): string => new Intl.DisplayNames([uiLocale.value], { type: 'language' }).of(code) ?? code,
    /** Joins names into one phrase, such as `Uzbek and Russian`. */
    list: (names: ReadonlyArray<string>): string =>
      new Intl.ListFormat(uiLocale.value, { type: 'conjunction' }).format(names),
    /** Formats a stored time in the reader's time zone. */
    time: (value: string): string =>
      new Intl.DateTimeFormat(uiLocale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)),
  };
}
