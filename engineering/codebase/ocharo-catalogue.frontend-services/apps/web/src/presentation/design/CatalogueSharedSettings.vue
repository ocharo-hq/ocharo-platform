<script setup lang="ts">
import { computed } from 'vue';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { CheckboxField, Field, TextAreaInput } from '@wod-sdk-beta/fe/presentation/forms';
import type { CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import {
  catalogueCopy,
  catalogueSettings,
  copyFields,
  mediaGroups,
  randomizeImages,
  refreshCatalogue,
} from '../../domain/design/CatalogueDesign';
import { DesignLimits } from '../../domain/design/DesignBounds';
import type { CatalogueCopy, CatalogueMediaGroup, CatalogueSettings } from '../../domain/design/EditorModels';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import { DeferredCommitAttributes } from './UseDeferredCommit';

/** Defines props for the settings both designers share. */
interface CatalogueSharedSettingsProps {
  readonly editor: CatalogueDocumentControls;
}

/** Renders the catalogue's own copy, its image group and what its prices show. */
defineOptions({ name: 'CatalogueSharedSettings' });
/** The name of each image group. @internal */
const GroupLabels: Readonly<Record<CatalogueMediaGroup, string>> = {
  all: 'All active images',
  model: 'Model images',
  product: 'Product images',
  detail: 'Detail images',
  fabric: 'Fabric images',
};
/** The name of each piece of copy. @internal */
const CopyLabels: Readonly<Record<keyof CatalogueCopy, string>> = {
  collection: 'Collection title',
  coverNote: 'Cover note',
  header: 'Header',
  footer: 'Footer',
  sizes: 'Sizes label',
  pieces: 'Quantity label',
  priceOnRequest: 'Price on request',
  prices: 'Price heading',
  materials: 'Fabric label',
  decoration: 'Decoration label',
};
/** The name of each price flag. @internal */
const PriceLabels: Readonly<Record<keyof CatalogueSettings['priceDisplay'], string>> = {
  show: 'Show prices',
  showCurrency: 'Show currency',
  showQuantity: 'Show quantity',
  showRetail: 'Show retail price',
  showWholesale: 'Show wholesale price',
};
const priceFlags = Object.keys(PriceLabels) as ReadonlyArray<keyof CatalogueSettings['priceDisplay']>;
const props = defineProps<CatalogueSharedSettingsProps>();
const { t } = useUiLocale();
const copy = computed(() => (props.editor.snapshot.value ? catalogueCopy(props.editor.snapshot.value) : null));
const settings = computed(() => catalogueSettings(props.editor.snapshot.value ?? undefined));
const groups = computed(() => mediaGroups.map((value) => ({ value, label: t(GroupLabels[value]) })));

function setCopy(field: keyof CatalogueCopy, value: string): void {
  props.editor.change((next) => {
    next.catalogueSettings = catalogueSettings(next);
    next.catalogueSettings.copyByLocale[next.locale] = { ...catalogueCopy(next), [field]: value };
    next.pages = refreshCatalogue(next, props.editor.source.value?.products ?? []).pages;
  });
}
function setPriceFlag(flag: keyof CatalogueSettings['priceDisplay'], isShown: boolean): void {
  props.editor.change((next) => {
    next.catalogueSettings = catalogueSettings(next);
    next.catalogueSettings.priceDisplay[flag] = isShown;
    next.pages = refreshCatalogue(next, props.editor.source.value?.products ?? []).pages;
  });
}
function setGroup(value: string): void {
  props.editor.change((next) => {
    next.catalogueSettings = catalogueSettings(next);
    next.catalogueSettings.mediaGroup = value as CatalogueMediaGroup;
    next.pages = randomizeImages(next, props.editor.source.value?.products ?? [], undefined, () => 0.5).pages;
  });
}
</script>

<template>
  <Card radius="2xl" padding="xl" class="my-4">
    <details>
      <summary class="cursor-pointer font-semibold pointer-coarse:py-2.5">
        {{ t('Catalogue copy and price display') }}
      </summary>
      <p class="my-3 text-[13px] leading-relaxed text-muted-foreground">
        {{
          t(
            'These labels belong to the catalogue language. Product names, materials and prices are edited in Products.',
          )
        }}
      </p>
      <Field :label="t('Image group for all products')">
        <CatalogueSelect
          :model-value="settings.mediaGroup"
          :options="groups"
          :label="t('Image group for all products')"
          :disabled="props.editor.busy.value"
          @update:model-value="setGroup"
        />
      </Field>
      <div class="my-4 flex flex-wrap gap-4">
        <CheckboxField
          v-for="flag in priceFlags"
          :key="flag"
          :model-value="settings.priceDisplay[flag]"
          :is-disabled="props.editor.busy.value"
          :label="t(PriceLabels[flag])"
          @update:model-value="(isShown) => setPriceFlag(flag, isShown)"
        />
      </div>
      <div class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
        <Field v-for="field in copyFields" :key="field" :label="t(CopyLabels[field])">
          <TextAreaInput
            v-bind="DeferredCommitAttributes"
            :model-value="copy?.[field] ?? ''"
            :rows="field === 'coverNote' || field === 'footer' ? 2 : 1"
            :maxlength="DesignLimits.CopyLength"
            :is-disabled="props.editor.busy.value"
            @change="setCopy(field, ($event.target as HTMLTextAreaElement).value)"
          />
        </Field>
      </div>
    </details>
  </Card>
</template>
