import type { TrackingModel } from '@wow-two-beta/fe-events/contracts';

import { ocharoFavoritesStage } from './Events';

/** Whether the card shows a filled star and the stage a click writes. */
export interface EventFavorite {
  /** The star is filled at Favorites and at subsequent tracking stages. */
  readonly saved: boolean;
  /**
   * The stage a click writes. An untracked event or one at the default stage moves to Favorites. An event in
   * Favorites returns to the default stage. A later stage has no transition from this control.
   */
  readonly next: string | null;
}

/**
 * Reads the star from the event's tracking. An untracked event reads as the workflow's default stage.
 */
export function eventFavorite(tracking: Pick<TrackingModel, 'stage'> | null, defaultStage: string): EventFavorite {
  const stage = tracking?.stage ?? defaultStage;
  if (stage === defaultStage) return { saved: false, next: ocharoFavoritesStage };
  if (stage === ocharoFavoritesStage) return { saved: true, next: defaultStage };
  return { saved: true, next: null };
}
