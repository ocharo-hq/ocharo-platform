<script setup lang="ts">
import { computed } from 'vue';
import { Field, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import type { CommerceDraftControls } from '@/application/common/hooks/UseCommerceDraft';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { commerceField } from '@/domain/common/CommerceChecks';
import { setProvenanceKind } from '@/domain/common/CommerceEditing';
import type { Provenance } from '@/domain/common/models/Commerce';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';

const { t } = useUiLocale();

/** Reviews where each image of the brand comes from, and approves it for publication. */
defineOptions({ name: 'CommerceImages' });
const props = defineProps<{ commerce: CommerceDraftControls; workspace: WorkspaceControls }>();
const { snapshot, locked, problemAt } = props.commerce;

const kinds: readonly Provenance['kind'][] = ['unknown', 'photo', 'visualization', 'archival'];
const images = computed(() => Object.entries(snapshot.value?.mediaApprovals ?? {}));
function change(hash: string, edit: (provenance: Provenance) => void): void {
  props.commerce.edit((draft) => {
    const provenance = draft.mediaApprovals[hash];
    if (provenance) edit(provenance);
  });
}
</script>

<template>
  <fieldset :disabled="locked" class="min-w-0">
    <div class="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      <article v-for="[hash, approval] in images" :key="hash" class="workspace-card min-w-0 space-y-3 p-4">
        <ThumbnailImage
          :image="commerce.imageOf(hash)"
          :alt="t('Image awaiting provenance review')"
          class="h-56 w-full rounded-lg bg-muted object-contain"
        />
        <p class="truncate text-xs text-muted-foreground" :title="hash">SHA-256 {{ hash }}</p>
        <Field :label="t('Image kind')">
          <DeskSelect
            :model-value="approval.kind"
            :label="t('Image kind')"
            :disabled="locked"
            :options="kinds.map((kind) => ({ value: kind, label: t(kind) }))"
            @update:model-value="(kind) => change(hash, (item) => setProvenanceKind(item, kind))"
          />
        </Field>
        <Field :label="t('Credit')">
          <TextInput
            :model-value="approval.credit ?? ''"
            @update:model-value="(value) => change(hash, (item) => (item.credit = value || null))"
          />
        </Field>
        <Field :label="t('Rights / permission')">
          <TextInput
            :model-value="approval.rights ?? ''"
            @update:model-value="(value) => change(hash, (item) => (item.rights = value || null))"
          />
        </Field>
        <Field :label="t('Source URL')" :error="t(problemAt(commerceField.sourceUrl(hash)))">
          <TextInput
            type="url"
            inputmode="url"
            placeholder="https://"
            autocomplete="off"
            :model-value="approval.sourceUrl ?? ''"
            @update:model-value="(value) => change(hash, (item) => (item.sourceUrl = value.trim() || null))"
          />
        </Field>
        <label v-if="workspace.canApprove.value" class="flex gap-2"
          ><input
            type="checkbox"
            :checked="approval.approvedForPublication"
            :disabled="approval.kind === 'unknown'"
            @change="
              change(hash, (item) => (item.approvedForPublication = ($event.target as HTMLInputElement).checked))
            "
          />{{ t('Approved for publication') }}</label
        >
      </article>
      <p v-if="!images.length" class="empty-state sm:col-span-2 xl:col-span-3">
        {{ t('Attach images from Media to a product or logo slot.') }}
      </p>
    </div>
  </fieldset>
</template>
