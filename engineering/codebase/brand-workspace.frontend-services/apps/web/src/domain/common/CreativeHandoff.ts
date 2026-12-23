import type { CreativeInput } from './models/Commerce';
import { isRecord } from './WireGuards';

export interface CreativeHandoff {
  source: CreativeInput['source'];
  assetReleases: CreativeInput['assetReleases'];
  materials: CreativeInput['materials'];
  derivative: { sha256: string; mediaType: 'image/png' | 'image/jpeg'; fileName: string; bytes: number };
  sourceApproval?: CreativeInput['sourceApproval'];
}
const hash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 1000;
/** An absent or blank review note; Studio writes `""` for a note its author left empty. */
const blank = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && !value.trim());

/** Validates a Studio export without treating its author submission as publication approval. */
export function readCreativeHandoff(value: unknown): CreativeHandoff {
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    !isRecord(value.source) ||
    value.source.application !== 'ocharo-studio' ||
    !text(value.source.workspaceId) ||
    !text(value.source.lookId) ||
    !Number.isSafeInteger(value.source.revision) ||
    Number(value.source.revision) < 0 ||
    !Array.isArray(value.assetReleases) ||
    value.assetReleases.length > 100 ||
    !value.assetReleases.every((item) => isRecord(item) && text(item.id) && hash(item.sha256)) ||
    !Array.isArray(value.materials) ||
    value.materials.length > 100 ||
    !value.materials.every(
      (item) =>
        isRecord(item) &&
        text(item.slot) &&
        text(item.source) &&
        (item.sha256 === undefined || item.sha256 === null || hash(item.sha256)),
    ) ||
    !isRecord(value.derivative) ||
    !hash(value.derivative.sha256) ||
    !text(value.derivative.fileName) ||
    !['image/png', 'image/jpeg'].includes(String(value.derivative.mediaType)) ||
    !Number.isSafeInteger(value.derivative.bytes) ||
    Number(value.derivative.bytes) < 1 ||
    Number(value.derivative.bytes) > 5 * 1024 * 1024 ||
    (value.sourceApproval !== undefined &&
      (!isRecord(value.sourceApproval) ||
        !text(value.sourceApproval.status) ||
        (!blank(value.sourceApproval.note) && !text(value.sourceApproval.note))))
  ) {
    throw new Error('Choose a valid Studio export manifest and its PNG or JPEG image (up to 5 MiB).');
  }
  const handoff = value as unknown as CreativeHandoff;
  if (!handoff.sourceApproval || !blank(handoff.sourceApproval.note)) return handoff;
  return { ...handoff, sourceApproval: { status: handoff.sourceApproval.status } };
}
