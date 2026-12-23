<script setup lang="ts">
import { computed } from 'vue';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { CheckboxField, Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import type { CopyField } from '../../../application/catalogue/UseProductEditor';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import { CatalogueLimits } from '../../../domain/catalogue/CatalogueLimits';
import type { ProductLocales } from '../../../domain/catalogue/CatalogueModels';
import {
  catalogueLanguages,
  productLocale,
  type CatalogueLanguage,
} from '../../../domain/catalogue/CatalogueLanguages';
import { emptyLocale } from '../../../domain/catalogue/CatalogueRules';
import CatalogueSelect from '../../common/CatalogueSelect.vue';

interface ProductCopySectionProps {
  readonly locales: ProductLocales;
  /** The content language on screen. */
  readonly language: CatalogueLanguage;
  /** The imported source text, when the product has one. */
  readonly sourceText: string | null;
}

/** Renders one content language's copy; showing a language writes nothing until text is entered. */
defineOptions({ name: 'ProductCopySection' });
const props = defineProps<ProductCopySectionProps>();
const emit = defineEmits<{
  'update:language': [code: CatalogueLanguage];
  edit: [field: CopyField, value: string];
  approve: [approved: boolean];
}>();
const languageOptions = catalogueLanguages.map((language) => ({ value: language.code, label: language.label }));
const { t } = useUiLocale();
/** The language's copy, or a blank stand-in for one nobody has written. */
const copy = computed(() => productLocale(props.locales, props.language) ?? emptyLocale());
const current = computed(() => catalogueLanguages.find((language) => language.code === props.language));

function choose(value: string) {
  const chosen = catalogueLanguages.find((language) => language.code === value);
  if (chosen) emit('update:language', chosen.code);
}
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'copy-heading' }" radius="2xl" padding="xl">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="copy-heading" class="font-editorial text-2xl">{{ t('Product text') }}</h2>
      <CatalogueSelect
        :model-value="props.language"
        :options="languageOptions"
        :label="t('Content language')"
        width="13rem"
        @update:model-value="choose"
      />
    </div>
    <div class="mt-4 space-y-4">
      <CheckboxField
        :model-value="copy.status === 'approved'"
        :is-disabled="!copy.name?.trim()"
        :label="`${t('I confirm the translation')} · ${current?.label ?? ''}`"
        wrapper-class-name="rounded-xl border border-border bg-background p-3"
        @update:model-value="emit('approve', $event)"
      />
      <p class="text-xs text-muted-foreground">
        {{ t('Unconfirmed copy is excluded from this language’s web catalogue and PDF.') }}
      </p>
      <div :dir="current?.dir ?? 'ltr'" class="grid gap-4">
        <Field :label="t('Name')">
          <TextInput
            :model-value="copy.name ?? ''"
            :maxlength="CatalogueLimits.NameLength"
            @update:model-value="emit('edit', 'name', $event)"
          />
        </Field>
        <div class="grid gap-4 sm:grid-cols-2">
          <Field :label="t('Fabric')">
            <TextInput
              :model-value="copy.fabric ?? ''"
              :maxlength="CatalogueLimits.TextLength"
              @update:model-value="emit('edit', 'fabric', $event)"
            />
          </Field>
          <Field :label="t('Decoration')">
            <TextInput
              :model-value="copy.decoration ?? ''"
              :maxlength="CatalogueLimits.TextLength"
              @update:model-value="emit('edit', 'decoration', $event)"
            />
          </Field>
        </div>
        <Field :label="t('Description')">
          <TextAreaInput
            :rows="4"
            :model-value="copy.description ?? ''"
            :maxlength="CatalogueLimits.DescriptionLength"
            @update:model-value="emit('edit', 'description', $event)"
          />
        </Field>
      </div>
    </div>
    <details v-if="props.sourceText" class="mt-5 rounded-xl bg-muted p-4 text-sm">
      <summary class="cursor-pointer font-semibold">{{ t('Original source text') }}</summary>
      <p class="mt-2 whitespace-pre-line">{{ props.sourceText }}</p>
    </details>
  </Card>
</template>
