<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { Columns2, Images, LayoutGrid } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { ToggleGroup, ToggleInput } from '@wod-sdk-beta/fe/presentation/forms';
import type { CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { CatalogueMetadata, CatalogueWebPage, DesignSnapshot } from '../../domain/design/EditorModels';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import CataloguePreviewViewport from './CataloguePreviewViewport.vue';
import CatalogueWebPreview from './CatalogueWebPreview.vue';

/** Defines props for the draft website beside the page rail. */
interface WebPreviewPanelProps {
  readonly editor: Pick<CatalogueDocumentControls, 'title' | 'source' | 'busy'>;
  readonly snapshot: DesignSnapshot;
  readonly page?: CatalogueWebPage;
}

/** Renders the open page as readers will see it, with the preview's size and the catalogue's theme. */
defineOptions({ name: 'WebPreviewPanel' });
const props = withDefaults(defineProps<WebPreviewPanelProps>(), { page: undefined });
const emit = defineEmits<{
  layout: [layout: CatalogueWebPage['layout']];
  theme: [theme: CatalogueMetadata['web']['theme']];
}>();
const { t } = useUiLocale();
const viewport = shallowRef('1440');
const layouts = computed(() => [
  { value: 'spread', label: t('Product spread'), icon: Columns2 },
  { value: 'grid', label: t('Product grid'), icon: LayoutGrid },
  { value: 'collage', label: t('Photo collage'), icon: Images },
]);
const themes = computed(() => [
  { value: 'editorial', label: t('Editorial') },
  { value: 'grid', label: t('Grid') },
]);
const sizes = computed(() => [
  { value: '1440', label: `${t('Desktop')} · 1440` },
  { value: '768', label: `${t('Tablet')} · 768` },
  { value: '390', label: `${t('Mobile')} · 390` },
]);

/** Passes a chosen layout on; pressing the current one again answers nothing and keeps it. */
function setLayout(value: string | readonly string[] | null): void {
  if (value === 'spread' || value === 'grid' || value === 'collage') emit('layout', value);
}
</script>

<template>
  <div class="preview-panel min-w-0">
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <h2 class="w-full font-editorial text-[21px] leading-normal font-normal">{{ t('Draft preview') }}</h2>
      <div class="min-w-0 flex-1 basis-48">
        <CatalogueSelect v-model="viewport" :options="sizes" :label="t('Preview size')" />
      </div>
      <div class="min-w-0 flex-1 basis-48">
        <CatalogueSelect
          :model-value="props.snapshot.catalogue?.web.theme ?? 'editorial'"
          :options="themes"
          :label="t('Web theme')"
          :disabled="props.editor.busy.value"
          @update:model-value="(value) => emit('theme', value as CatalogueMetadata['web']['theme'])"
        />
      </div>
    </div>
    <div v-if="props.page" class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <span class="text-sm font-medium">{{ props.page.title }}</span>
      <ToggleGroup
        variant="segmented"
        :model-value="props.page.layout"
        :aria-label="t('Page template')"
        @update:model-value="setLayout"
      >
        <ToggleInput
          v-for="layout in layouts"
          :key="layout.value"
          :value="layout.value"
          :aria-label="layout.label"
          :title="layout.label"
          :is-disabled="props.editor.busy.value"
          class="min-h-11 gap-2"
        >
          <Icon :icon="layout.icon" :size="16" />
          <span class="max-sm:sr-only">{{ layout.label }}</span>
        </ToggleInput>
      </ToggleGroup>
    </div>
    <CataloguePreviewViewport v-if="props.page" :width="Number(viewport)">
      <SkeletonStateSlot class="catalogue-value" :is-block="true">
        <CatalogueWebPreview
          :snapshot="props.snapshot"
          :products="props.editor.source.value?.products ?? []"
          :title="props.editor.title.value"
          :brand-name="props.editor.source.value?.settings.brandName"
          :page-id="props.page.id"
          editing
        />
      </SkeletonStateSlot>
    </CataloguePreviewViewport>
    <ResultEmpty v-else :label="t('No pages yet. Add a page to start designing.')" />
    <p class="mt-3 text-xs leading-relaxed text-muted-foreground">
      {{ t('The public website reflows to the reader’s screen. PDF page dimensions are edited separately.') }}
    </p>
  </div>
</template>
