<script setup lang="ts">
import { computed, reactive } from 'vue';
import { ArrowDownToLine, X } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Modal, ModalContent, ModalTitle } from '@wod-sdk-beta/fe/presentation/overlays';
import { useRecordText } from '../../application/common/UseRecordText';
import type { WaitingEdition } from '../../application/design/UseCatalogueRelease';
import type { ReviewedEdition, ReviewedPage } from '../../application/design/UseEditionReview';
import { useEditionText } from '../../application/design/UseEditionText';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import WebEditionView from '../common/WebEditionView.vue';
import ExcludedProductList from './ExcludedProductList.vue';

/** Defines props for the review of one prepared edition. */
interface EditionReviewModalProps {
  readonly edition: WaitingEdition;
  /** Its files, or null while they are read. */
  readonly files: ReviewedEdition | null;
  /** Why this session or this edition cannot be published now; empty when it can. */
  readonly block: string;
  readonly isBusy: boolean;
}

/** Renders a prepared edition exactly as a publish makes it public: its website, its PDF pages and their files. */
defineOptions({ name: 'EditionReviewModal' });
const props = defineProps<EditionReviewModalProps>();
const emit = defineEmits<{ close: []; publish: [] }>();
const { t } = useUiLocale();
const text = useEditionText();
const records = useRecordText();
const release = computed(() => props.edition.release);
/** The pages whose small picture could not be made in time; they show the full one. */
const withoutPreview = reactive(new Set<string>());
const pictureOf = (page: ReviewedPage) => (withoutPreview.has(page.id) ? page.imageUrl : page.previewUrl);
</script>

<template>
  <Modal
    :open="true"
    :can-dismiss-on-escape="!props.isBusy"
    :can-dismiss-on-outside-click="!props.isBusy"
    @update:open="
      (value) => {
        if (!value) emit('close');
      }
    "
  >
    <ModalContent
      :is-blurred="true"
      padding="none"
      class="catalogue-edit-modal edition-review flex max-h-[94dvh] w-[min(80rem,calc(100vw-3rem))] flex-col overflow-hidden bg-card text-foreground"
    >
      <header class="flex shrink-0 items-start justify-between gap-4 border-b border-border p-5 sm:px-6">
        <div class="min-w-0">
          <ModalTitle class="font-editorial text-2xl">
            {{
              t('Revision {revision} in {language}', {
                revision: release.designRevision,
                language: text.language(release.locale),
              })
            }}
          </ModalTitle>
          <p class="mt-1 text-sm text-muted-foreground">
            {{
              t('Prepared {time} by {person}', {
                time: records.when(release.createdAtUtc),
                person: records.who(props.edition.preparedBy),
              })
            }}
          </p>
        </div>
        <Button
          variant="ghost"
          tone="neutral"
          shape="square"
          class="size-11 shrink-0"
          :is-disabled="props.isBusy"
          :aria-label="t('Close')"
          @click="emit('close')"
        >
          <Icon :icon="X" :size="18" />
        </Button>
      </header>
      <!-- A long edition scrolls with the keyboard as well, so its region takes focus. -->
      <div
        class="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6"
        tabindex="0"
        role="region"
        :aria-label="t('Edition files')"
      >
        <div
          v-if="props.edition.outdated"
          class="rounded-xl border border-warning/30 bg-warning-soft px-5 py-3 text-sm text-warning-soft-foreground"
        >
          <p class="font-semibold">{{ t('This edition is outdated and cannot be published.') }}</p>
          <p class="mt-1">{{ props.edition.outdated }} {{ t('Prepare it again to publish it.') }}</p>
          <p v-if="props.files?.changedProducts.length" class="mt-1 wrap-anywhere">
            {{ t('Saved since: {products}', { products: text.list(props.files.changedProducts) }) }}
          </p>
        </div>
        <ExcludedProductList
          v-if="props.edition.excluded.length"
          :products="props.edition.excluded"
          :locale="release.locale"
        />
        <ContentSkeleton v-if="!props.files" :cards="2" :label="t('Loading catalogue')" />
        <template v-else>
          <section v-if="props.files.web" class="mt-6 first:mt-0">
            <h3 class="mb-3 font-editorial text-xl">{{ t('Website') }}</h3>
            <WebEditionView class="overflow-hidden rounded-xl" :edition="props.files.web" is-embedded />
          </section>
          <section v-if="props.files.pages.length" class="mt-6 first:mt-0">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 class="font-editorial text-xl">{{ t('PDF pages') }}</h3>
              <Button v-if="props.files.pdfUrl" as-child variant="outline" tone="neutral" class="min-h-11">
                <a :href="props.files.pdfUrl" target="_blank" rel="noopener"
                  ><Icon :icon="ArrowDownToLine" :size="16" />{{ t('Open the whole PDF') }}</a
                >
              </Button>
            </div>
            <ol class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <li v-for="(page, index) in props.files.pages" :key="page.id">
                <img
                  :src="pictureOf(page)"
                  :alt="page.title"
                  :style="{ aspectRatio: `${page.widthMm}/${page.heightMm}` }"
                  loading="lazy"
                  class="w-full border border-border bg-white object-contain"
                  @error="withoutPreview.add(page.id)"
                />
                <a
                  :href="page.pdfUrl"
                  target="_blank"
                  rel="noopener"
                  class="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >{{ index + 1 }} · {{ page.title }}<span class="sr-only"> (PDF)</span></a
                >
              </li>
            </ol>
          </section>
        </template>
      </div>
      <footer class="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border p-5 sm:px-6">
        <p v-if="props.block" class="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">{{ props.block }}</p>
        <Button v-else class="min-h-11" :is-disabled="!props.files" :is-loading="props.isBusy" @click="emit('publish')">
          {{ t('Publish this edition') }}
        </Button>
      </footer>
    </ModalContent>
  </Modal>
</template>
