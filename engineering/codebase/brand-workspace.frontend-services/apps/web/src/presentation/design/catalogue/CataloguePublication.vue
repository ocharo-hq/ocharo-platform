<script setup lang="ts">
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { onScopeDispose, ref, useId, watch } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { useCataloguePublication } from '@/application/design/hooks/UseCataloguePublication';
import type { DesignPreflightIssue } from '@/domain/design/DesignPreflight';
import DesignPreflightReview from '../core/DesignPreflightReview.vue';
import type { DesignDocument } from '@/domain/common/models/EditorModels';

const { t } = useUiLocale();

defineOptions({ name: 'CataloguePublication' });
const props = defineProps<{
  access: AccessControls;
  workspace: WorkspaceControls;
  document: DesignDocument | null;
  dirty: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ busy: [value: boolean]; inspect: [issue: DesignPreflightIssue] }>();
const {
  preflight,
  brandId,
  chooseBrand,
  isConnected,
  draft,
  edition,
  isCurrent,
  busy,
  loading,
  failure,
  blocked,
  message,
  prepare,
  publish,
  reload,
} = useCataloguePublication(
  props.access,
  props.workspace,
  () => props.document,
  () => props.disabled || props.dirty,
);
const noteId = useId();
const note = ref(''),
  confirmed = ref(false);
watch(busy, (value) => emit('busy', value), { flush: 'sync' });
onScopeDispose(() => emit('busy', false));
/* The review was of one revision for one brand; anything else needs a review of its own. */
watch(
  () => [props.document?.id, props.document?.revision, brandId.value, draft.value?.revision],
  () => (confirmed.value = false),
);
watch(
  () => props.document?.id,
  () => (note.value = ''),
);
</script>

<template>
  <section class="catalogue-publication" :aria-label="t('Buyer catalogue edition')">
    <div>
      <p class="eyebrow">{{ t('Buyer catalogue') }}</p>
      <h2>{{ t('Publish this exact edition.') }}</h2>
      <p>{{ t('Prepare the enabled Web and PDF outputs from this saved revision.') }}</p>
    </div>
    <label class="field-label"
      >{{ t('Publication brand')
      }}<DeskSelect
        :model-value="brandId"
        :label="t('Publication brand')"
        :disabled="busy || loading || isConnected"
        :options="[
          { value: '' as const, label: t('Choose brand') },
          ...(workspace.brands.value ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
        ]"
        @update:model-value="chooseBrand"
    /></label>
    <p v-if="isConnected" class="edition-notice">
      {{ t('This design is connected to this brand, so its edition is published here only.') }}
    </p>
    <p v-if="!document || dirty" class="edition-notice">
      {{ t('Save this design before preparing its buyer edition.') }}
    </p>
    <p v-else-if="!brandId" class="edition-notice">{{ t('Choose the brand this edition is for.') }}</p>
    <p v-else-if="failure && !draft" class="edition-notice">
      {{ t('Edition status is unavailable. Retry before preparing or publishing.') }}
    </p>
    <ContentSkeleton v-else-if="loading" :cards="1" :label="t('Loading edition status')" />
    <p v-else-if="!draft" class="edition-notice">
      {{ t('Save the brand’s products in Products & releases before attaching an edition.') }}
    </p>
    <div class="edition-actions">
      <Button variant="outline" :is-disabled="blocked || !draft || !workspace.canEdit.value" @click="prepare()">{{
        busy ? t('Working…') : t('Prepare buyer edition')
      }}</Button
      ><button type="button" class="quiet-button" :disabled="busy || loading || !brandId" @click="reload()">
        {{ t('Reload edition status') }}
      </button>
    </div>
    <p v-if="edition">
      {{ t('Saved edition:') }} {{ edition.title }} {{ t('· design revision') }} {{ edition.sourceRevision }} ·
      {{ edition.pages.length }} {{ t('pages ·') }}
      {{ edition.approvedForPublication ? t('approved') : t('awaiting review') }}
    </p>
    <div v-if="isCurrent && workspace.canApprove.value" class="edition-review">
      <label class="edition-confirm"
        ><input v-model="confirmed" type="checkbox" :disabled="blocked" />
        {{
          t('I reviewed these exact pages, images, contact details and all quantity prices for public download.')
        }}</label
      >
      <label class="field-label"
        >{{ t('Publication note')
        }}<textarea
          v-model="note"
          :aria-label="t('Catalogue publication note')"
          :aria-describedby="noteId"
          rows="2"
          maxlength="1000"
          :disabled="blocked"
        />
      </label>
      <p :id="noteId" class="edition-notice">{{ t('This note is not kept when your session ends.') }}</p>
      <Button :is-disabled="blocked || !confirmed || !note.trim()" @click="publish(note.trim())">{{
        t('Publish buyer edition')
      }}</Button>
    </div>
    <DesignPreflightReview
      v-if="preflight.review.value"
      :review="preflight.review.value"
      @resolve="preflight.resolve"
      @inspect="emit('inspect', $event)"
    />
    <p v-if="message" role="status">{{ t(message) }}</p>
  </section>
</template>

<style scoped>
.catalogue-publication {
  background: var(--color-card, #fffdf8);
  border: 1px solid var(--color-border, #e3ddd2);
  border-radius: 12px;
  padding: 24px;
  margin-top: 24px;
  display: grid;
  gap: 12px;
}
.catalogue-publication h2 {
  font:
    25px Georgia,
    serif;
  margin: 7px 0;
}
.catalogue-publication p {
  font-size: 13px;
  line-height: 1.6;
  margin: 4px 0;
}
.catalogue-publication > .field-label {
  max-width: 430px;
}
.edition-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.edition-review {
  border-top: 1px solid var(--color-border, #e3ddd2);
  padding-top: 16px;
}
.edition-confirm {
  display: flex;
  gap: 10px;
  align-items: start;
  font-size: 13px;
  line-height: 1.6;
}
.edition-confirm input {
  margin-top: 4px;
}
.edition-notice {
  color: var(--color-muted-foreground, #7b613e);
}
</style>
