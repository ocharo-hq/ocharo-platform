<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field } from '@wod-sdk-beta/fe/presentation/forms';
import { notifyError } from '../../application/common/UseFeedback';
import type { CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { useDesignAccess } from '../../application/design/UseDesignAccess';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { catalogueLanguages, type CatalogueLanguage } from '../../domain/catalogue/CatalogueLanguages';
import { catalogueSettings, defaultCopy, refreshCatalogue } from '../../domain/design/CatalogueDesign';
import { DesignLimits } from '../../domain/design/DesignBounds';
import {
  hasOriginalCopy,
  loadOriginalTemplates,
  localizeOriginalCopy,
  type OriginalTemplates,
} from '../../domain/design/OriginalCatalogue';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import { DesignerMode } from './DesignerMode';
import RequiredTextField from './RequiredTextField.vue';

/** Defines props for the bar above a designer. */
interface CatalogueDesignerBarProps {
  readonly editor: CatalogueDocumentControls;
  readonly mode: DesignerMode;
  /** Whether there is something to save and it can be saved now. */
  readonly canSave: boolean;
}

/** Renders the catalogue's name, language, undo and save, and the way to its other designer. */
defineOptions({ name: 'CatalogueDesignerBar' });
const languages = catalogueLanguages.map((item) => ({ value: item.code, label: item.label }));
const props = defineProps<CatalogueDesignerBarProps>();
const emit = defineEmits<{ save: [] }>();
const { t } = useUiLocale();
const { editBlock } = useDesignAccess();

/** Switches the authored language: product fields follow it, and so does copy the original design brought. */
async function switchLanguage(value: string): Promise<void> {
  const { snapshot, source } = props.editor;
  const locale = value as CatalogueLanguage;
  let templates: OriginalTemplates | undefined;
  if (snapshot.value && hasOriginalCopy(snapshot.value, locale))
    try {
      templates = await loadOriginalTemplates();
    } catch {
      return notifyError(t('Unable to load the original design.'));
    }
  if (!snapshot.value || !source.value) return;
  const localized = templates ? localizeOriginalCopy(snapshot.value, locale, templates) : snapshot.value;
  const next = refreshCatalogue(localized, source.value.products, locale);
  next.catalogueSettings = catalogueSettings(next);
  next.catalogueSettings.copyByLocale[locale] ??= defaultCopy(locale);
  props.editor.replace(next);
}
</script>

<template>
  <header class="designer-bar mb-5 flex flex-wrap items-end gap-4">
    <Button as-child variant="outline" tone="neutral">
      <RouterLink to="/catalogues">← {{ t('Your catalogues') }}</RouterLink>
    </Button>
    <RequiredTextField
      class="min-w-[190px] flex-1"
      is-live
      :label="t('Name')"
      :model-value="props.editor.title.value"
      :maxlength="DesignLimits.TitleLength"
      :is-disabled="props.editor.busy.value"
      @update:model-value="props.editor.setTitle"
    />
    <Field :label="t('Catalogue language')">
      <CatalogueSelect
        :model-value="props.editor.snapshot.value?.locale ?? 'uz'"
        :options="languages"
        :label="t('Catalogue language')"
        :disabled="props.editor.busy.value"
        @update:model-value="switchLanguage"
      />
    </Field>
    <div class="flex flex-wrap items-center gap-2 pointer-coarse:gap-3">
      <Button
        variant="outline"
        tone="neutral"
        :is-disabled="!props.editor.canUndo.value || props.editor.busy.value"
        @click="props.editor.undo"
      >
        {{ t('Undo') }}
      </Button>
      <Button
        variant="outline"
        tone="neutral"
        :is-disabled="!props.editor.canRedo.value || props.editor.busy.value"
        @click="props.editor.redo"
      >
        {{ t('Redo') }}
      </Button>
      <Button :is-disabled="!props.canSave" @click="emit('save')">
        {{ props.editor.busy.value ? t('Working…') : t('Save catalogue') }}
      </Button>
    </div>
    <p class="status w-full text-xs text-muted-foreground">
      {{ props.editor.dirty.value ? t('Unsaved changes') : t('Saved') }} · {{ t('Revision') }}
      {{ props.editor.document.value?.revision }}
      <template v-if="editBlock"> · {{ editBlock }} </template>
    </p>
    <nav class="flex flex-wrap items-center gap-2" :aria-label="t('Designers')">
      <Button
        v-if="props.mode === DesignerMode.Web && props.editor.snapshot.value?.catalogue?.outputs.pdf"
        as-child
        variant="outline"
        tone="neutral"
      >
        <RouterLink :to="`/catalogues/${props.editor.document.value?.id}/pdf`">{{ t('PDF designer') }}</RouterLink>
      </Button>
      <Button
        v-if="props.mode === DesignerMode.Pdf && props.editor.snapshot.value?.catalogue?.outputs.web"
        as-child
        variant="outline"
        tone="neutral"
      >
        <RouterLink :to="`/catalogues/${props.editor.document.value?.id}/web`">{{ t('Web designer') }}</RouterLink>
      </Button>
      <Button variant="outline" tone="neutral" :is-disabled="props.editor.busy.value" @click="props.editor.refresh">
        {{ t('Refresh product fields') }}
      </Button>
    </nav>
  </header>
</template>
