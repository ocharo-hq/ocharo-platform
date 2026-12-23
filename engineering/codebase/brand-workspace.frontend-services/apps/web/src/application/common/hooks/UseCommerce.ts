import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';

import { createCommerceApi, type CommerceApi } from '@/integration/common/CommerceApi';
import { readCreativeHandoff, type CreativeHandoff } from '@/domain/common/CreativeHandoff';
import {
  catalogueLocales,
  type CatalogueEdition,
  type CommerceDraft,
  type CommerceRelease,
  type PublishInput,
} from '@/domain/common/models/Commerce';
import type { MediaAsset } from '@/domain/common/models/Workspace';
import { readPublicationRemovals, splitRemovals } from '@/domain/common/PublicationRemovals';
import { failureMessage, type AccessControls } from './UseAccess';
import { requestDecision } from './UseFeedback';
import { useUiLocale } from './UseUiLocale';
import type { WorkspaceControls } from './UseWorkspace';

/** Refuses a Studio package for its own files, before anything is sent. */
export class StudioPackageError extends Error {
  override readonly name = 'StudioPackageError';
}

/** The query key of one brand's commerce record in the signed-in session. */
export const commerceKey = (access: AccessControls, organizationId: string, brandId: string): readonly unknown[] => [
  access.session.value?.sessionId,
  organizationId,
  'commerce',
  brandId,
];

/** The answer of one publish request. */
export type PublishAnswer = Result<CommerceRelease, ApiFailure>;

/** @internal Asks what a refused publish does about what the public site would lose. */
function askAboutRemovals(approvable: readonly CatalogueEdition[], leaving: readonly string[]) {
  const { t } = useUiLocale();
  const count = leaving.length;
  if (!approvable.length)
    return requestDecision(t('Publishing takes what is listed here off the public site. Publish anyway?'), {
      title: t('Take these off the public site?'),
      confirmLabel: t('Publish anyway'),
      lists: [{ label: t('Leaves the public site: {count}', { count }), items: leaving }],
    });
  const kept = approvable.map(
    ({ title, locale }) => `${title} · ${catalogueLocales.find(({ code }) => code === locale)?.name ?? locale}`,
  );
  return requestDecision(
    t('These catalogues are on the public site and were prepared again. They stay there only if you approve them now.'),
    {
      title: t('Approve these catalogues too?'),
      confirmLabel: t('Approve and publish together'),
      alternativeLabel: t('Publish without them'),
      lists: [
        { label: t('Waiting for approval: {count}', { count: kept.length }), items: kept },
        ...(count ? [{ label: t('Leaves the public site, approved or not: {count}', { count }), items: leaving }] : []),
      ],
    },
  );
}

/** Publishes `draft`; what the public site would lose is asked about first, and `null` means a no. */
export async function publishAskingRemovals(
  draft: CommerceDraft,
  note: string,
  send: (input: PublishInput) => Promise<PublishAnswer>,
): Promise<PublishAnswer | null> {
  let input: PublishInput = { expectedRevision: draft.revision, note, editionIds: [], allowRemovals: false };
  /** What the operator already agreed to lose. */
  const released = new Set<string>();
  for (;;) {
    const answer = await send(input);
    const removals = answer.ok || input.allowRemovals ? null : readPublicationRemovals(answer.failure.problem);
    if (!removals) return answer;
    if (!removals.removed.every((name) => released.has(name))) {
      const { approvable, leaving } = splitRemovals(removals, draft.snapshot.catalogueEditions ?? []);
      const decision = await askAboutRemovals(approvable, leaving);
      if (!decision) return null;
      if (approvable.length && decision === true) {
        // The approval may show another loss, so the API judges it before anything may leave.
        leaving.forEach((name) => released.add(name));
        input = { ...input, editionIds: [...input.editionIds, ...approvable.map(({ id }) => id)] };
        continue;
      }
    }
    input = { ...input, allowRemovals: true };
  }
}

/** @internal One draft read in flight, and how many callers wait for it. */
interface SharedRead {
  readonly answer: ReturnType<CommerceApi['get']>;
  readonly controller: AbortController;
  readers: number;
}

/** @internal The draft reads in flight per signed-in document. */
const sessionReads = new WeakMap<AccessControls, Map<string, SharedRead>>();

