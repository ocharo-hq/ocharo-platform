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

/** The hidden stages the query names, in the workflow's order. */
export function namedHiddenStages(query: TrackingQuery): string[] {
  return ocharoClosedStages.filter((stage) => query.stage === stage || query.stages?.includes(stage));
}

/** The query with the hidden events left out, unless it names its stages or `filter`, the Feed's own, names theirs. */
export function withoutHiddenStages(query: TrackingQuery = {}, filter: TrackingQuery = query): TrackingQuery {
  if (namesStages(query)) return query;
  const named = namedHiddenStages(filter);
  return { ...query, excludeStages: ocharoClosedStages.filter((stage) => !named.includes(stage)) };
}
