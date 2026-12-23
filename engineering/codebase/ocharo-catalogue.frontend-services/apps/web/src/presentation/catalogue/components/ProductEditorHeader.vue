<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ProductStatus } from '../../../domain/catalogue/CatalogueModels';
import UnpublishedSign from '../../releases/components/UnpublishedSign.vue';
import StatusBadge from './StatusBadge.vue';

interface ProductEditorHeaderProps {
  /** The product's name, else its id. */
  readonly title: string;
  /** The garment type's name. */
  readonly garment: string;
  readonly status: ProductStatus;
  /** The saved product's id, or null for a new one. */
  readonly productId: string | null;
  readonly revision: number | null;
  readonly openQuestions: number;
  readonly collectionIds: readonly string[];
  /** The address of the list this product goes back to. */
  readonly listHref: string;
}

/** Renders the way back to the list, the product's name and its state chips. */
defineOptions({ name: 'ProductEditorHeader' });
const props = defineProps<ProductEditorHeaderProps>();
const emit = defineEmits<{ back: [] }>();
const { t } = useUiLocale();

/** Takes a plain click as the way back; a modified one opens the address as the browser would. */
function back(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  emit('back');
}
</script>

<template>
  <div class="mb-3 flex flex-wrap items-center justify-between gap-x-4">
    <Button as-child variant="ghost" tone="neutral" class="-ml-3">
      <a :href="props.listHref" @click="back"><Icon :icon="ArrowLeft" :size="15" />{{ t('Products') }}</a>
    </Button>
    <UnpublishedSign />
  </div>
  <div class="flex flex-wrap items-start justify-between gap-4">
    <div>
      <p class="text-xs uppercase tracking-[0.2em] text-muted-foreground">{{ props.garment }}</p>
      <h1 class="mt-1 font-editorial text-4xl tracking-tight">{{ props.title }}</h1>
      <p class="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span v-if="props.productId">{{ props.productId }} · {{ t('Revision') }} {{ props.revision }}</span>
        <StatusBadge :status="props.status" />
        <InertPill v-if="props.openQuestions" variant="warning" size="sm">{{
          t('{count} open questions', { count: props.openQuestions })
        }}</InertPill>
        <InertPill v-for="c in props.collectionIds" :key="c" size="sm">{{ c }}</InertPill>
      </p>
    </div>
  </div>
</template>
