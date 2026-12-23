import type { TrackingModel } from '@wod-sdk-beta/fe-events/contracts';

import { ocharoFavoritesStage } from '@/domain/common/OcharoWorkflow';

/** Whether the card shows a filled star and the stage a click writes. */
export interface EventFavorite {
  /** The star is filled at Favorites and at subsequent tracking stages. */
  readonly saved: boolean;
  /** The stage a click writes: Favorites, or the default stage back; `null` at a later stage. */
  readonly next: string | null;
}

/** Reads the star from the event's tracking; an untracked event reads as the default stage. */
export function eventFavorite(tracking: Pick<TrackingModel, 'stage'> | null, defaultStage: string): EventFavorite {
  const stage = tracking?.stage ?? defaultStage;
  if (stage === defaultStage) return { saved: false, next: ocharoFavoritesStage };
  if (stage === ocharoFavoritesStage) return { saved: true, next: defaultStage };
  return { saved: true, next: null };
}
