<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { useRecordText } from '../../application/common/UseRecordText';
import type { WaitingEdition } from '../../application/design/UseCatalogueRelease';
import { useEditionText } from '../../application/design/UseEditionText';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { useShowAll } from '../common/UseShowAll';

/** Defines props for the editions waiting to be published. */
interface WaitingEditionsListProps {
  readonly editions: ReadonlyArray<WaitingEdition>;
  readonly isDisabled: boolean;
}

/** Renders the prepared editions nobody published yet: who prepared each and when, and whether it still can be. */
defineOptions({ name: 'WaitingEditionsList' });
/** How many are listed before the older ones are asked for. @internal */
const ShownFirst = 3;
const props = defineProps<WaitingEditionsListProps>();
const emit = defineEmits<{ review: [id: string] }>();
const { t } = useUiLocale();
const text = useEditionText();
const records = useRecordText();
const list = useTemplateRef<HTMLElement>('list');
const { shown, showAll } = useShowAll(
  () => props.editions,
  ShownFirst,
  () => list.value,
);
</script>

<template>
  <section class="publication-waiting mt-4 border-t border-border pt-3">
    <h3 class="font-semibold">{{ t('Waiting to be published') }}</h3>
    <ul ref="list" class="grid divide-y divide-border">
      <li
        v-for="{ release, preparedBy, outdated } in shown"
        :key="release.id"
        tabindex="-1"
        class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div class="min-w-0 flex-1 basis-60">
          <p>
            {{
              t('Revision {revision} in {language}', {
                revision: release.designRevision,
                language: text.language(release.locale),
              })
            }}
          </p>
          <p class="text-[13px] text-muted-foreground">
            {{
              t('Prepared {time} by {person}', {
                time: records.when(release.createdAtUtc),
                person: records.who(preparedBy),
              })
            }}
          </p>
          <p v-if="outdated" class="text-[13px] text-warning-soft-foreground">{{ t('Outdated.') }} {{ outdated }}</p>
        </div>
        <Button
          variant="outline"
          tone="neutral"
          class="min-h-11"
          :is-disabled="props.isDisabled"
          @click="emit('review', release.id)"
        >
          {{ t('Review') }}<span class="sr-only">: {{ t('Revision') }} {{ release.designRevision }}</span>
        </Button>
      </li>
    </ul>
    <Button
      v-if="props.editions.length > shown.length"
      variant="ghost"
      tone="neutral"
      class="min-h-11"
      @click="showAll"
    >
      {{ t('Show all ({count})', { count: props.editions.length }) }}
    </Button>
  </section>
</template>
