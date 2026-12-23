<script setup lang="ts">
import { RouterLink } from 'vue-router';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { designEditorUrl } from '@/domain/common/EditorNavigation';
import CatalogueGalleryPage from '../catalogue/CatalogueGalleryPage.vue';
import CatalogueWebDesigner from '../catalogue/CatalogueWebDesigner.vue';
import DesignEditorPage from './DesignEditorPage.vue';
defineOptions({ name: 'CatalogueWorkspacePage' });
defineProps<{
  access: AccessControls;
  workspace: WorkspaceControls;
  initialDocumentId?: string | null;
  initialPageId?: string | null;
  navigationError?: string | null;
  initialMode?: 'web' | 'pdf' | null;
}>();
const { t } = useUiLocale();
</script>
<template>
  <div>
    <nav v-if="initialDocumentId" class="catalogue-navigation">
      <RouterLink :to="designEditorUrl(workspace.organization.value!.id, 'catalogue')">{{
        t('← Catalogue gallery')
      }}</RouterLink
      ><span>{{ initialMode === 'web' ? t('Web designer') : t('PDF designer') }}</span>
    </nav>
    <CatalogueGalleryPage v-if="!initialDocumentId" :access="access" :workspace="workspace" /><CatalogueWebDesigner
      v-else-if="initialMode === 'web'"
      :access="access"
      :workspace="workspace"
      :document-id="initialDocumentId"
    /><DesignEditorPage
      v-else
      :access="access"
      :workspace="workspace"
      kind="catalogue"
      :initial-document-id="initialDocumentId"
      :initial-page-id="initialPageId ?? null"
      :navigation-error="navigationError ?? null"
    />
  </div>
</template>
<style scoped>
.catalogue-navigation {
  display: flex;
  gap: 20px;
  align-items: center;
  margin: 0 0 20px;
}
.catalogue-navigation a {
  text-decoration: underline;
  color: inherit;
}
.catalogue-navigation span {
  font-size: 13px;
  opacity: 0.7;
}
</style>
