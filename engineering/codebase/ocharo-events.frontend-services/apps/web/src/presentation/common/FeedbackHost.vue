<script setup lang="ts">
import { onScopeDispose } from 'vue';
import { TriangleAlert } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { FeedbackToastHost } from '@wod-sdk-beta/fe/presentation/feedback';
import { AlertModal, AlertModalContent, ModalDescription, ModalTitle } from '@wod-sdk-beta/fe/presentation/overlays';
import { confirmation, feedbackBus, resolveConfirmation, toastScope } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

/** Mounts the app's toast host and the one confirmation dialog `requestConfirmation` opens. */
defineOptions({ name: 'FeedbackHost' });
const { t } = useUiLocale();
onScopeDispose(() => resolveConfirmation(false));
</script>

<template>
  <!-- A reset alone leaves the last words in the host's screen-reader region. -->
  <FeedbackToastHost :key="toastScope" :bus="feedbackBus" />
  <AlertModal
    :open="!!confirmation"
    @update:open="
      (value: boolean) => {
        if (!value) resolveConfirmation(false);
      }
    "
  >
    <AlertModalContent v-if="confirmation" :is-blurred="true" class="w-[min(32rem,calc(100vw-2rem))]">
      <Icon :icon="TriangleAlert" :size="32" class="mb-4 text-warning" />
      <ModalTitle class="text-xl font-semibold">{{ t(confirmation.title) }}</ModalTitle>
      <ModalDescription class="mt-3 leading-7 text-muted-foreground">{{ t(confirmation.message) }}</ModalDescription>
      <div class="mt-6 flex justify-end gap-3">
        <Button variant="outline" autofocus @click="resolveConfirmation(false)">{{ t('Cancel') }}</Button>
        <Button @click="resolveConfirmation(true)">{{ t(confirmation.confirmLabel) }}</Button>
      </div>
    </AlertModalContent>
  </AlertModal>
</template>
