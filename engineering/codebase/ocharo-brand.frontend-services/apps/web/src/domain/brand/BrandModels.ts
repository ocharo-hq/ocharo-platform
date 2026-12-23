/**
 * Brand wire and view models, mirroring the OcharoBrand API documents. The API omits a null member, so every member that
 * can be empty is optional; a write may send it back absent.
 */
export interface LocalizedText {
  uz?: string;
  ru?: string;
  en?: string;
}

export interface BrandColor {
  key: string;
  name: string;
  hex: string;
  role: string;
}

export interface BrandTypography {
  display: string;
  body: string;
  notes?: string;
}

export interface BrandLink {
  key: string;
  label: string;
  handle?: string;
  url: string;
}

export interface BrandIdentity {
  name: string;
  spellingRule?: string;
  descriptor: LocalizedText;
  tagline: LocalizedText;
  location: LocalizedText;
  palette: BrandColor[];
  typography: BrandTypography;
  links: BrandLink[];
  voiceNotes?: string;
}

/** Represents the person behind a change; the API omits it on a row from before people were kept. */
export interface BrandActor {
  subject: string;
  name?: string;
}

export interface LogoVersion {
  id: string;
  slot: string;
  sha256: string;
  fileName: string;
  contentType: string;
  byteLength: number;
  width?: number;
  height?: number;
  hasPreview: boolean;
  status: 'draft' | 'approved';
  note?: string;
  sourcePath?: string;
  uploadedAt: string;
  approvedAt?: string;
  approvedBy?: BrandActor;
}

export interface DraftView {
  draft: { identity: BrandIdentity; currentLogos: Record<string, string> };
  revision: number;
  updatedAt: string;
  updatedBy?: BrandActor;
  logos: LogoVersion[];
  /** Absent before the first release. */
  latestRelease?: number;
  unpublishedChanges: string[];
}

export interface ReleaseSummary {
  version: number;
  publishedAt: string;
  publishedBy?: BrandActor;
  note: string;
  changes: string[];
}

/** Represents one saved revision of the draft. */
export interface RevisionSummary {
  revision: number;
  savedAt: string;
  savedBy?: BrandActor;
  summary: string;
}

export interface BrandAppearance {
  id: string;
  /** The number a save or a cancel of this event must name. */
  revision: number;
  name: string;
  startsAt: string;
  endsAt: string;
  status: 'scheduled' | 'cancelled';
  overrides: Record<string, string>;
  accentHex?: string;
  note?: string;
  linkLabel?: string;
  linkUrl?: string;
  scheduledBy?: BrandActor;
  updatedAt?: string;
  updatedBy?: BrandActor;
}

/** Represents the body that schedules a new event look or edits a scheduled one. */
export interface AppearanceInput {
  id: string | null;
  /** The revision the edit started from; absent for a new event. */
  expectedRevision?: number;
  name: string;
  startsAt: string;
  endsAt: string;
  overrides: Record<string, string>;
  accentHex: string | null;
  note: string | null;
  linkLabel: string | null;
  linkUrl: string | null;
}

export interface ConsumerView {
  app: string;
  lastSeenAt: string;
  lastRelease: number;
  current: boolean;
  lastPath: string;
}

export interface PublicLogo {
  url: string;
  fileUrl: string;
  previewUrl?: string;
  contentType: string;
  width?: number;
  height?: number;
  sha256: string;
  fromAppearance: boolean;
  /** The WoD Files file holding the logo; absent while it is only in Brand's local blob folder. */
  fileId?: string;
}

export interface PublicBrand {
  name: string;
  release: number;
  publishedAt: string;
  logos: Record<string, PublicLogo>;
  palette: BrandColor[];
  links: BrandLink[];
  /** Absent while no appearance runs. */
  appearance?: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    accentHex?: string;
    linkLabel?: string;
    linkUrl?: string;
  };
}

export const slotLabels: Record<string, { label: string; hint: string }> = {
  master: { label: 'Master', hint: 'The approved original logo' },
  'on-light': { label: 'On light', hint: 'Black wordmark, transparent background' },
  'on-dark': { label: 'On dark', hint: 'White wordmark, transparent background' },
  avatar: { label: 'Profile picture', hint: 'Square, for social networks' },
  favicon: { label: 'Favicon', hint: 'Small square mark' },
  social: { label: 'Share image', hint: '1200×630, when a link is shared' },
};

export const slots = ['master', 'on-light', 'on-dark', 'avatar', 'favicon', 'social'];

/** The rows one page of releases or saved revisions carries. */
export const BrandPageSize = 50;

/** The app names the public brand records as its readers; it ignores any other. */
export const ConsumerApps = [
  'atlas',
  'blog',
  'brand',
  'catalogue',
  'desk',
  'editorial',
  'events',
  'marketing',
  'studio',
  'wear',
] as const;
