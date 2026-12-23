<script setup lang="ts">
import { onScopeDispose } from 'vue';
import { TriangleAlert } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { FeedbackToastHost } from '@wod-sdk-beta/fe/presentation/feedback';
import { AlertModal, AlertModalContent, ModalTitle, ModalDescription } from '@wod-sdk-beta/fe/presentation/overlays';
import { confirmation, feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
const { t } = useUiLocale();
/** @internal How many entries of a question's list show before the rest is only counted. */
const ShownListItems = 6;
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
    <AlertModalContent v-if="confirmation" :is-blurred="true" class="w-[min(32rem,calc(100vw-2rem))]">
      <Icon :icon="TriangleAlert" :size="32" class="mb-4 text-warning" />
      <ModalTitle class="text-xl font-semibold">{{ t(confirmation.title) }}</ModalTitle>
      <ModalDescription class="mt-3 leading-7 text-muted-foreground">{{ t(confirmation.message) }}</ModalDescription>
      <section v-for="list in confirmation.lists" :key="list.label" class="mt-4 text-sm leading-6" data-question-list>
        <h3 class="font-semibold">{{ list.label }}</h3>
        <ul class="mt-1 list-disc space-y-1 pl-5">
          <li v-for="(item, index) in list.items.slice(0, ShownListItems)" :key="index" class="break-words">
            {{ item }}
          </li>
        </ul>
        <p v-if="list.items.length > ShownListItems" class="mt-1 pl-5 text-muted-foreground">
          {{ t('and {count} more', { count: list.items.length - ShownListItems }) }}
        </p>
      </section>
      <div class="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="outline" autofocus @click="resolveConfirmation(false)">{{
          t(confirmation.cancelLabel)
        }}</Button>
        <Button v-if="confirmation.alternativeLabel" variant="outline" @click="resolveConfirmation('alternative')">{{
          t(confirmation.alternativeLabel)
        }}</Button>
        <Button @click="resolveConfirmation(true)">{{ t(confirmation.confirmLabel) }}</Button>
      </div>
    </AlertModalContent>
  </AlertModal>
</template>
