<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { useCatalogueDocument } from '../../application/design/UseCatalogueDocument';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { CatalogueMetadata } from '../../domain/design/EditorModels';
import { DesignerMode } from './DesignerMode';
import DesignerPageRail from './DesignerPageRail.vue';
import DesignerShell from './DesignerShell.vue';
import { useDesignerPages } from './UseDesignerPages';
import WebPageControls from './WebPageControls.vue';
import WebPreviewPanel from './WebPreviewPanel.vue';

/** Renders the web designer: the website's pages, their products, and the draft as readers will see it. */
defineOptions({ name: 'CatalogueWebDesignerPage' });
const editor = useCatalogueDocument();
const { t } = useUiLocale();
const { canEdit: sessionCanEdit } = useIdentitySession();
const { pages, page, isFull, select, edit, add, move, duplicate, remove } = useDesignerPages({
  editor,
  listOf: (snapshot) => snapshot.catalogue?.web.pages ?? [],
  copy: (source) => ({ ...source, id: crypto.randomUUID(), productIds: [...source.productIds] }),
});
const items = computed(() =>
  pages.value.map(({ id, title, isActive, productIds }) => ({
    id,
    title,
    notes: [t('{count} products', { count: productIds.length }), ...(isActive ? [] : [t('Inactive')])],
  })),
);

function addPage(): void {
  add({ id: crypto.randomUUID(), title: t('New page'), layout: 'spread', isActive: true, productIds: [] });
}
function setTheme(theme: CatalogueMetadata['web']['theme']): void {
  editor.change((next) => {
    if (next.catalogue) next.catalogue.web.theme = theme;
  });
}
</script>

<template>
  <DesignerShell :editor="editor" :mode="DesignerMode.Web">
    <template #default="{ snapshot }">
      <div class="grid grid-cols-[300px_minmax(0,1fr)] gap-5 max-[1050px]:grid-cols-1">
        <DesignerPageRail
          class="page-panel"
          :heading="t('Web pages')"
          :items="items"
          :selected-id="page?.id"
          :is-busy="editor.busy.value"
          @select="select"
          @move="move"
        >
          <template #add>
            <Button variant="outline" tone="neutral" :is-disabled="editor.busy.value || isFull" @click="addPage">
              + {{ t('Add page') }}
            </Button>
          </template>
          <WebPageControls
            v-if="page"
            :page="page"
            :products="editor.source.value?.products ?? []"
            :locale="snapshot.locale"
            :is-busy="editor.busy.value"
            :can-duplicate="!isFull"
            :can-remove="sessionCanEdit"
            @edit="(patch) => edit((target) => void Object.assign(target, patch))"
            @duplicate="duplicate"
            @remove="remove"
          />
        </DesignerPageRail>
        <WebPreviewPanel
          :editor="editor"
          :snapshot="snapshot"
          :page="page"
          @layout="(layout) => edit((target) => void (target.layout = layout))"
          @theme="setTheme"
        />
      </div>
    </template>
  </DesignerShell>
</template>