/** Owns authenticated Commerce transport and explicit Studio file intake. */
export function useCommerce(access: AccessControls) {
  const api = createCommerceApi(() => access.session.value?.csrfToken ?? '', access.transport);
  const reads = sessionReads.get(access) ?? new Map<string, SharedRead>();
  sessionReads.set(access, reads);
  /** The image a refused import already stored, so a retry of the same bytes uploads nothing. */
  let stored: Pick<MediaAsset, 'id' | 'sha256' | 'contentType'> | null = null;
  const readKey = (organization: string, brandId: string) => `${organization}/${brandId}`;

  /** Reads a brand's draft now; callers that ask while a read is in flight share it. */
  function get(organization: string, brandId: string, signal: AbortSignal): SharedRead['answer'] {
    const key = readKey(organization, brandId);
    const read = reads.get(key) ?? startRead(key, organization, brandId);
    read.readers += 1;
    const leave = () => {
      read.readers -= 1;
      if (read.readers > 0) return;
      forget(key, read);
      read.controller.abort();
    };
    signal.addEventListener('abort', leave, { once: true });
    void read.answer.finally(() => signal.removeEventListener('abort', leave)).catch(() => undefined);
    return read.answer;
  }
  function startRead(key: string, organization: string, brandId: string): SharedRead {
    const controller = new AbortController();
    const read: SharedRead = { answer: api.get(organization, brandId, controller.signal), controller, readers: 0 };
    reads.set(key, read);
    void read.answer.finally(() => forget(key, read)).catch(() => undefined);
    return read;
  }
  function forget(key: string, read: SharedRead): void {
    if (reads.get(key) === read) reads.delete(key);
  }
  /** Runs a write; a read that started before its answer is never shared with a caller that asks after it. */
  function writing<TArguments extends [organization: string, brandId: string, ...rest: unknown[]], TAnswer>(
    write: (...input: TArguments) => Promise<TAnswer>,
  ) {
    return (...input: TArguments): Promise<TAnswer> =>
      write(...input).finally(() => reads.delete(readKey(input[0], input[1])));
  }

  async function importPackage(
    workspace: WorkspaceControls,
    organization: string,
    brandId: string,
    productId: string | null,
    manifestFile: File,
    imageFile: File,
    signal: AbortSignal,
  ) {
    const manifest = await readManifest(manifestFile);
    await checkImage(imageFile, manifest);
    if (stored?.sha256 !== manifest.derivative.sha256) {
      const uploaded = await workspace.uploadMedia(
        imageFile,
        `Studio visualization; look ${manifest.source.lookId}; source revision ${manifest.source.revision}; unreviewed for publication.`,
        signal,
      );
      if (!uploaded.ok) throw new Error(failureMessage(uploaded.failure));
      stored = uploaded.value;
    }
    const derivative = { mediaId: stored.id, sha256: stored.sha256, mediaType: stored.contentType };
    const result = await access.write(
      (s) =>
        api.creative(
          organization,
          {
            brandId,
            productId,
            source: manifest.source,
            assetReleases: manifest.assetReleases,
            materials: manifest.materials,
            derivative,
            ...(manifest.sourceApproval ? { sourceApproval: manifest.sourceApproval } : {}),
          },
          s,
        ),
      signal,
    );
    if (!result.ok)
      throw new Error(
        `The image is in Media, but its Studio record was not saved. ${failureMessage(result.failure)} Import again to retry; the image is not uploaded twice.`,
      );
    stored = null;
    return result.value;
  }
  return {
    ...api,
    get,
    save: writing(api.save),
    adopt: writing(api.adopt),
    attach: writing(api.attach),
    uploadEdition: writing(api.uploadEdition),
    publishEdition: writing(api.publishEdition),
    importPackage,
  };
}

/** @internal Reads and checks the manifest Studio downloaded beside its image. */
async function readManifest(file: File): Promise<CreativeHandoff> {
  if (file.size > 1024 * 1024) throw new StudioPackageError('The Studio manifest must be smaller than 1 MiB.');
  let content: unknown;
  try {
    content = JSON.parse(await file.text());
  } catch {
    throw new StudioPackageError('Choose a valid Studio JSON manifest.');
  }
  try {
    return readCreativeHandoff(content);
  } catch (cause) {
    throw new StudioPackageError((cause as Error).message);
  }
}

/** @internal Checks that the image is the very file the manifest describes. */
async function checkImage(file: File, { derivative }: CreativeHandoff): Promise<void> {
  if (file.size !== derivative.bytes || file.type !== derivative.mediaType)
    throw new StudioPackageError(
      'The image does not match the manifest size and type. Choose its original exported image.',
    );
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  if (digest !== derivative.sha256)
    throw new StudioPackageError('The image fingerprint does not match the Studio manifest.');
}
