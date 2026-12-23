/** English wording for the keys that are not their own phrase; every other key shows as written. */
export const EnglishUiPhrases: Readonly<Record<string, string>> = { 'Apps menu: Editorial': 'Editorial' };

/** Fills `{name}` placeholders; one without a value stays as written. */
export function fillUiPhrase(message: string, variables?: Record<string, string | number>): string {
  return message.replace(/\{(\w+)\}/g, (match, key: string) =>
    variables && Object.hasOwn(variables, key) ? String(variables[key]) : match,
  );
}
