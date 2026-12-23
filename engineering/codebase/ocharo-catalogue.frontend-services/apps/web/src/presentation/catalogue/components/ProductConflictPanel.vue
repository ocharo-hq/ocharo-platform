<script lang="ts">
import { ChangeSide } from '../../../domain/catalogue/PartExtensions';

/** @internal Who changed a differing field, as it is shown. */
const SideLabels: Record<ChangeSide, string> = {
  [ChangeSide.Mine]: 'changed by you',
  [ChangeSide.Theirs]: 'changed by them',
  [ChangeSide.Both]: 'changed by both',
  [ChangeSide.Lost]: 'removed by them, so your change to it is not kept',
};
</script>

<script setup lang="ts">
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import type { ProductDifference } from '../../../application/catalogue/ProductInputExtensions';
import { useUiLocale } from '../../../application/shared/UseUiLocale';

interface ProductConflictPanelProps {
  /** The saved product's revision. */
  readonly revision: number;
  readonly differences: readonly ProductDifference[];
}

/** Renders a save that met another: the fields that differ, and whose version to keep. */
defineOptions({ name: 'ProductConflictPanel' });
const props = defineProps<ProductConflictPanelProps>();
const emit = defineEmits<{ keepMine: []; takeTheirs: [] }>();
const { t } = useUiLocale();
</script>

<template>
  <div
    role="alert"
    tabindex="-1"
    class="product-conflict outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring shrink-0 border-t border-warning/30 bg-warning-soft px-5 py-4 text-sm text-warning-soft-foreground sm:px-6"
  >
    <p class="font-semibold">
      {{
        t('Saved elsewhere: this product is now at revision {revision}. Your edits are kept.', {
          revision: props.revision,
        })
      }}
    </p>
    <ul v-if="props.differences.length" class="mt-2 max-h-32 overflow-y-auto">
      <li v-for="difference in props.differences" :key="`${difference.key} ${difference.side}`">
        {{ t(difference.label) }}{{ difference.part ? ` · ${difference.part}` : '' }}:
        {{ t(SideLabels[difference.side]) }}
      </li>
    </ul>
    <p v-else class="mt-2">{{ t('Your edits match the saved product.') }}</p>
    <div class="mt-3 flex flex-wrap items-center gap-3">
      <Button @click="emit('keepMine')">{{ t('Keep mine') }}</Button>
      <Button variant="outline" tone="neutral" @click="emit('takeTheirs')">{{ t('Take theirs') }}</Button>
      <span class="text-xs">{{
        t('Keep mine joins your changes with theirs; where both changed the same, yours is kept.')
      }}</span>
    </div>
  </div>
</template>
