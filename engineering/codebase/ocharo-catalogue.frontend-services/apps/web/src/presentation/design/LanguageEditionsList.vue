<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import {
  EditionState,
  type EditionEntry,
  type LanguageEditions,
} from '../../application/design/ReleaseSummaryExtensions';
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

/** Resolves when an edition reached its state; a replaced one keeps the time it was published. */
function timeOf({ release, state }: EditionEntry): string {
  if (state === EditionState.Prepared) return release.createdAtUtc;
  if (state === EditionState.Withdrawn && release.withdrawnAtUtc) return release.withdrawnAtUtc;
  return release.publishedAtUtc ?? release.createdAtUtc;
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
          <span class="text-muted-foreground">{{ text.time(timeOf(entry)) }}</span>
        </li>
      </ul>
    </li>
  </ul>
</template>
