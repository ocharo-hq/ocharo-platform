<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field } from '@wod-sdk-beta/fe/presentation/forms';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useCreativeImports } from '@/application/common/hooks/UseCreativeImports';
import { useOcharoApps } from '@/application/common/hooks/UseOcharoApps';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { formatDeskDate } from '@/domain/common/DeskDates';
import { deskSectionPath } from '@/domain/common/DeskSections';
import { mediaImage } from '@/domain/common/StoredImages';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';

import SourceDirectoryPanel from '../SourceDirectoryPanel.vue';

const { t, uiLocale } = useUiLocale();

/** Opens the connected apps and takes in the images Studio exports, unreviewed. */
defineOptions({ name: 'IntegrationsPage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
const connectedKeys = ['studio', 'marketing', 'editorial'];
const apps = useOcharoApps().filter((app) => connectedKeys.includes(app.key));
const { brandId, imports, products, hasLoaded, loading, importing, refusal, clearRefusal, refresh, importPackage } =
  useCreativeImports(props.access, props.workspace);
const productId = ref('');
const manifestFile = ref<File | null>(null);
const imageFile = ref<File | null>(null);
const message = ref('');
/** Renews the two file inputs, whose choice only the browser can clear. */
const fileSelection = ref(0);
const blocked = computed(() => props.access.busy.value || importing.value);
watch(
  () => manifestFile.value !== null || imageFile.value !== null,
  (dirty) => props.access.setDirty(dirty),
  { flush: 'sync' },
);
onScopeDispose(() => props.access.setDirty(false));
watch(products, (items) => {
  if (!items.some((item) => item.document.id === productId.value)) productId.value = '';
});
function selectFile(event: Event, kind: 'manifest' | 'image'): void {
  const file = (event.target as HTMLInputElement).files?.[0] ?? null;
  if (kind === 'manifest') manifestFile.value = file;
  else imageFile.value = file;
  message.value = '';
  clearRefusal();
}
async function importFiles(): Promise<void> {
  if (!brandId.value || !manifestFile.value || !imageFile.value || blocked.value) return;
  message.value = '';
  if (!(await importPackage(productId.value || null, manifestFile.value, imageFile.value))) return;
  manifestFile.value = null;
  imageFile.value = null;
  fileSelection.value += 1;
  message.value =
    'Studio image imported for review. Attach it from Media to a product, then review its provenance before publication.';
}
</script>

<template>
  <section class="space-y-7">
    <header>
      <h1 class="sr-only">{{ t('Integrations') }}</h1>
      <p class="max-w-2xl text-muted-foreground">
        {{ t("Open an Ocharo app. Each app signs you in through Ocharo's Identity.") }}
      </p>
    </header>

    <SourceDirectoryPanel />

    <p v-if="message" role="status" class="rounded-lg bg-muted p-4 text-sm">{{ t(message) }}</p>
    <div class="grid gap-5 lg:grid-cols-3">
      <article v-for="app in apps" :key="app.key" class="workspace-card flex flex-col gap-4 p-6">
        <h2 class="text-xl font-semibold">{{ t(app.label) }}</h2>
        <p class="flex-1 text-sm text-muted-foreground">{{ t(app.summary) }}</p>
        <p class="text-xs text-muted-foreground">
          {{ workspace.organization.value?.name }} · {{ t(workspace.organization.value?.role ?? '') }}
        </p>
        <Button as-child
          ><a :href="app.url">{{ t('Open {name}', { name: t(app.label) }) }}</a></Button
        >
      </article>
    </div>
    <p v-if="!apps.length" role="status" class="workspace-card p-5">
      {{ t('Connected apps are available from the configured local Ocharo workspace.') }}
    </p>
    <section class="space-y-4 border-t border-border pt-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 class="text-xl font-semibold">{{ t('Creative imports') }}</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            {{
              t(
                'Studio renders arrive as unreviewed images. Review their source and rights before adding them to your catalogue.',
              )
            }}
          </p>
        </div>
        <Button
          variant="outline"
          :is-disabled="blocked || loading || !brandId"
          :is-loading="loading"
          @click="refresh"
          >{{ t('Refresh') }}</Button
        >
        <Field :label="t('Brand')" class="min-w-48">
          <DeskSelect
            v-model="brandId"
            :disabled="blocked"
            :label="t('Brand')"
            :options="[
              { value: '', label: t('Choose a brand') },
              ...(workspace.brands.value ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
            ]"
          />
        </Field>
      </div>
      <form
        v-if="workspace.canEdit.value && brandId"
        class="workspace-card grid gap-4 p-5 sm:grid-cols-2"
        @submit.prevent="importFiles"
      >
        <label class="flex min-w-0 flex-col gap-2"
          >{{ t('Studio manifest')
          }}<input
            :key="`manifest-${fileSelection}`"
            type="file"
            accept="application/json,.json"
            :disabled="blocked"
            class="block w-full min-w-0 rounded-lg border border-border bg-background p-3 text-sm file:mr-3"
            @change="selectFile($event, 'manifest')"
        /></label>
        <label class="flex min-w-0 flex-col gap-2"
          >{{ t('Exported image')
          }}<input
            :key="`image-${fileSelection}`"
            type="file"
            accept="image/png,image/jpeg"
            :disabled="blocked"
            class="block w-full min-w-0 rounded-lg border border-border bg-background p-3 text-sm file:mr-3"
            @change="selectFile($event, 'image')"
        /></label>
        <Field :label="t('Product (optional)')">
          <DeskSelect
            v-model="productId"
            :disabled="blocked"
            :label="t('Product (optional)')"
            :options="[
              { value: '', label: t('Assign during review') },
              ...products.map((product) => ({
                value: product.document.id,
                label: product.document.locales.en.name || product.document.id,
              })),
            ]"
          />
        </Field>
        <div class="flex items-end">
          <Button type="submit" :is-disabled="blocked || !manifestFile || !imageFile">{{
            t(importing ? 'Importing…' : 'Import Studio image')
          }}</Button>
        </div>
        <p v-if="refusal" role="alert" class="form-error sm:col-span-2">{{ t(refusal) }}</p>
        <p class="text-xs text-muted-foreground sm:col-span-2">
          {{
            t(
              "Choose both files downloaded by Studio. The image fingerprint must match. Studio's author submission does not approve catalogue publication.",
            )
          }}
        </p>
      </form>
      <ContentSkeleton
        v-if="loading && !hasLoaded"
        variant="imports"
        :cards="2"
        :label="t('Loading creative imports…')"
      />
      <p v-else-if="!hasLoaded" role="status" class="query-label">{{ t('Content unavailable. Try refreshing.') }}</p>
      <p v-else-if="!imports.length" class="empty-state">
        {{ t('No Studio renders have been imported for this brand.') }}
      </p>
      <div v-else :aria-busy="loading" class="grid gap-4 sm:grid-cols-2">
        <article v-for="item in imports" :key="item.id" class="workspace-card space-y-3 p-5">
          <ThumbnailImage
            :image="mediaImage(workspace.organization.value!.id, item.input.derivative.mediaId)"
            :alt="t('Unreviewed Studio visualization')"
            class="h-48 w-full rounded-lg bg-muted object-contain"
          />
          <h3 class="font-semibold">{{ item.input.productId || t('Unassigned render') }}</h3>
          <p class="text-sm">{{ t(item.status) }} · {{ formatDeskDate(item.createdAt, uiLocale) }}</p>
          <p class="text-xs text-muted-foreground">
            {{ t('Look') }} {{ item.input.source.lookId }} {{ t('· Revision') }} {{ item.input.source.revision }}
          </p>
          <p class="text-sm">
            {{ item.input.assetReleases.length }} {{ t('asset releases ·') }} {{ item.input.materials.length }}
            {{ t('materials recorded') }}
          </p>
          <Button as-child variant="outline" size="sm"
            ><RouterLink :to="deskSectionPath(workspace.organization.value!.id, 'products')">{{
              t('Review in Products')
            }}</RouterLink></Button
          >
        </article>
      </div>
    </section>
  </section>
</template>
