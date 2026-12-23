<script setup lang="ts">
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ProductSource } from '../../../domain/catalogue/CatalogueModels';

interface ProductSourceSectionProps {
  readonly source: ProductSource;
}

/** Renders where an imported product came from. */
defineOptions({ name: 'ProductSourceSection' });
const props = defineProps<ProductSourceSectionProps>();
const { t } = useUiLocale();
</script>

<template>
  <Card radius="2xl" padding="xl" class="text-xs text-muted-foreground">
    <p class="mb-1 font-semibold uppercase tracking-[0.12em]">{{ t('Source') }}</p>
    <p class="break-all">{{ props.source.path }}</p>
    <p class="mt-1 break-all font-mono">sha256 {{ props.source.sha256 }}</p>
  </Card>
</template>
