<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { useDesignRevisions } from '@/application/design/hooks/UseDesignRevisions';
import { formatDeskDate } from '@/domain/common/DeskDates';
import { cloneSnapshot, type DesignDocument } from '@/domain/common/models/EditorModels';
import type { DesignRevisionCopy } from '@/domain/common/models/DesignRevisions';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import DesignPrintPreview from './DesignPrintPreview.vue';

const { t, uiLocale } = useUiLocale();

defineOptions({ name: 'DesignRevisionPanel' });
const props = defineProps<{ access: AccessControls; document: DesignDocument; canEdit: boolean; locked: boolean }>();
const emit = defineEmits<{ restore: [copy: DesignRevisionCopy] }>();
const pageSelectId = useId();
const {
  revisions,
  isLoaded,
  loading,
  hasFailed,
  hasMore,
  isLoadingMore,
  loadMore,
  refresh,
  selected,
  select,
  preview,
  previewLoading,
  previewFailed,
  retryPreview,
  savedBy,
} = useDesignRevisions(props.access, () => props.document);
const pageIndex = ref(0);
const page = computed(() => preview.value?.snapshot.pages[pageIndex.value]);
const metadata = computed(() => revisions.value.find((item) => item.revision === preview.value?.revision));
const canRestore = computed(() => props.canEdit && !props.locked && !previewLoading.value);
watch(selected, () => (pageIndex.value = 0));

function restore(): void {
  if (!preview.value || !canRestore.value) return;
  emit('restore', {
    snapshot: cloneSnapshot(preview.value.snapshot),
    title: preview.value.title,
    revision: preview.value.revision,
  });
}
const date = (value: string): string => formatDeskDate(value, uiLocale.value);
</script>

<template>
  <div class="history-content">
    <p class="history-hint">
      {{ t('Inspect earlier saved pages. Restoring creates a separate unsaved copy for editing.') }}
    </p>
    <div class="history-actions">
      <button type="button" class="quiet-button" :disabled="locked || loading" @click="refresh">
        {{ t('Refresh history') }}
      </button>
    </div>
    <ContentSkeleton v-if="loading && !isLoaded" variant="rows" :label="t('Loading revisions…')" :cards="3" />
    <p v-else-if="hasFailed" class="query-label" role="status">
      {{ t('Saved revision history is unavailable. Refresh to retry.') }}
    </p>
    <p v-if="isLoaded && !revisions.length" class="query-label">
      {{ t('No saved revisions were returned. Refresh to try again.') }}
    </p>
    <div v-if="revisions.length" class="history-layout" :aria-busy="loading">
      <div class="history-list">
        <ol :aria-label="t('Saved revisions')">
          <li v-for="revision in revisions" :key="revision.revision">
            <button
              type="button"
              class="revision-choice"
              :aria-pressed="selected === revision.revision"
              :disabled="locked"
              @click="select(revision.revision)"
            >
              <strong
                >{{ t('Revision') }} {{ revision.revision
                }}<span v-if="revision.revision === document.revision"> {{ ' ' + t('· loaded') }}</span></strong
              >
              <span>{{ revision.title }}</span>
              <time :datetime="revision.savedAtUtc">{{ date(revision.savedAtUtc) }}</time>
              <span
                >{{ t('Saved by') }} {{ savedBy(revision)
                }}<span v-if="revision.archived"> {{ ' ' + t('· archived') }}</span></span
              >
            </button>
          </li>
        </ol>
        <button v-if="hasMore" type="button" class="quiet-button" :disabled="locked || isLoadingMore" @click="loadMore">
          {{ t('Load older revisions') }}
        </button>
      </div>
      <div class="history-preview" :aria-busy="previewLoading">
        <ContentSkeleton v-if="previewLoading" variant="canvas" :label="t('Loading revision')" :cards="1" />
        <div v-else-if="previewFailed">
          <p class="history-hint">{{ t('Preview unavailable') }}</p>
          <button type="button" class="quiet-button" :disabled="locked" @click="retryPreview">
            {{ t('Retry revision') }}
          </button>
        </div>
        <template v-else-if="preview">
          <h3>{{ preview.title }}</h3>
          <p>
            {{ t('Revision') }} {{ preview.revision }} · {{ preview.snapshot.locale.toUpperCase() }} ·
            {{ preview.snapshot.pages.length }} {{ t('pages') }}
          </p>
          <p v-if="metadata">
            {{ t('Saved') }} <time :datetime="metadata.savedAtUtc">{{ date(metadata.savedAtUtc) }}</time> {{ t('by') }}
            {{ savedBy(metadata) }}
          </p>
          <label :for="pageSelectId" class="field-label">{{ t('Preview page') }}</label>
          <DeskSelect
            :id="pageSelectId"
            v-model="pageIndex"
            :label="t('Historical preview page')"
            :options="[
              ...preview.snapshot.pages.map((item, index) => ({
                value: index,
                label: index + 1 + '. ' + item.title,
              })),
            ]"
          />
          <div v-if="page" class="history-page" :lang="preview.snapshot.locale">
            <DesignPrintPreview :key="`${preview.revision}-${page.id}`" :page="page" />
          </div>
          <button type="button" class="restore-button" :disabled="!canRestore" @click="restore">
            {{ t('Restore as new unsaved copy') }}
          </button>
          <p v-if="!canEdit" class="history-hint">{{ t('An editor or owner can restore a copy.') }}</p>
        </template>
        <p v-else class="history-hint">{{ t('Choose a revision to preview its pages.') }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.history-content {
  padding: 0 20px 20px;
}
.history-hint {
  font-size: 13px;
  line-height: 1.6;
  color: #68675e;
}
.history-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin: 12px 0;
  font-size: 13px;
}
.history-layout {
  display: grid;
  grid-template-columns: minmax(200px, 280px) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}
.history-list {
  min-width: 0;
}
.history-list ol {
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;
  max-height: 540px;
  overflow: auto;
}
.revision-choice {
  width: 100%;
  display: grid;
  gap: 5px;
  padding: 12px;
  border: 1px solid #e3ddd2;
  border-radius: 8px;
  background: #fff;
  text-align: left;
  color: #34372b;
  cursor: pointer;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.revision-choice[aria-pressed='true'] {
  border-color: #756b50;
  background: #f5f1e6;
}
.revision-choice time {
  color: #68675e;
}
.history-preview {
  min-width: 0;
}
.history-preview h3 {
  font:
    23px/1.3 Georgia,
    serif;
  overflow-wrap: anywhere;
  margin: 0 0 8px;
}
.history-preview p {
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.history-preview :deep(.desk-select-trigger) {
  width: 100%;
  max-width: 430px;
}
.history-page {
  width: min(100%, 430px);
  margin: 16px 0;
}
.restore-button {
  padding: 12px 16px;
  border: 1px solid #514a37;
  border-radius: 7px;
  background: #514a37;
  color: #fff;
  font:
    600 13px/1.4 Arial,
    sans-serif;
  cursor: pointer;
}
.restore-button:disabled {
  opacity: 0.55;
  cursor: default;
}
@media (max-width: 700px) {
  .history-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .history-list ol {
    max-height: 240px;
  }
  .history-content {
    padding: 0 14px 16px;
  }
  .restore-button {
    width: 100%;
  }
}
</style>
