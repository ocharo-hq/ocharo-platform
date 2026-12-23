<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill, Card } from '@wod-sdk-beta/fe/presentation/display';
import { CheckboxInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ProductLocales } from '../../../domain/catalogue/CatalogueModels';
import { productLocale, translationReview, type CatalogueLanguage } from '../../../domain/catalogue/CatalogueLanguages';

interface ProductTranslationReviewProps {
  readonly locales: ProductLocales;
}

/** Renders each written language with its confirmation; a language without a name cannot be confirmed. */
defineOptions({ name: 'ProductTranslationReview' });
const props = defineProps<ProductTranslationReviewProps>();
const emit = defineEmits<{
  approve: [code: CatalogueLanguage, approved: boolean];
  open: [code: CatalogueLanguage];
}>();
const { t } = useUiLocale();
const reviews = computed(() => translationReview(props.locales));
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-label': t('Translation review') }" radius="2xl" padding="xl" class="mt-5">
    <div class="flex flex-wrap items-center gap-2">
      <span class="mr-2 text-sm font-semibold">{{ t('Translation review') }}</span>
      <InertPill
        v-for="review in reviews"
        :key="review.code"
        :variant="review.approved ? 'success' : 'warning'"
        is-outlined
        size="lg"
        class="h-auto gap-2 py-1"
      >
        <CheckboxInput
          size="sm"
          :model-value="review.approved"
          :is-disabled="!productLocale(props.locales, review.code)?.name?.trim()"
          v-bind="{ 'aria-label': `${t('I confirm the translation')} · ${review.label}` }"
          @update:model-value="emit('approve', review.code, $event)"
        />
        <Button variant="link" tone="neutral" size="xs" class="text-current" @click="emit('open', review.code)">
          {{ review.label }} · {{ review.approved ? t('Confirmed') : t('Needs review') }}
        </Button>
      </InertPill>
    </div>
  </Card>
</template>
