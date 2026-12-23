import type { TrackingQuery } from '@wod-sdk-beta/fe-events/contracts';

import { ocharoClosedStages } from '@/domain/common/OcharoWorkflow';

/** Whether an event at this stage is hidden: off the Feed until the stage filter names the stage. */
export function isHiddenStage(stage: string | null | undefined): boolean {
  return (ocharoClosedStages as readonly string[]).includes(stage ?? '');
}

/** Whether the query names the stages it lists, which is how hidden events are asked for. */
export function namesStages(query: TrackingQuery): boolean {
  return Boolean(query.stage || query.stages?.length);
}

/** The Feed's query with the hidden events left out, unless it names the stages it lists. */
export function withoutHiddenStages(query: TrackingQuery = {}): TrackingQuery {
  return namesStages(query) ? query : { ...query, excludeStages: [...ocharoClosedStages] };
}
