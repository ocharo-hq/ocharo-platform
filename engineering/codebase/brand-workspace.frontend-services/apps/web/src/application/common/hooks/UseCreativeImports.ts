import { computed, onScopeDispose, readonly, ref } from 'vue';

import { useAppQuery } from '@wod-sdk-beta/fe/query';

import type { CreativeImport } from '@/domain/common/models/Commerce';

import { failureMessage, type AccessControls } from './UseAccess';
import { StudioPackageError } from './UseCommerce';
import { useBrandChoice, useSavedCommerce } from './UseCommerceDraft';
import { notifyError, useErrorToast } from './UseFeedback';
import { useReadOnOpen } from './UseReadOnOpen';
import type { WorkspaceControls } from './UseWorkspace';

/** Owns a brand's Studio imports: what arrived, the products they can go to, and the intake of a new package. */
export function useCreativeImports(access: AccessControls, workspace: WorkspaceControls) {
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());
  const organizationId = workspace.organization.value!.id;
  const brandId = useBrandChoice(workspace);
  const { api, cache, brandKey, query: draftQuery } = useSavedCommerce(access, organizationId, brandId);
  const importsKey = () => [...brandKey(), 'imports'];
  const importsQuery = useAppQuery({
    key: importsKey,
    enabled: () => Boolean(brandId.value),
    queryFn: ({ signal }) => api.imports(organizationId, brandId.value, signal),
  });
  useReadOnOpen(brandId, [importsQuery]);
  useErrorToast(importsQuery.error, failureMessage);
  const importing = ref(false);
  /** Why the chosen files cannot be imported; a failed request is a toast instead. */
  const refusal = ref('');

  /** Imports one Studio package; `false` keeps the files for another try. */
  async function importPackage(productId: string | null, manifest: File, image: File): Promise<boolean> {
    if (importing.value) return false;
    importing.value = true;
    refusal.value = '';
    try {
      const created = await api.importPackage(
        workspace,
        organizationId,
        brandId.value,
        productId,
        manifest,
        image,
        controller.signal,
      );
      if (importsQuery.data.value)
        cache.set<CreativeImport[]>(importsKey(), (previous) => [created, ...(previous ?? [])]);
      else void importsQuery.refetch();
      return true;
    } catch (cause) {
      if (controller.signal.aborted) return false;
      if (cause instanceof StudioPackageError) refusal.value = cause.message;
      else notifyError(cause instanceof Error ? cause.message : 'The Studio import could not complete.');
      return false;
    } finally {
      importing.value = false;
    }
  }
  return {
    brandId,
    imports: computed(() => importsQuery.data.value ?? []),
    /** The imports were read at least once, so an empty list means none. */
    hasLoaded: computed(() => importsQuery.data.value !== undefined),
    products: computed(() => draftQuery.data.value?.snapshot.products ?? []),
    loading: computed(() =>
      [importsQuery, draftQuery].some((query) => query.loading.value || query.isRefreshing.value),
    ),
    importing: readonly(importing),
    refusal: readonly(refusal),
    /** Forgets a refusal once other files are chosen. */
    clearRefusal: () => {
      refusal.value = '';
    },
    async refresh(): Promise<void> {
      await Promise.all([importsQuery.refetch(), draftQuery.refetch()]);
    },
    importPackage,
  };
}
