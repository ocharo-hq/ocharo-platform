import type { EventModel } from '@wow-two-beta/fe-events/contracts';
import { safeHttpUrl } from '@wow-two-beta/fe-events/kit';

export type EventSourceType = 'website' | 'instagram' | 'telegram' | 'facebook';

export const eventSourceTypeLabels: Readonly<Record<EventSourceType, string>> = {
  website: 'Website',
  instagram: 'Instagram',
  telegram: 'Telegram',
  facebook: 'Facebook',
};

interface EventSourceLink {
  readonly href: string;
  readonly name: string;
  readonly type: EventSourceType;
}

const sourceHosts: ReadonlyArray<readonly [string, EventSourceType]> = [
  ['instagram.com', 'instagram'],
  ['t.me', 'telegram'],
  ['telegram.me', 'telegram'],
  ['facebook.com', 'facebook'],
];

export function eventSourceType(url: URL): EventSourceType {
  const host = url.hostname.replace(/\.$/, '');
  return sourceHosts.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] ?? 'website';
}

export function sourceChannelKey(publisher: string, platform: EventSourceType): string {
  return `@${platform}:${publisher}`;
}

export function readSourceChannelKey(key: string): { publisher: string; platform: EventSourceType } | null {
  const match = /^@(website|instagram|telegram|facebook):(.+)$/.exec(key);
  return match ? { platform: match[1] as EventSourceType, publisher: match[2]! } : null;
}

export function eventSourceLinks(event: Pick<EventModel, 'sources'>): readonly EventSourceLink[] {
  const links = new Map<string, EventSourceLink>();
  for (const source of event.sources ?? []) {
    const href = safeHttpUrl(source.url);
    if (!href) continue;

    const url = new URL(href);
    if (links.has(url.href)) continue;

    const host = url.hostname.replace(/^www\./, '');
    const type = eventSourceType(url);
    links.set(url.href, { href, name: source.name?.trim() || host, type });
  }
  return [...links.values()];
}
