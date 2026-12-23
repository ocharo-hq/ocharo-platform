<script setup lang="ts">
import { useId } from 'vue';
import { RouterLink } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { PreflightSeverity, type DesignPreflightIssue } from '../../domain/design/DesignPreflight';
import { DesignerMode } from './DesignerMode';

/** Defines props for the findings of the last page check. */
interface ExportCheckCardProps {
  readonly issues: ReadonlyArray<DesignPreflightIssue>;
  readonly designId: string;
  readonly mode: DesignerMode;
}

/** Renders what the page check found, each finding leading to its page and element. */
defineOptions({ name: 'ExportCheckCard' });
/** Lets a long page and element name wrap on a phone. @internal */
const PlaceClass = 'h-auto max-w-full py-1.5 text-start pointer-coarse:min-h-11';
const props = defineProps<ExportCheckCardProps>();
const emit = defineEmits<{ locate: [issue: DesignPreflightIssue] }>();
const { t } = useUiLocale();
const headingId = useId();

const place = (issue: DesignPreflightIssue) => `${issue.pageTitle} / ${issue.elementLabel}`;
/** The PDF designer opened at a finding: PDF pages are checked and drawn there. */
const address = (issue: DesignPreflightIssue) => ({
  path: `/catalogues/${props.designId}/pdf`,
  query: { page: issue.pageId, element: issue.elementId },
});
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': headingId }" radius="2xl" padding="xl" class="my-4">
    <h2 :id="headingId" class="font-semibold">{{ t('Export check') }}</h2>
    <ul class="mt-2 grid gap-1">
      <li
        v-for="(issue, index) in props.issues"
        :key="`${issue.elementId}:${issue.code}:${index}`"
        class="flex flex-wrap items-center gap-x-2 text-sm"
      >
        <Button
          v-if="props.mode === DesignerMode.Web"
          as-child
          variant="ghost"
          tone="neutral"
          size="sm"
          is-multiline
          :class="PlaceClass"
        >
          <RouterLink :to="address(issue)">{{ place(issue) }}</RouterLink>
        </Button>
        <Button
          v-else
          variant="ghost"
          tone="neutral"
          size="sm"
          is-multiline
          :class="PlaceClass"
          @click="emit('locate', issue)"
        >
          {{ place(issue) }}
        </Button>
        <span>
          {{ issue.severity === PreflightSeverity.Error ? t('Must be fixed') : t('Warning') }}:
          {{ t(issue.message, issue.variables) }}
        </span>
      </li>
    </ul>
  </Card>
</template>
