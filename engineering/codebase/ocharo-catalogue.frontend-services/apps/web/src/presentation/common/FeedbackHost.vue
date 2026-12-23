<script setup lang="ts">
import { onScopeDispose } from 'vue';
import { TriangleAlert } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { FeedbackToastHost } from '@wod-sdk-beta/fe/presentation/feedback';
import { AlertModal, AlertModalContent, ModalTitle, ModalDescription } from '@wod-sdk-beta/fe/presentation/overlays';
import { confirmation, feedbackBus, resolveConfirmation } from '../../application/common/UseFeedback';
import { useUiLocale } from '../../application/shared/UseUiLocale';
const { t } = useUiLocale();
onScopeDispose(() => resolveConfirmation(false));
</script>
<template>
  <FeedbackToastHost :bus="feedbackBus" />
  <AlertModal
    :open="!!confirmation"
    @update:open="
      (value) => {
        if (!value) resolveConfirmation(false);
      }
    "
  >
    <AlertModalContent
      v-if="confirmation"
      :is-blurred="true"
      class="border border-border w-[min(32rem,calc(100vw-2rem))]"
    >
      <Icon :icon="TriangleAlert" :size="32" class="mb-4 text-warning" />
      <ModalTitle class="text-xl font-semibold">{{ t(confirmation.title) }}</ModalTitle>
      <ModalDescription class="mt-3 leading-7 text-muted-foreground">{{ t(confirmation.message) }}</ModalDescription>
      <ul
        v-if="confirmation.items?.length"
        class="mt-3 max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-sm wrap-anywhere"
      >
        <li v-for="item in confirmation.items" :key="item">{{ item }}</li>
      </ul>
      <div class="mt-6 flex justify-end gap-3">
        <Button variant="outline" tone="neutral" class="min-h-11" autofocus @click="resolveConfirmation(false)">
          {{ t('Cancel') }}
        </Button>
        <Button class="min-h-11" @click="resolveConfirmation(true)">
          {{ t(confirmation.confirmLabel) }}
        </Button>
      </div>
    </AlertModalContent>
  </AlertModal>
</template>
