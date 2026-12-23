import { validateSnapshot, type DesignDocument, type DesignSummary } from '@/domain/common/models/EditorModels';
import type { DesignRevision } from '@/domain/common/models/DesignRevisions';
import { decodeBffSession, decodeBffSignOut, type BffSignOut } from '@wod-sdk-beta/fe/auth';
import { ApiFailureFactory, type ApiDecoder } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { eachWithNulls, memberWithNulls, withNulls } from '@/integration/common/WireNulls';
import { hasStrings, isCount, isRecord, isRevision } from '@/domain/common/WireGuards';

import {
  organizationRoles,
  type Brand,
  type Draft,
  type DraftSummary,
  type ManualExport,
  type MediaAsset,
  type Organization,
  type Session,
} from '@/domain/common/models/Workspace';

/** @internal Decodes rather than casts a payload; `normalize` restores the null members the wire leaves out. */
function decoder<T>(
  guard: (value: unknown) => value is T,
  normalize: (value: unknown) => unknown = (value) => value,
): ApiDecoder<T> {
  return (value) => {
    const normalized = normalize(value);
    return guard(normalized)
      ? ResultExtensions.ok(normalized)
      : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
  };
}
/** @internal Reads an optional string member. */
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim().length > 0 ? v : null);
/** @internal Keeps an absolute HTTPS link (Identity's `picture`, a link under its issuer); anything else is dropped. */
const httpsUrl = (v: unknown): string | null => {
  const value = text(v);
  if (!value) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
};
/** Maps the BFF's `GET /api/identity/session` into Desk's session. */
export const sessionDecoder: ApiDecoder<Session> = (value) => {
  const decoded = decodeBffSession(value);
  if (!decoded.ok) return decoded;
  const { user, csrfToken } = decoded.value;
  if (!user)
    return ResultExtensions.ok({
      authenticated: false,
      user: null,
      sessionId: null,
      csrfToken: '',
      organizationId: null,
      role: null,
      permissions: [],
    });
  const { person, organization } = user;
  const email = text(person.email),
    phone = text(person.phoneNumber);
  return ResultExtensions.ok({
    authenticated: true,
    user: {
      id: person.sub,
      email: email ?? '',
      displayName: text(person.name) ?? email ?? phone ?? '',
      phone,
      picture: httpsUrl(person.picture),
    },
    sessionId: person.sub,
    csrfToken: csrfToken ?? '',
    organizationId: organization?.id ?? null,
    role: organizationRoles.find((item) => item === organization?.role) ?? null,
    permissions: [...user.permissions],
  });
};
export const isOrganization = (v: unknown): v is Organization =>
  isRecord(v) && hasStrings(v, ['id', 'name', 'slug']) && organizationRoles.some((role) => role === v.role);
export const isBrand = (v: unknown): v is Brand =>
  isRecord(v) && hasStrings(v, ['id', 'organizationId', 'name', 'timeZone']);
export const isMedia = (v: unknown): v is MediaAsset =>
  isRecord(v) &&
  hasStrings(v, ['id', 'organizationId', 'fileName', 'contentType', 'sha256', 'provenance', 'createdAtUtc']) &&
  Number.isSafeInteger(v.byteLength) &&
  Number(v.byteLength) > 0;
export const isSummary = (v: unknown): v is DraftSummary =>
  isRecord(v) &&
  hasStrings(v, ['id', 'brandId', 'title', 'updatedAtUtc']) &&
  isRevision(v.revision) &&
  ['draft', 'in-review', 'approved'].includes(String(v.status));
export const isDraft = (v: unknown): v is Draft =>
  isSummary(v) &&
  isRecord(v) &&
  hasStrings(v, ['caption', 'language', 'destination', 'sourceNotes']) &&
  Array.isArray(v.media) &&
  v.media.every(isMedia) &&
  (v.requestedReviewRevision === null || isRevision(v.requestedReviewRevision)) &&
  (v.approval === null ||
    (isRecord(v.approval) &&
      hasStrings(v.approval, ['id', 'approvedAtUtc', 'approvedBy']) &&
      isRevision(v.approval.revision)));
export const isExport = (v: unknown): v is ManualExport =>
  isRecord(v) &&
  hasStrings(v, ['id', 'draftId', 'createdAtUtc', 'downloadUrl']) &&
  isRevision(v.revision) &&
  v.packageKind === 'manual-content-package' &&
  v.mediaIncluded === true &&
  v.publicationStatus === 'unverified';
export const brandDecoder = decoder(isBrand);
export const mediaDecoder = decoder(isMedia);
export const draftDecoder = decoder(isDraft, (value) => withNulls(value, ['requestedReviewRevision', 'approval']));
export const exportDecoder = decoder(isExport);
/** Validates every element of a server collection; `normalize` restores each element's null members. */
export function listDecoder<T>(
  guard: (value: unknown) => value is T,
  normalize: (value: unknown) => unknown = (value) => value,
): ApiDecoder<T[]> {
  return decoder(
    (v): v is T[] => Array.isArray(v) && v.every(guard),
    (v) => eachWithNulls(v, normalize),
  );
}
export const signOutDecoder: ApiDecoder<BffSignOut> = decodeBffSignOut;

function catalogueSummary(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  return (
    isRecord(value) &&
    hasStrings(value, ['slug', 'description']) &&
    typeof value.isActive === 'boolean' &&
    isRecord(value.outputs) &&
    typeof value.outputs.web === 'boolean' &&
    typeof value.outputs.pdf === 'boolean' &&
    isRecord(value.web) &&
    ['editorial', 'grid'].includes(String(value.web.theme)) &&
    isCount(value.web.pageCount) &&
    isCount(value.pdfPageCount)
  );
}
/** @internal Whether a member is a string, or `null` where the wire names none. */
const isOptionalText = (value: unknown): value is string | null => value === null || typeof value === 'string';
/** @internal Whether a summary's cover is one; a design without an active page has none. */
const isCover = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (isRecord(value) &&
    isOptionalText(value.background) &&
    isOptionalText(value.brandId) &&
    isOptionalText(value.imageSha256));
export function isDesignSummary(value: unknown): value is DesignSummary {
  return (
    isRecord(value) &&
    hasStrings(value, ['id', 'organizationId', 'title', 'createdAtUtc', 'updatedAtUtc']) &&
    ['catalogue', 'business-card'].includes(String(value.kind)) &&
    isRevision(value.revision) &&
    typeof value.archived === 'boolean' &&
    catalogueSummary(value.catalogue) &&
    isCover(value.cover) &&
    (value.locale === undefined || value.locale === null || typeof value.locale === 'string')
  );
}
export function isDesignDocument(value: unknown): value is DesignDocument {
  if (!isDesignSummary(value) || !isRecord(value)) return false;
  try {
    return validateSnapshot(value.snapshot).kind === value.kind;
  } catch {
    return false;
  }
}
export const designDocumentDecoder = decoder(isDesignDocument);
/** Validates a page of saved designs, whose covers leave out what they do not have. */
export const designListDecoder = listDecoder(isDesignSummary, (design) =>
  memberWithNulls(design, 'cover', (cover) => withNulls(cover, ['background', 'brandId', 'imageSha256'])),
);

/** Validates immutable revision metadata before displaying its date or restore action. */
export function isDesignRevision(value: unknown): value is DesignRevision {
  return (
    isRecord(value) &&
    isRevision(value.revision) &&
    hasStrings(value, ['title', 'savedBy', 'savedAtUtc']) &&
    typeof value.archived === 'boolean' &&
    Number.isFinite(Date.parse(String(value.savedAtUtc)))
  );
}
