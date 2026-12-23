<script setup lang="ts">
import { onScopeDispose, watch } from 'vue';
import { TriangleAlert } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { FeedbackToastHost } from '@wod-sdk-beta/fe/presentation/feedback';
import {
  AlertModal,
  AlertModalContent,
  ModalBody,
  ModalDescription,
  ModalTitle,
} from '@wod-sdk-beta/fe/presentation/overlays';
import {
  confirmation,
  feedbackBus,
  resolveConfirmation,
  type ConfirmationAnswer,
} from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
const { t } = useUiLocale();
/** @internal How many entries of a question's list show before the rest is only counted. */
const ShownListItems = 6;
/** @internal How long a question asked again takes no answer: a double press ends within it. */
const RepeatPressMs = 500;
/** @internal When the open question appeared. */
let openedAt = 0;
watch(confirmation, () => (openedAt = performance.now()), { flush: 'sync' });
/** Answers the open question; every answer counts, as its buttons pass under the finger while the panel slides in. */
function answer(value: ConfirmationAnswer): void {
  if (confirmation.value?.isAskedAgain && performance.now() - openedAt < RepeatPressMs) return;
  resolveConfirmation(value);
}
onScopeDispose(() => resolveConfirmation(false));
</script>
<template>
  <FeedbackToastHost :bus="feedbackBus" />
  <AlertModal
    :open="!!confirmation"
    @update:open="
      (value) => {
        if (!value) answer(false);
      }
    "
  >
    <AlertModalContent v-if="confirmation" :is-blurred="true" class="w-[min(32rem,calc(100vw-2rem))]">
      <Icon :icon="TriangleAlert" :size="32" class="mb-4 text-warning" />
      <ModalTitle class="text-xl font-semibold">{{ t(confirmation.title) }}</ModalTitle>
      <ModalDescription class="mt-3 leading-7 text-muted-foreground">{{ t(confirmation.message) }}</ModalDescription>
      <ModalBody v-if="confirmation.lists.length" data-question-body>
        <section v-for="list in confirmation.lists" :key="list.label" class="mt-4 leading-6" data-question-list>
          <h3 class="font-semibold">{{ list.label }}</h3>
          <ul class="mt-1 list-disc space-y-1 pl-5">
            <li
              v-for="(item, index) in list.isWhole ? list.items : list.items.slice(0, ShownListItems)"
              :key="index"
              class="break-words"
            >
              {{ item }}
            </li>
          </ul>
          <p v-if="!list.isWhole && list.items.length > ShownListItems" class="mt-1 pl-5 text-muted-foreground">
            {{ t('and {count} more', { count: list.items.length - ShownListItems }) }}
          </p>
        </section>
      </ModalBody>
      <div class="mt-6 flex shrink-0 flex-wrap justify-end gap-3">
        <Button variant="outline" autofocus @click="answer(false)">{{ t(confirmation.cancelLabel) }}</Button>
        <Button v-if="confirmation.alternativeLabel" variant="outline" @click="answer('alternative')">{{
          t(confirmation.alternativeLabel)
        }}</Button>
        <Button @click="answer(true)">{{ t(confirmation.confirmLabel) }}</Button>
      </div>
    </AlertModalContent>
  </AlertModal>
</template>
