<script setup lang="ts">
import { Download } from 'lucide-vue-next';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Tooltip } from '@wod-sdk-beta/fe/presentation/overlays';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

/** The calendar file's download button, on the Feed and the Calendar alike. */
defineOptions({ name: 'EventFilterDownload' });
defineProps<{
  /** Whether the events are being read. */
  pending: boolean;
  /** Whether there are no events to write, as when their read failed. */
  unavailable?: boolean;
}>();
const emit = defineEmits<{ download: [] }>();
const { t } = useUiLocale();
</script>

<template>
  <Tooltip>
    <Button
      variant="ghost"
      shape="circle"
      class="size-10 p-0 phone:size-11 pointer-coarse:size-11"
      :aria-label="t('Download calendar')"
      :aria-busy="pending"
      :is-disabled="pending || unavailable"
      data-test="download-calendar"
      @click="emit('download')"
    >
      <Download :size="18" aria-hidden="true" />
    </Button>
    <template #content>{{ t('Download calendar') }}</template>
  </Tooltip>
</template>
