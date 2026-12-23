<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { useDebouncedValue } from '@wod-sdk-beta/fe/foundation/async';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { notifyError, requestConfirmation } from '../../application/common/UseFeedback';
import { describeDesignFailure, type CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { ExportFormat } from '../../application/design/UseCatalogueExport';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { randomizeImages } from '../../domain/design/CatalogueDesign';
import { isOriginalLocale, loadOriginalTemplates, originalCatalogue } from '../../domain/design/OriginalCatalogue';

/** Defines props for the PDF designer's export bar. */
interface PdfExportBarProps {
  readonly editor: CatalogueDocumentControls;
  /** The open page. */
  readonly pageId?: string;
}

/** Renders the PDF downloads, the actions on every page, and the pages an export leaves out. */
defineOptions({ name: 'PdfExportBar' });
/** How long the design rests before what it exports is worked out again (ms). @internal */
const ExportableDelayMs = 400;
const props = withDefaults(defineProps<PdfExportBarProps>(), { pageId: undefined });
const { t } = useUiLocale();
/** What an export holds; reading it copies the design, so a run of edits reads it once. */
const exportable = shallowRef(props.editor.exportable.value);
const settled = useDebouncedValue(
  () => [props.editor.snapshot.value, props.editor.source.value] as const,
  ExportableDelayMs,
);
const canUseOriginal = computed(() => isOriginalLocale(props.editor.snapshot.value?.locale ?? ''));
watch(settled, () => {
  exportable.value = props.editor.exportable.value;
});

function randomize(): void {
  const { snapshot, source } = props.editor;
  if (snapshot.value) props.editor.replace(randomizeImages(snapshot.value, source.value?.products ?? []));
}

/** Replaces every page with the original design, connected to the current products. */
async function restoreOriginal(): Promise<void> {
  const isAccepted = await requestConfirmation(
    t('Replace PDF pages with the original catalogue design? Undo keeps your current pages.'),
    { confirmLabel: t('Use original design') },
  );
  if (!isAccepted) return;
  try {
    const templates = await loadOriginalTemplates();
    const { snapshot, source } = props.editor;
    if (!snapshot.value) return;
    const original = originalCatalogue(snapshot.value, source.value?.products ?? [], templates);
    if (!props.editor.replace(original.snapshot)) return;
    props.editor.announce(
      original.warnings.join('\n') ||
        t('Original design connected to current products. Review independent text before exporting.'),
    );
  } catch (cause) {
    notifyError(describeDesignFailure(cause, t, 'Unable to load the original design.'));
  }
}
</script>

<template>
  <div class="my-4 flex flex-wrap items-center gap-2.5">
    <Button
      :is-disabled="props.editor.busy.value || !exportable?.snapshot.pages.length"
      @click="props.editor.download()"
    >
      {{ t('Download PDF') }}
    </Button>
    <Button
      variant="outline"
      tone="neutral"
      :is-disabled="props.editor.busy.value || !props.pageId"
      @click="props.editor.download(props.pageId)"
    >
      {{ t('Download page PDF') }}
    </Button>
    <Button
      variant="outline"
      tone="neutral"
      :is-disabled="props.editor.busy.value || !props.pageId"
      @click="props.editor.download(props.pageId, ExportFormat.Png)"
    >
      {{ t('Download page PNG') }}
    </Button>
    <Button variant="outline" tone="neutral" :is-disabled="props.editor.busy.value" @click="randomize">
      {{ t('Randomize catalogue images') }}
    </Button>
    <Button
      variant="ghost"
      tone="neutral"
      :is-disabled="props.editor.busy.value || !canUseOriginal"
      @click="restoreOriginal"
    >
      {{ t('Use original design') }}
    </Button>
  </div>
  <Card
    v-if="exportable?.excluded.length"
    radius="2xl"
    padding="xl"
    class="excluded mb-4 text-[13px] text-muted-foreground"
  >
    {{ t('These pages are excluded from export because they are inactive or contain products awaiting review:') }}
    {{ exportable.excluded.join(', ') }}
  </Card>
</template>
