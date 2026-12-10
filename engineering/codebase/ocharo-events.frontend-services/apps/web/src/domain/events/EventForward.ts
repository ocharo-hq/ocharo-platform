import type { EventModel } from '@wow-two-beta/fe-events/contracts';
import {
  eventTitle,
  formatEventDates,
  formatEventPlace,
  safeHttpUrl,
  type EventsLocale,
} from '@wow-two-beta/fe-events/kit';

interface EventLink {
  readonly url: string;
  readonly text: string;
}

function draft(events: readonly EventLink[]): string {
  const url = new URL('https://t.me/share/url');
  url.searchParams.set('url', events[0]!.url);
  url.searchParams.set('text', events.map(({ text, url }, index) => (index ? `${text}\n${url}` : text)).join('\n\n'));
  return url.href;
}

/** Prepares editable Telegram messages using published event facts and links. */
export function eventTelegramDrafts(
  events: readonly EventModel[],
  eventHref: (id: string) => string,
  locale: EventsLocale,
): string[] {
  const drafts: string[] = [];
  let next: EventLink[] = [];
  for (const event of events) {
    const candidates = [
      ...(event.sources ?? []).filter(({ state }) => state !== 'gone' && state !== 'unmatched').map(({ url }) => url),
      event.facts.website,
      eventHref(event.id),
    ];
    const url = candidates.map(safeHttpUrl).find((value) => {
      if (!value) return false;
      const parsed = new URL(value);
      return !parsed.username && !parsed.password;
    });
    if (!url) continue;
    const details = [formatEventDates(event, locale), formatEventPlace(event.facts, locale)].filter(Boolean);
    const entry = { url, text: [eventTitle(event.facts, locale), details.join(' · ')].filter(Boolean).join('\n') };
    const combined = [...next, entry];
    const share = draft(combined);
    // Stay below Telegram's text limit and keep the share link short enough to hand off to the app.
    const length = combined.reduce((total, item) => total + item.text.length + item.url.length + 3, 0);
    if (next.length && (length > 4000 || share.length > 7500)) {
      drafts.push(draft(next));
      next = [entry];
    } else {
      next = combined;
    }
  }
  if (next.length) drafts.push(draft(next));
  return drafts;
}
