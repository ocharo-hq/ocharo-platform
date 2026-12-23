<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import type { CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { useRecordText } from '../../application/common/UseRecordText';
import { useDesignAccess } from '../../application/design/UseDesignAccess';
import { useEditionText } from '../../application/design/UseEditionText';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { useFocusReturn } from '../common/UseFocusReturn';
import EditionReviewModal from './EditionReviewModal.vue';
import ExcludedProductList from './ExcludedProductList.vue';
import LanguageEditionsList from './LanguageEditionsList.vue';
import WaitingEditionsList from './WaitingEditionsList.vue';

/** Defines props for a catalogue's publication and history. */
interface CataloguePublicationCardProps {
  readonly editor: CatalogueDocumentControls;
}

/** Renders what is public in each language, the release commands, and the saved revisions and editions. */
defineOptions({ name: 'CataloguePublicationCard' });
const props = defineProps<CataloguePublicationCardProps>();
const { t } = useUiLocale();
const { editBlock, approveBlock } = useDesignAccess();
const text = useEditionText();
const records = useRecordText();
/** The languages readers can open the catalogue in. */
const published = computed(() => props.editor.languages.value.filter(({ current }) => current));
/** How many prepared editions a publish would still accept. */
const publishable = computed(() => props.editor.waiting.value.filter(({ outdated }) => !outdated).length);
const status = computed(() => {
  if (!props.editor.releasesLoaded.value) return '';
  if (!published.value.length) return t('Not public');
  const editions = published.value.map(({ locale, current }) =>
    t('{language} (revision {revision})', {
      language: text.language(locale),
      revision: current?.designRevision ?? 0,
    }),
  );
  return `${t('Published')}: ${editions.join(', ')}`;
});
/** Why a release cannot be prepared, published or withdrawn now; empty when it can. */
const prepareBlock = computed(
  () => editBlock.value || (props.editor.dirty.value ? t('Save your changes before preparing a release.') : ''),
);
const publishBlock = computed(() => {
  if (approveBlock.value) return approveBlock.value;
  if (props.editor.prepared.value) return '';
  return props.editor.dirty.value && publishable.value
    ? t('Undo your unsaved changes to publish what is prepared, or save and prepare it again.')
    : t('Prepare a release before publishing.');
});
const reviewed = computed(() => props.editor.review.edition.value);
/** Why the edition under review cannot be published here; its own notice already says why an outdated one cannot. */
const reviewBlock = computed(() => {
  if (approveBlock.value) return approveBlock.value;
  return reviewed.value?.outdated ? t('Prepare it again to publish it.') : '';
});
const withdrawBlock = computed(() => {
  if (approveBlock.value) return approveBlock.value;
  if (props.editor.dirty.value) return t('Save your changes before withdrawing the catalogue.');
  return props.editor.releasesLoaded.value && !published.value.length ? t('No edition is public.') : '';
});

const summary = useTemplateRef<HTMLElement>('summary');
// A publish takes the edition under review off the list, and the button that opened it goes with it.
useFocusReturn(
  () => props.editor.busy.value,
  () => summary.value,
);
/** Whether the open card still waits for its saved revisions; a saved catalogue always has one. */
const isWaiting = shallowRef(false);
/** Reads the saved revisions the first time the card opens; the designer drops a command given while another runs. */
function open(event: Event): void {
  isWaiting.value = (event.target as HTMLDetailsElement).open && !props.editor.revisions.value.length;
}
watch(
  () => isWaiting.value && !props.editor.busy.value,
  (isDue) => {
    if (!isDue) return;
    isWaiting.value = false;
    void props.editor.history();
  },
);
</script>

<template>
  <Card radius="2xl" padding="xl" class="publication my-4">
    <details @toggle="open">
      <summary ref="summary" class="cursor-pointer font-semibold pointer-coarse:py-2.5">
        {{ t('Publication and saved history') }}
        <span v-if="status" class="publication-status font-normal text-muted-foreground">· {{ status }}</span>
        <span v-if="publishable" class="publication-publishable font-normal text-muted-foreground">{{
          ` · ${t('Waiting to be published: {count}', { count: publishable })}`
        }}</span>
      </summary>
      <p class="my-4 max-w-[800px] text-[13px] text-muted-foreground">
        {{
          t(
            'Changes affect the working catalogue. Published editions change only after explicit preparation and publication.',
          )
        }}
      </p>
      <div class="flex flex-wrap items-center gap-2 pointer-coarse:gap-3">
        <Button
          class="pointer-coarse:min-h-11"
          variant="outline"
          tone="neutral"
          :is-disabled="props.editor.busy.value"
          :is-unavailable="!!prepareBlock"
          :unavailable-label="prepareBlock"
          @click="props.editor.prepare"
        >
          {{ t('Prepare release') }}
        </Button>
        <Button
          class="pointer-coarse:min-h-11"
          :is-disabled="props.editor.busy.value"
          :is-unavailable="!!publishBlock"
          :unavailable-label="publishBlock"
          @click="props.editor.publish()"
        >
          {{ t('Publish catalogue') }}
        </Button>
        <Button
          class="pointer-coarse:min-h-11"
          variant="outline"
          tone="neutral"
          :is-disabled="props.editor.busy.value"
          :is-unavailable="!!withdrawBlock"
          :unavailable-label="withdrawBlock"
          @click="props.editor.withdraw"
        >
          {{ t('Withdraw catalogue') }}
        </Button>
        <Button
          class="pointer-coarse:min-h-11"
          variant="outline"
          tone="neutral"
          :is-disabled="props.editor.busy.value"
          @click="props.editor.history"
        >
          {{ t('Load saved history') }}
        </Button>
      </div>
      <template v-if="props.editor.prepared.value">
        <p class="mt-4 text-sm">
          {{
            t('Ready to publish: revision {revision} in {language}.', {
              revision: props.editor.prepared.value.designRevision,
              language: text.language(props.editor.prepared.value.locale),
            })
          }}
        </p>
        <ExcludedProductList
          v-if="props.editor.excluded.value.length"
          :products="props.editor.excluded.value"
          :locale="props.editor.prepared.value.locale"
        />
      </template>
      <WaitingEditionsList
        v-if="props.editor.waiting.value.length"
        :editions="props.editor.waiting.value"
        :is-disabled="props.editor.busy.value"
        @review="props.editor.review.open"
      />
      <LanguageEditionsList v-if="props.editor.languages.value.length" :languages="props.editor.languages.value" />
      <ol v-if="props.editor.revisions.value.length" class="mt-4">
        <li
          v-for="revision in props.editor.revisions.value"
          :key="revision.revision"
          class="flex flex-wrap items-center justify-between gap-x-3 border-t border-border py-2"
        >
          <span class="min-w-0 flex-1 basis-60 wrap-anywhere"
            >{{ t('Revision') }} {{ revision.revision }} · {{ revision.title }}
            <span class="block text-[13px] text-muted-foreground">
              {{
                t('Saved {time} by {person}', {
                  time: records.when(revision.savedAtUtc),
                  person: records.who(revision.savedBy),
                })
              }}
            </span>
          </span>
          <Button
            class="pointer-coarse:min-h-11"
            variant="ghost"
            tone="neutral"
            size="sm"
            :is-disabled="!!editBlock || props.editor.busy.value"
            @click="props.editor.restore(revision.revision)"
          >
            {{ t('Restore revision') }}
          </Button>
        </li>
      </ol>
    </details>
    <div v-if="props.editor.releasesFailure.value" class="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <p role="alert" class="min-w-0 flex-1 basis-60">
        {{ t('Could not read which editions are public.') }} {{ props.editor.releasesFailure.value }}
      </p>
      <Button
        class="pointer-coarse:min-h-11"
        variant="outline"
        tone="neutral"
        size="sm"
        @click="props.editor.readReleases"
      >
        {{ t('Retry') }}
      </Button>
    </div>
    <EditionReviewModal
      v-if="reviewed"
      :edition="reviewed"
      :files="props.editor.review.files.value"
      :block="reviewBlock"
      :is-busy="props.editor.busy.value"
      @close="props.editor.review.close"
      @publish="props.editor.publish(reviewed.release.id)"
    />
  </Card>
</template>
