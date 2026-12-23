<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { useRecordText } from '../../../application/common/UseRecordText';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import { ProductReleaseExtensions, type ProductRelease } from '../../../domain/releases/ProductReleases';

/** Defines props for one release of the history. */
interface ReleaseHistoryItemProps {
  readonly release: ProductRelease;
  /** The number of the older release this one put back, or null. */
  readonly source: number | null;
  /** Whether this page may put a release back at all. */
  readonly canReturn: boolean;
  readonly isDisabled: boolean;
}

/** Renders one release of the history: its note, who published it and when, how it ended, and the way back. */
defineOptions({ name: 'ReleaseHistoryItem' });
const props = defineProps<ReleaseHistoryItemProps>();
const emit = defineEmits<{ return: [] }>();
const { t } = useUiLocale();
const text = useRecordText();
const state = computed(() => {
  if (props.release.isLive) return { label: t('Live'), variant: 'success' } as const;
  return props.release.withdrawnAtUtc
    ? ({ label: t('Withdrawn'), variant: 'danger' } as const)
    : ({ label: t('Replaced'), variant: 'neutral' } as const);
});
</script>

<template>
  <li class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-4 text-sm">
    <div class="min-w-0 flex-1 basis-72">
      <p class="flex flex-wrap items-center gap-2 font-semibold">
        {{ t('Release {revision}', { revision: props.release.revision }) }}
        <InertPill :variant="state.variant" size="sm">{{ state.label }}</InertPill>
      </p>
      <p class="mt-1 wrap-anywhere">{{ props.release.note }}</p>
      <p class="mt-1 text-xs text-muted-foreground">
        {{
          t('Published {time} by {person}', {
            time: text.when(props.release.publishedAtUtc),
            person: text.who(props.release.publishedBy, props.release.isMadeBySystem),
          })
        }}
        · {{ t('Products: {count}', { count: props.release.productCount }) }}
        <template v-if="props.source">
          · {{ t('Shows what release {revision} showed', { revision: props.source }) }}
        </template>
        <template v-else-if="props.release.sourceReleaseId">
          · {{ t('Shows what an earlier release showed') }}
        </template>
      </p>
      <p v-if="props.release.withdrawnAtUtc" class="text-xs text-muted-foreground wrap-anywhere">
        {{
          t('Withdrawn {time} by {person}: {reason}', {
            time: text.when(props.release.withdrawnAtUtc),
            person: text.who(props.release.withdrawnBy),
            reason: props.release.withdrawalReason ?? '—',
          })
        }}
      </p>
    </div>
    <Button
      v-if="props.canReturn && ProductReleaseExtensions.canReturn(props.release)"
      variant="outline"
      tone="neutral"
      class="min-h-11"
      :is-disabled="props.isDisabled"
      @click="emit('return')"
    >
      {{ t('Make live again') }}
      <span class="sr-only">: {{ t('Release {revision}', { revision: props.release.revision }) }}</span>
    </Button>
  </li>
</template>
