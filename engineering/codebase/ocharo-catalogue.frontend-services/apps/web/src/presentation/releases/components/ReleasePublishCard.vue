<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from 'vue';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import { ReleaseChangesExtensions, type ReleaseChanges } from '../../../domain/releases/ProductReleases';
import { useFocusReturn } from '../../common/UseFocusReturn';
import ReleaseChangesView from './ReleaseChangesView.vue';
import ReleaseNoteForm from './ReleaseNoteForm.vue';

/** Defines props for the next publish. */
interface ReleasePublishCardProps {
  /** What it would change, or null while that is not known. */
  readonly changes: ReleaseChanges | null;
  /** Whether this page may publish at all. */
  readonly canPublish: boolean;
  /** Whether the session cannot publish now. */
  readonly isBlocked: boolean;
  readonly isPublishing: boolean;
  /** Whether another write or a read holds the page. */
  readonly isDisabled: boolean;
  /** Publishes with a note and answers whether it happened. */
  readonly publish: (note: string) => Promise<boolean>;
}

/** Renders what a publish would change on the public sites, and publishes it with a note. */
defineOptions({ name: 'ReleasePublishCard' });
const props = defineProps<ReleasePublishCardProps>();
const { t } = useUiLocale();
const heading = useTemplateRef<HTMLHeadingElement>('heading');
const note = shallowRef('');
/** Why the changes wait: a release the system made after an upgrade or a rollback leaves out older edits as well. */
const explanation = computed(() => {
  const live = props.changes?.liveRelease;
  if (!live) return t('Nothing is public now. A publish puts these on the public sites.');
  return live.isMadeBySystem
    ? t(
        'The system made the live release and left out every edit nobody had published. A publish makes these changes on the public sites.',
      )
    : t('Saved since the live release. A publish makes these changes on the public sites.');
});
// A publish takes its own form away.
useFocusReturn(
  () => props.isPublishing,
  () => heading.value,
);
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'release-next-heading' }" radius="2xl" padding="xl">
    <h2
      id="release-next-heading"
      ref="heading"
      tabindex="-1"
      class="rounded font-editorial text-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {{ t('Not public yet') }}
    </h2>
    <p v-if="!props.changes" class="mt-2 max-w-2xl text-sm text-muted-foreground">
      {{ t('What waits to be public could not be read. Refresh the page to see it.') }}
    </p>
    <template v-else-if="props.changes.hasChanges">
      <p class="mt-2 font-semibold">
        {{ t('Changes not public yet: {count}', { count: ReleaseChangesExtensions.count(props.changes) }) }}
      </p>
      <p class="mt-1 max-w-2xl text-sm text-muted-foreground">{{ explanation }}</p>
      <ReleaseChangesView class="mt-5" :changes="props.changes" />
      <ReleaseNoteForm
        v-if="props.canPublish"
        v-model="note"
        class="mt-6"
        :label="t('What is this publish for?')"
        :submit-label="t('Publish products')"
        :is-sending="props.isPublishing"
        :is-disabled="props.isDisabled"
        :is-blocked="props.isBlocked"
        :send="props.publish"
      />
    </template>
    <p v-else class="mt-2 max-w-2xl text-sm text-muted-foreground">
      {{
        props.changes.liveRelease
          ? t('The public sites show everything that is saved.')
          : t('No product can be public yet. Activate one with a confirmed name and an image first.')
      }}
    </p>
  </Card>
</template>
