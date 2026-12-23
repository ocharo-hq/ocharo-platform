<script setup lang="ts">
import { shallowRef } from 'vue';
import { X } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Modal, ModalContent, ModalTitle } from '@wod-sdk-beta/fe/presentation/overlays';
import { useIdentitySession } from '../../../application/common/UseIdentitySession';
import type { ReleaseReturn } from '../../../application/releases/UseProductReleases';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import ContentSkeleton from '../../common/ContentSkeleton.vue';
import SessionConnection from '../../common/SessionConnection.vue';
import ReleaseChangesView from './ReleaseChangesView.vue';
import ReleaseNoteForm from './ReleaseNoteForm.vue';

/** Defines props for an older release about to be put back. */
interface ReleaseReturnModalProps {
  readonly returning: ReleaseReturn;
  /** Why this session cannot put a release back now; empty when it can. */
  readonly block: string;
  readonly isActivating: boolean;
  /** Whether another write or a read holds the page. */
  readonly isDisabled: boolean;
  /** Puts the release back with a note and answers whether it happened. */
  readonly activate: (note: string) => Promise<boolean>;
}

/** Renders what putting an older release back would change on the public sites, and does it with a note. */
defineOptions({ name: 'ReleaseReturnModal' });
const props = defineProps<ReleaseReturnModalProps>();
const emit = defineEmits<{ close: [] }>();
const { t } = useUiLocale();
const { isAuthenticated } = useIdentitySession();
const note = shallowRef('');
</script>

<template>
  <Modal
    :open="true"
    :can-dismiss-on-escape="!props.isActivating"
    :can-dismiss-on-outside-click="!props.isActivating"
    @update:open="
      (value) => {
        if (!value) emit('close');
      }
    "
  >
    <ModalContent
      :is-blurred="true"
      class="catalogue-edit-modal release-return max-h-[90dvh] w-[min(48rem,calc(100vw-3rem))] overflow-y-auto bg-card text-foreground"
    >
      <div class="flex items-start justify-between gap-4">
        <ModalTitle class="font-editorial text-2xl">
          {{ t('Make release {revision} live again', { revision: props.returning.release.revision }) }}
        </ModalTitle>
        <Button
          variant="ghost"
          tone="neutral"
          shape="square"
          class="size-11 shrink-0"
          :is-disabled="props.isActivating"
          :aria-label="t('Close')"
          @click="emit('close')"
        >
          <Icon :icon="X" :size="18" />
        </Button>
      </div>
      <p class="mt-2 text-sm text-muted-foreground">
        {{ t('The public sites show again what this release showed. The saved products stay as they are.') }}
      </p>
      <SessionConnection v-if="!isAuthenticated" class="mt-4" />
      <ContentSkeleton v-if="!props.returning.changes" class="mt-5" :cards="1" :label="t('Loading releases')" />
      <template v-else-if="props.returning.changes.hasChanges">
        <ReleaseChangesView class="mt-5" :changes="props.returning.changes" />
        <p v-if="props.block" class="release-return-block mt-6 text-sm text-muted-foreground">{{ props.block }}</p>
        <ReleaseNoteForm
          v-model="note"
          class="mt-6"
          :label="t('Why does it come back?')"
          :submit-label="t('Make it live again')"
          :is-sending="props.isActivating"
          :is-disabled="props.isDisabled"
          :is-blocked="!!props.block"
          :send="props.activate"
        />
      </template>
      <p v-else class="mt-5 text-sm">{{ t('The public sites show this already.') }}</p>
    </ModalContent>
  </Modal>
</template>
