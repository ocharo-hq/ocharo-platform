import { onScopeDispose, shallowRef, watch } from 'vue';
import type { TrackingQuery } from '@wod-sdk-beta/fe-events/contracts';
import type { EventsClient } from '@wod-sdk-beta/fe-events/kit';

import { notifyError } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { OcharoEventsCatalog } from '@/domain/common/OcharoWorkflow';

import { downloadEventsFile } from '../DownloadEventsFile';
import { readTrackedEvents } from '../ReadTrackedEvents';

/** What the Feed says when its file could not hold every event listed. */
export const feedFileCutNotice =
  'The calendar file covers the first 1,000 matching events. Narrow the dates or filters to reach the rest.';

/** Manages the Feed's calendar download: the events its filters list, in its order. */
export function useFeedDownload(client: EventsClient, query: () => TrackingQuery) {
  const { uiLocale } = useUiLocale();
  const pending = shallowRef(false);
  /** Whether a cap left events out of the last file; cleared when the filters change. */
  const truncated = shallowRef(false);
  const aborter = new AbortController();
  onScopeDispose(() => aborter.abort());
  watch(
    () => JSON.stringify(query()),
    () => (truncated.value = false),
  );

  async function download(): Promise<void> {
    if (pending.value) return;
    pending.value = true;
    truncated.value = false;
    try {
      const read = await readTrackedEvents(client, OcharoEventsCatalog, query(), aborter.signal);
      if (aborter.signal.aborted) return;
      if (!read.ok) {
        // The frame already offers to sign in again.
        if (read.failure.reason !== 'signInRequired')
          notifyError('Could not download the calendar.', 'calendar-download');
        return;
      }
      truncated.value = read.value.truncated;
      await downloadEventsFile(
        read.value.items.map((item) => item.event),
        uiLocale.value,
      );
    } finally {
      pending.value = false;
    }
  }

  return { pending, truncated, download };
}
