import type { EventModel } from '@wod-sdk-beta/fe-events/contracts';
import { createEventsCalendar, downloadEventCalendar, type EventsLocale } from '@wod-sdk-beta/fe-events/kit';

import { notifyError } from '@/application/common/hooks/UseFeedback';

/** Downloads one iCalendar file of the events, and says so when there is nothing to write or the browser refuses. */
export function downloadEventsFile(events: readonly EventModel[], locale: EventsLocale): void {
  const file = createEventsCalendar(events, locale, { fileName: 'ocharo-fashion-events.ics' });
  if (!file) notifyError('No events with exact dates to download.', 'calendar-download');
  else if (!downloadEventCalendar(file)) notifyError('Could not download the calendar.', 'calendar-download');
}
