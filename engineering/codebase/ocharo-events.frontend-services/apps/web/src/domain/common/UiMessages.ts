import { eventsCommonUiMessages } from './EventsCommonUiMessages';
import { eventsFrameUiMessages } from './EventsFrameUiMessages';
import { eventsUiMessages } from './EventsUiMessages';

/** Operator interface locales, shared by every Ocharo app. */
export type UiLocale = 'uz' | 'ru' | 'en';
/** Interface phrases by their English text; `en` is set only where the shown text is not the key. */
export type UiMessageTable = Record<string, { uz: string; ru: string; en?: string }>;

/** English source phrases identify operator messages; event data from the API never passes through this table. */
export const uiMessages: UiMessageTable = { ...eventsFrameUiMessages, ...eventsCommonUiMessages, ...eventsUiMessages };

/** Resolves exact interface phrases without interpreting or translating event data. */
export function translateUi(source: string, locale: UiLocale, variables?: Record<string, string | number>): string {
  const message = (locale === 'en' ? uiMessages[source]?.en : uiMessages[source]?.[locale]) ?? source;
  return message.replace(/\{(\w+)\}/g, (match, key: string) =>
    variables && Object.hasOwn(variables, key) ? String(variables[key]) : match,
  );
}
