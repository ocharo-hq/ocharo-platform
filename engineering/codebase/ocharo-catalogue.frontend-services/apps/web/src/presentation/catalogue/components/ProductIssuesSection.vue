<script setup lang="ts">
import { computed } from 'vue';
import { Trash2 } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { TextAreaInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import { CatalogueLimits } from '../../../domain/catalogue/CatalogueLimits';
import type { ReviewIssue } from '../../../domain/catalogue/CatalogueModels';
import { productReviewFieldLabel } from '../../../domain/catalogue/ProductReviewFields';

interface ProductIssuesSectionProps {
  readonly issues: readonly ReviewIssue[];
}

/** Renders the product's unresolved facts, each open or resolved. */
defineOptions({ name: 'ProductIssuesSection' });
const props = defineProps<ProductIssuesSectionProps>();
const emit = defineEmits<{ update: [issues: ReviewIssue[]] }>();
const { t } = useUiLocale();
const isFull = computed(() => props.issues.length >= CatalogueLimits.Questions);

function add() {
  emit('update', [...props.issues, { id: '', field: 'general', status: 'open', question: '' }]);
}
function write(index: number, fields: Partial<ReviewIssue>) {
  emit(
    'update',
    props.issues.map((issue, at) => (at === index ? { ...issue, ...fields } : issue)),
  );
}
function remove(index: number) {
  emit(
    'update',
    props.issues.filter((_, at) => at !== index),
  );
}
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'issues-heading' }" radius="2xl" padding="xl">
    <div class="flex items-center justify-between">
      <h2 id="issues-heading" class="font-editorial text-2xl">{{ t('Unresolved product facts') }}</h2>
      <Button variant="outline" tone="neutral" :is-disabled="isFull" @click="add">{{ t('Add question') }}</Button>
    </div>
    <p v-if="isFull" role="status" class="mt-1 text-xs text-muted-foreground">
      {{ t('A product holds up to {count} questions.', { count: CatalogueLimits.Questions }) }}
    </p>
    <p class="mt-3 text-sm text-muted-foreground">
      {{ t('Internal fact checks, not customer FAQs. Open questions block publication.') }}
    </p>
    <p v-if="!props.issues.length" class="mt-3 text-sm text-muted-foreground">{{ t('No questions.') }}</p>
    <ul class="mt-4 space-y-3">
      <li v-for="(issue, index) in props.issues" :key="issue.id || index" class="rounded-xl border border-border p-3">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-semibold">{{ t(productReviewFieldLabel(issue.field)) }}</span>
          <Button
            variant="soft"
            :tone="issue.status === 'open' ? 'warning' : 'success'"
            size="xs"
            class="rounded-full"
            @click="write(index, { status: issue.status === 'open' ? 'resolved' : 'open' })"
          >
            {{ issue.status === 'open' ? t('Open') : t('Resolved') }}
          </Button>
          <Button
            variant="ghost"
            tone="neutral"
            shape="square"
            class="ml-auto"
            :aria-label="t('Delete question')"
            @click="remove(index)"
          >
            <Icon :icon="Trash2" :size="14" />
          </Button>
        </div>
        <TextAreaInput
          :model-value="issue.question"
          :maxlength="CatalogueLimits.QuestionLength"
          :rows="2"
          class="mt-2"
          :aria-label="t('Question text')"
          @update:model-value="write(index, { question: $event })"
        />
      </li>
    </ul>
  </Card>
</template>
