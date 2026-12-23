<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import DeskSelect from '@/presentation/common/DeskSelect.vue';

const { t } = useUiLocale();

/** Picks an image of the organization's media library; a library that cannot be read says so here alone. */
defineOptions({ name: 'LibraryImageSelect' });
const props = defineProps<{ workspace: WorkspaceControls; label: string; placeholder: string; disabled: boolean }>();
const imageId = defineModel<string>({ required: true });
const failed = computed(() => props.workspace.pageError(['media']) !== null);
</script>

<template>
  <div v-if="failed" role="status" class="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
    <p>{{ t('Images from Media could not be loaded.') }}</p>
    <Button
      size="sm"
      variant="outline"
      :is-loading="workspace.refreshing.value"
      :is-disabled="workspace.refreshing.value"
      @click="workspace.retry()"
      >{{ t('Try again') }}</Button
    >
  </div>
  <DeskSelect
    v-else
    v-model="imageId"
    class="max-w-sm"
    :label="label"
    :disabled="disabled"
    :loading="workspace.isWaiting(['media'])"
    :options="[
      { value: '', label: placeholder },
      ...(workspace.media.value ?? []).map((media) => ({ value: media.id, label: media.fileName })),
    ]"
  />
</template>
