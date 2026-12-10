<script setup lang="ts">
import { Download } from 'lucide-vue-next';
import { Button } from '@wow-two-beta/fe/presentation/actions';
import { Tooltip } from '@wow-two-beta/fe/presentation/overlays';

import { useUiLocale } from '@/application/shared/UseUiLocale';

defineProps<{ pending: boolean }>();
const emit = defineEmits<{ download: [] }>();
const { t } = useUiLocale();
</script>

<template>
  <Tooltip>
    <Button
      variant="ghost"
      shape="circle"
      class="size-10 p-0 phone:size-11"
      :aria-label="t('Download calendar')"
      :aria-busy="pending"
      :is-disabled="pending"
      data-test="download-calendar"
      @click="emit('download')"
    >
      <Download :size="18" aria-hidden="true" />
    </Button>
    <template #content>{{ t('Download calendar') }}</template>
  </Tooltip>
</template>
