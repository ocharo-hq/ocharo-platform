<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import {
  EditionState,
  type EditionEntry,
  type LanguageEditions,
} from '../../application/design/ReleaseSummaryExtensions';
import { useRecordText } from '../../application/common/UseRecordText';
import { useEditionText } from '../../application/design/UseEditionText';
import { useUiLocale } from '../../application/shared/UseUiLocale';

/** Defines props for a catalogue's editions by language. */
interface LanguageEditionsListProps {
  readonly languages: ReadonlyArray<LanguageEditions>;
}

/** Renders each language's public edition with its link, and every edition made in that language. */
defineOptions({ name: 'LanguageEditionsList' });
/** What each edition's state is called. @internal */
const StateLabels: Readonly<Record<EditionState, string>> = {
  [EditionState.Prepared]: 'Prepared',
  [EditionState.Published]: 'Published',
  [EditionState.Replaced]: 'Replaced',
  [EditionState.Withdrawn]: 'Withdrawn',
};
const props = defineProps<LanguageEditionsListProps>();
const { t } = useUiLocale();
const text = useEditionText();
const records = useRecordText();

/** Says when an edition reached its state and who took it there; a replaced one keeps its publish. */
function describe({ release, state }: EditionEntry): string {
  const { createdAtUtc, preparedBy, publishedAtUtc, publishedBy, withdrawnAtUtc, withdrawnBy } = release;
  const [time, person] =
    state === EditionState.Withdrawn && withdrawnAtUtc
      ? [withdrawnAtUtc, withdrawnBy]
      : publishedAtUtc
        ? [publishedAtUtc, publishedBy]
        : [createdAtUtc, preparedBy];
  const latest = t('{time} by {person}', { time: records.when(time), person: records.who(person) });
  const { firstPublishedAtUtc, firstPublishedBy } = release;
  if (!firstPublishedAtUtc) return latest;
  const first = { time: records.when(firstPublishedAtUtc), person: records.who(firstPublishedBy) };
  return `${latest} · ${t('First published {time} by {person}', first)}`;
}
</script>

<template>
  <ul class="publication-languages mt-4 grid gap-4">
    <li v-for="{ locale, current, editions } in props.languages" :key="locale" class="border-t border-border pt-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <h3 class="font-semibold">{{ text.language(locale) }}</h3>
          <p class="text-[13px] text-muted-foreground">
            {{ current ? `${t('Published')} · ${t('Revision')} ${current.designRevision}` : t('Not public') }}
          </p>
        </div>
        <Button v-if="current" class="pointer-coarse:min-h-11" as-child variant="outline" tone="neutral" size="sm">
          <RouterLink :to="`/c/${current.slug}?locale=${locale}`">
            {{ t('Open public catalogue') }}<span class="sr-only">: {{ text.language(locale) }}</span>
          </RouterLink>
        </Button>
      </div>
      <ul v-if="editions.length" class="mt-2 grid gap-1 text-[13px]">
        <li v-for="entry in editions" :key="entry.release.id">
          {{ t('Revision') }} {{ entry.release.designRevision }} · {{ t(StateLabels[entry.state]) }} ·
          <span class="text-muted-foreground">{{ describe(entry) }}</span>
        </li>
      </ul>
    </li>
  </ul>
</template>
