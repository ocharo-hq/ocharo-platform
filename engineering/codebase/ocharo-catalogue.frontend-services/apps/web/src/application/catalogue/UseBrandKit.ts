import { computed, toRaw } from 'vue';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useAppQuery } from '@wod-sdk-beta/fe/query';
import { brandContactLines, type BrandKit } from '../../domain/catalogue/BrandKit';
import { fetchBrandKit } from '../../integration/brand';
import { useBrandApiUrl } from '../shared/UseOcharoApps';
import { CatalogueQueryKeys } from './CatalogueQueryKeys';

/** Provides access to the published Ocharo brand kit; absent when Brand is not configured or not running. */
export function useBrandKit() {
  const brandApiUrl = useBrandApiUrl();
  const query = useAppQuery({
    key: CatalogueQueryKeys.brandKit(brandApiUrl),
    queryFn: async () => ResultExtensions.ok<BrandKit | null>(await fetchBrandKit(brandApiUrl)),
  });
  const kit = computed(() => (query.data.value ? toRaw(query.data.value) : null));
  return {
    kit,
    /** Whether this deployment names a Brand address, without which no kit is read. */
    isConnected: brandApiUrl !== null,
    /** On-light logo file (immutable URL of the published release), or null to print the name. */
    logoUrl: computed(() => kit.value?.logos['on-light']?.fileUrl ?? kit.value?.logos.master?.fileUrl ?? null),
    contactLines: (extraLines: readonly string[]) => brandContactLines(kit.value, extraLines),
  };
}
