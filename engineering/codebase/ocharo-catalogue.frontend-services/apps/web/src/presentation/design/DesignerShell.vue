<script setup lang="ts">
import { computed, nextTick } from 'vue';
import { useUndoShortcuts } from '@wod-sdk-beta/fe/foundation/history';
import { useHotkeys } from '@wod-sdk-beta/fe/foundation/shortcuts';
import { RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup } from '@wod-sdk-beta/fe/presentation/feedback';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { confirmation } from '../../application/common/UseFeedback';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import type { CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { DesignPreflightIssue } from '../../domain/design/DesignPreflight';
import type { DesignSnapshot } from '../../domain/design/EditorModels';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import CatalogueDesignerBar from './CatalogueDesignerBar.vue';
import CataloguePublicationCard from './CataloguePublicationCard.vue';
import CatalogueSharedSettings from './CatalogueSharedSettings.vue';
import { DesignerMode } from './DesignerMode';
import DraftNoticeGroup from './DraftNoticeGroup.vue';
import ExportCheckCard from './ExportCheckCard.vue';
import { isTextEntry, useDeferredCommit } from './UseDeferredCommit';

/** Defines props for the frame both designers share. */
interface DesignerShellProps {
  readonly editor: CatalogueDocumentControls;
  readonly mode: DesignerMode;
}

/** Renders a designer's frame: its bar, notices, publication and shared settings, with undo and save by keyboard. */
defineOptions({ name: 'DesignerShell' });
/** Each designer's heading, placeholder, and what it says while its output is off. @internal */
const ModeLabels = {
  [DesignerMode.Web]: {
    title: 'Web designer',
    skeleton: 'designer-web',
    disabled: 'Web output is disabled. Enable it in catalogue settings.',
  },
  [DesignerMode.Pdf]: {
    title: 'PDF designer',
    skeleton: 'designer-pdf',
    disabled: 'PDF output is disabled. Enable it in catalogue settings.',
  },
} as const;
const props = defineProps<DesignerShellProps>();
const emit = defineEmits<{ locate: [issue: DesignPreflightIssue] }>();
defineSlots<{
  /** The designer's own panels, while a catalogue is open. */
  default?: (slot: { snapshot: DesignSnapshot }) => unknown;
}>();
const { t } = useUiLocale();
const { canEdit: sessionCanEdit } = useIdentitySession();
const { refresh: refreshDocument, refreshing } = useRefresh(() => props.editor.load());
const deferred = useDeferredCommit();
props.editor.attachFields(deferred);
const isLoading = computed(() => props.editor.loading.value || refreshing.value);
const labels = computed(() => ModeLabels[props.mode]);
/** Whether the catalogue leaves this designer's output out; a design without settings has PDF pages only. */
const isOutputOff = computed(
  () => !(props.editor.snapshot.value?.catalogue?.outputs[props.mode] ?? props.mode === DesignerMode.Pdf),
);
/** Whether the draft can be saved now: a conflict is settled first, and nothing new makes no revision. */
const canSave = computed(
  () =>
    sessionCanEdit.value &&
    !props.editor.busy.value &&
    !props.editor.conflict.value &&
    props.editor.dirty.value &&
    !!props.editor.title.value.trim(),
);
const hasQuestion = () => confirmation.value !== null;

useUndoShortcuts(
  {
    undo: () => props.editor.undo(),
    redo: () => props.editor.redo(),
    get canUndo() {
      return props.editor.canUndo.value;
    },
    get canRedo() {
      return props.editor.canRedo.value;
    },
  },
  // In a text field the keys undo the typing.
  { enabled: () => !hasQuestion() && !isTextEntry(document.activeElement) },
);
useHotkeys('mod+s', () => void save());

/** Saves the draft with what the focused field still holds, and gives that field its focus back. */
async function save(): Promise<void> {
  if (hasQuestion()) return;
  deferred.commit();
  if (!canSave.value) return;
  const field = document.activeElement;
  await props.editor.save();
  await nextTick();
  // Fields are disabled while the save runs, which drops their focus.
  if (field instanceof HTMLElement && field.isConnected && document.activeElement === document.body)
    field.focus({ preventScroll: true });
}
const refresh = () => props.editor.reload(refreshDocument);
</script>

<template>
  <section class="catalogue-query-surface">
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <div class="flex flex-wrap items-center justify-end gap-4">
      <h1 class="sr-only">{{ t(labels.title) }}</h1>
      <RefreshButton
        size="md"
        :is-refreshing="isLoading"
        :is-disabled="props.editor.busy.value && !props.editor.loading.value"
        @click="refresh"
      />
    </div>
    <div class="catalogue-result-region">
      <ContentSkeleton
        v-if="isLoading && !props.editor.snapshot.value"
        :label="t('Loading catalogue')"
        :variant="labels.skeleton"
      />
      <ResultEmpty v-else-if="!props.editor.snapshot.value" :label="t('Content unavailable')" />
      <SkeletonStateGroup v-else :is-loading="isLoading" :label="t('Loading catalogue')">
        <section
          class="native-designer min-w-0"
          @input="deferred.track"
          @change="deferred.settle"
          @focusout="deferred.settle"
        >
          <CatalogueDesignerBar :editor="props.editor" :mode="props.mode" :can-save="canSave" @save="save" />
          <DraftNoticeGroup :editor="props.editor" />
          <CataloguePublicationCard :editor="props.editor" />
          <ExportCheckCard
            v-if="props.editor.preflight.value?.issues.length"
            :issues="props.editor.preflight.value.issues"
            :design-id="props.editor.document.value?.id ?? ''"
            :mode="props.mode"
            @locate="(issue) => emit('locate', issue)"
          />
          <Card v-if="isOutputOff" radius="2xl" padding="xl" class="mb-4">
            <p>{{ t(labels.disabled) }}</p>
          </Card>
          <CatalogueSharedSettings :editor="props.editor" />
          <slot :snapshot="props.editor.snapshot.value" />
        </section>
      </SkeletonStateGroup>
    </div>
  </section>
</template>
