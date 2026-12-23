import { hasStrings, isRecord } from '../WireGuards';

/** Desk's session as the BFF answers it; signed out, every member but `authenticated` is empty. */
export interface Session {
  authenticated: boolean;
  user: { id: string; email: string; displayName: string; phone?: string | null; picture?: string | null } | null;
  sessionId: string | null;
  csrfToken: string;
  organizationId: string | null;
  role: OrganizationRole | null;
  permissions: string[];
}
/** Identity's fixed organization role catalog. */
export const organizationRoles = ['owner', 'admin', 'editor', 'viewer', 'billing'] as const;
export type OrganizationRole = (typeof organizationRoles)[number];
export interface Organization {
  id: string;
  name: string;
  slug: string;
  role: OrganizationRole;
}
export interface Brand {
  id: string;
  organizationId: string;
  name: string;
  timeZone: string;
}
export interface MediaAsset {
  id: string;
  organizationId: string;
  fileName: string;
  contentType: string;
  byteLength: number;
  sha256: string;
  provenance: string;
  createdAtUtc: string;
}
export interface DraftInput {
  brandId: string;
  title: string;
  caption: string;
  language: string;
  destination: string;
  sourceNotes: string;
  mediaIds: string[];
}
/** Tells whether a value has every field of a draft's form. */
export const isDraftInput = (value: unknown): value is DraftInput =>
  isRecord(value) &&
  hasStrings(value, ['brandId', 'title', 'caption', 'language', 'destination', 'sourceNotes']) &&
  Array.isArray(value.mediaIds) &&
  value.mediaIds.every((id) => typeof id === 'string');
export interface DraftSummary {
  id: string;
  brandId: string;
  title: string;
  revision: number;
  status: 'draft' | 'in-review' | 'approved';
  updatedAtUtc: string;
}
export interface Draft extends DraftSummary {
  caption: string;
  language: string;
  destination: string;
  sourceNotes: string;
  media: MediaAsset[];
  requestedReviewRevision: number | null;
  approval: { id: string; revision: number; approvedAtUtc: string; approvedBy: string } | null;
}
export interface ManualExport {
  id: string;
  draftId: string;
  revision: number;
  createdAtUtc: string;
  downloadUrl: string;
  packageKind: 'manual-content-package';
  mediaIncluded: true;
  publicationStatus: 'unverified';
}
export interface WorkspaceLocation {
  organizationId: string | null;
  section:
    | 'overview'
    | 'catalogue'
    | 'business-cards'
    | 'content'
    | 'brands'
    | 'media'
    | 'products'
    | 'sourcing'
    | 'events'
    | 'integrations'
    | 'system';
  draftId: string | null;
}

/** Resolves Desk's document routes only; Sourcing reads its own views with `readSourcingAddress`. */
export function readWorkspaceLocation(pathname: string): WorkspaceLocation {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 1 && parts[0] === 'catalogue')
    return { organizationId: null, section: 'catalogue', draftId: null };
  if (parts[0] === 'system') return { organizationId: null, section: 'system', draftId: null };
  const organizationId = parts[0] === 'organizations' && /^[0-9a-f-]{36}$/i.test(parts[1] ?? '') ? parts[1]! : null;
  if (parts[2] === 'sourcing') return { organizationId, section: 'sourcing', draftId: null };
  if (parts[2] === 'events') return { organizationId, section: 'events', draftId: null };
  const section =
    parts[2] === 'products'
      ? 'products'
      : parts[2] === 'integrations'
        ? 'integrations'
        : parts[2] === 'media'
          ? 'media'
          : parts[2] === 'brands'
            ? 'brands'
            : parts[2] === 'catalogue'
              ? 'catalogue'
              : parts[2] === 'business-cards'
                ? 'business-cards'
                : parts[2] === 'content' || parts[2] === 'drafts'
                  ? 'content'
                  : 'overview';
  return { organizationId, section, draftId: organizationId && parts[2] === 'drafts' ? (parts[3] ?? null) : null };
}
