import { hasStrings, isCount, isRecord, isRevision } from './WireGuards';

/** What one person saved of a record since a text was typed over it. */
export interface RevisionAuthor {
  readonly personId: string;
  /** The person's name; `null` for one Desk never saw signed in. */
  readonly person: string | null;
  readonly revisions: number;
  readonly lastRevision: number;
  readonly lastSavedAtUtc: string;
}
/** The revision that stands where a refused save expected an older one, and who saved since. */
export interface NewerRevision {
  readonly currentRevision: number;
  /** The last to save first. */
  readonly savedSince: readonly RevisionAuthor[];
}

/** @internal The reason such a refusal carries beside its `Conflict` code. */
const RevisionStaleReason = 'revision_stale';

const isAuthor = (value: unknown): value is Omit<RevisionAuthor, 'person'> & { person?: unknown } =>
  isRecord(value) &&
  hasStrings(value, ['personId', 'lastSavedAtUtc']) &&
  isCount(value.revisions) &&
  isRevision(value.lastRevision);

/** Reads a refusal of a save over an older revision; `null` for every other problem. */
export function readNewerRevision(problem: unknown): NewerRevision | null {
  if (!isRecord(problem) || problem.reason !== RevisionStaleReason || !isRevision(problem.currentRevision)) return null;
  const { currentRevision, savedSince } = problem;
  if (!Array.isArray(savedSince)) return null;
  return {
    currentRevision,
    savedSince: savedSince
      .filter(isAuthor)
      .map((author) => ({ ...author, person: typeof author.person === 'string' ? author.person : null })),
  };
}
