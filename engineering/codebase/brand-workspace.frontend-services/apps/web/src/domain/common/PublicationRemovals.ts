import type { CatalogueEdition } from './models/Commerce';
import { isRecord } from './WireGuards';

/** What a refused publish would take off the public site, and the prepared editions that could keep a catalogue. */
export interface PublicationRemovals {
  /** Everything that would leave, each named for a person. */
  readonly removed: readonly string[];
  readonly approvableEditionIds: readonly string[];
}

/** @internal The reason such a refusal carries beside its `Conflict` code. */
const WouldRemoveReason = 'publication_would_remove';

const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Reads a refusal that names what a publish would remove; `null` for every other problem. */
export function readPublicationRemovals(problem: unknown): PublicationRemovals | null {
  if (!isRecord(problem) || problem.reason !== WouldRemoveReason) return null;
  const { removed, approvableEditionIds } = problem;
  if (!isTexts(removed) || !removed.length) return null;
  return { removed, approvableEditionIds: isTexts(approvableEditionIds) ? approvableEditionIds : [] };
}

/** @internal Names an edition's catalogue as the API names the one that would leave. */
const removalName = ({ slug, locale }: CatalogueEdition): string =>
  (slug ?? null) === null ? `the ${locale} catalogue` : `catalogue '${slug}' (${locale})`;

/** Splits a refusal: the editions whose approval keeps their catalogue, and what leaves whatever is approved. */
export function splitRemovals(
  { removed, approvableEditionIds }: PublicationRemovals,
  editions: readonly CatalogueEdition[],
): { approvable: CatalogueEdition[]; leaving: string[] } {
  const approvable = editions.filter((edition) => approvableEditionIds.includes(edition.id));
  const kept = new Set(approvable.map(removalName));
  return { approvable, leaving: removed.filter((name) => !kept.has(name)) };
}
