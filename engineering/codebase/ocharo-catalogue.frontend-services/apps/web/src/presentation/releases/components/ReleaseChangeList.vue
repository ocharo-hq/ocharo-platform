<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { useEditionText } from '../../../application/design/UseEditionText';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ReleaseChange } from '../../../domain/releases/ProductReleases';
import { useShowAll } from '../../common/UseShowAll';

/** Defines props for one kind of change a publish makes. */
interface ReleaseChangeListProps {
  readonly title: string;
  readonly changes: ReadonlyArray<ReleaseChange>;
  /** What each changed field is called; a field without a name shows as the API sends it. */
  readonly fieldLabels: Readonly<Record<string, string>>;
}

/** Renders the products or collections a publish adds, changes or removes, each by name with what changes in it. */
defineOptions({ name: 'ReleaseChangeList' });
/** How many are named before the rest is asked for. @internal */
const ShownFirst = 10;
const props = defineProps<ReleaseChangeListProps>();
const { t } = useUiLocale();
const text = useEditionText();
const list = useTemplateRef<HTMLElement>('list');
const { shown, showAll } = useShowAll(
  () => props.changes,
  ShownFirst,
  () => list.value,
);

/** Says what changes in one item; empty when all of it comes or goes. */
function describe({ fields, addedLocales, removedLocales }: ReleaseChange): string {
  const languages = (codes: ReadonlyArray<string>) => text.list(codes.map(text.language));
  return [
    ...fields.map((field) => (props.fieldLabels[field] ? t(props.fieldLabels[field]) : field)),
    ...(addedLocales.length ? [t('now in {languages}', { languages: languages(addedLocales) })] : []),
    ...(removedLocales.length ? [t('no longer in {languages}', { languages: languages(removedLocales) })] : []),
  ].join(', ');
}
</script>

<template>
  <div v-if="props.changes.length" class="release-changes">
    <h3 class="text-sm font-semibold">{{ props.title }}: {{ props.changes.length }}</h3>
    <ul ref="list" class="mt-2 divide-y divide-border text-sm">
      <li
        v-for="change in shown"
        :key="change.id"
        tabindex="-1"
        class="flex flex-wrap items-baseline gap-x-3 py-2 outline-none wrap-anywhere focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span class="font-medium">{{ change.name }}</span>
        <span class="text-xs text-muted-foreground">{{ change.id }}</span>
        <span v-if="describe(change)" class="text-muted-foreground">{{ describe(change) }}</span>
      </li>
    </ul>
    <Button v-if="props.changes.length > shown.length" variant="ghost" tone="neutral" class="min-h-11" @click="showAll">
      {{ t('Show all ({count})', { count: props.changes.length }) }}
    </Button>
  </div>
</template>
