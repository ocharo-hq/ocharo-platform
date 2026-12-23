<script setup lang="ts">
import { notifyError } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';

import { formatBytes } from '@wod-sdk-beta/fe/foundation/formatters';
import { AppErrorFactory, ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useAppForm } from '@wod-sdk-beta/fe/forms-engine/house';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, FileUploadPicker, SearchInput, TextAreaInput } from '@wod-sdk-beta/fe/presentation/forms';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { searchMedia } from '@/domain/common/MediaSearch';
import { mediaImage } from '@/domain/common/StoredImages';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';

const { t } = useUiLocale();

/** Imports explicitly selected image bytes and their provenance into the current organization. */
defineOptions({ name: 'MediaPage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
const selectedFile = shallowRef<File | null>(null);
/** The file the running upload carries. */
const uploading = shallowRef<File | null>(null);
const fileError = ref('');
const uploaded = ref(false);
const query = ref('');
const library = computed(() => props.workspace.media.value ?? []);
const found = computed(() => searchMedia(library.value, query.value));
const form = useAppForm(() => ({
  defaultValues: { provenance: '' },
  isDisabled: props.access.busy.value,
  onSubmit: async (values, { signal }) => {
    const file = selectedFile.value;
    if (!file) {
      fileError.value = 'Choose a PNG or JPEG image.';
      return ResultExtensions.fail(AppErrorFactory.validation());
    }
    uploading.value = file;
    const result = await props.workspace.uploadMedia(file, values.provenance, signal).finally(() => {
      uploading.value = null;
    });
    if (result.ok) {
      form.reset();
      // A file picked while this one uploaded stays selected and goes next.
      if (selectedFile.value === file) selectedFile.value = null;
      uploaded.value = true;
    }
    if (!result.ok && result.failure.code !== 'cancelled') notifyError(failureMessage(result.failure));
    return result;
  },
}));
watch(
  () => form.state.isDirty || selectedFile.value !== null,
  (dirty) => {
    props.access.setDirty(dirty);
  },
);
onScopeDispose(() => {
  props.access.setDirty(false);
});
function selectFile(files: readonly File[], rejected: readonly unknown[]): void {
  selectedFile.value = files[0] ?? null;
  fileError.value = rejected.length ? 'Use one PNG or JPEG image up to 5 MiB.' : '';
  uploaded.value = false;
}
</script>

<template>
  <h1 class="sr-only">{{ t('Media library') }}</h1>
  <p class="mb-7 max-w-2xl text-muted-foreground">
    {{ t('Keep your original images together with their source details.') }}
  </p>
  <div class="grid items-start gap-8" :class="{ 'lg:grid-cols-[1fr_1.4fr]': workspace.canEdit.value }">
    <form
      v-if="workspace.canEdit.value"
      class="workspace-card space-y-5 p-6"
      @submit.prevent="form.handleSubmit($event)"
    >
      <h2 class="text-xl font-semibold">{{ t('Add an image') }}</h2>
      <FileUploadPicker
        accept="image/png,image/jpeg"
        :max-size="5 * 1024 * 1024"
        :max-files="1"
        :label="t('Choose an original image')"
        hint="PNG or JPEG · up to 5 MiB"
        @files-change="selectFile"
      />
      <p v-if="selectedFile" class="break-all text-sm">{{ t('Selected:') }} {{ selectedFile.name }}</p>
      <p
        v-if="selectedFile && uploading && selectedFile !== uploading"
        role="status"
        class="text-sm text-muted-foreground"
      >
        {{ t('Upload it when the current one finishes.') }}
      </p>
      <p v-if="fileError" role="alert" class="form-error">{{ t(fileError) }}</p>
      <Field
        :label="t('Source and provenance')"
        :helper="t('Record the creator and source, and whether this is a photograph or a visualization.')"
        is-required
        :field="form.field('provenance')"
        v-slot="{ field: f }"
      >
        <TextAreaInput v-model="f.value" is-required :maxlength="2000" :rows="4" @blur="f.onBlur" />
      </Field>
      <p v-if="uploaded" role="status" class="text-sm text-success-soft-foreground">{{ t('Image added.') }}</p>
      <Button type="submit" :is-loading="form.state.isSubmitting" :is-disabled="access.busy.value || !selectedFile">{{
        t('Upload image')
      }}</Button>
    </form>
    <section :aria-label="t('Uploaded media')" class="space-y-4">
      <div v-if="library.length" class="flex flex-wrap items-center gap-3">
        <SearchInput
          v-model="query"
          class="min-w-0 flex-1"
          :aria-label="t('Search media')"
          :placeholder="t('Search by name or source')"
        />
        <p role="status" class="text-sm text-muted-foreground">
          {{ t('{found} of {total}', { found: found.length, total: library.length }) }}
        </p>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <article v-for="asset in found" :key="asset.id" class="workspace-card overflow-hidden">
          <ThumbnailImage
            :image="mediaImage(asset.organizationId, asset.id)"
            :alt="asset.fileName"
            class="aspect-[4/3] w-full bg-muted object-contain"
          />
          <div class="space-y-3 p-4">
            <h2 class="break-all text-sm font-semibold">{{ asset.fileName }}</h2>
            <p class="text-xs text-muted-foreground">
              {{ formatBytes(asset.byteLength, { binary: true }) }} · {{ asset.contentType }}
            </p>
            <p class="whitespace-pre-wrap break-words text-sm leading-6">{{ asset.provenance }}</p>
            <details class="text-xs text-muted-foreground">
              <summary>{{ t('Integrity fingerprint') }}</summary>
              <p class="mt-2 break-all">SHA-256 {{ asset.sha256 }}</p>
            </details>
          </div>
        </article>
      </div>
      <p v-if="!library.length" class="empty-state">{{ t('No media has been uploaded to this organization.') }}</p>
      <p v-else-if="!found.length" class="empty-state">
        {{ t('No image matches “{query}”.', { query: query.trim() }) }}
      </p>
    </section>
  </div>
</template>
