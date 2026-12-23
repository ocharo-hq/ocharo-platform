<script setup lang="ts">
import { Card, EmptyState } from '@wod-sdk-beta/fe/presentation/display';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

/** The reminder settings' place, which says they are on their way until the reminder system is built. */
defineOptions({ name: 'RemindersPage' });
const { t } = useUiLocale();
</script>

<template>
  <section>
    <h1 class="sr-only">{{ t('Reminders') }}</h1>
    <Card radius="2xl" padding="lg">
      <EmptyState
        class="items-start text-left"
        :title="t('Reminder settings are on their way')"
        :description="
          t('Choose which events remind whom, on which channel and when. This page fills in with the reminder system.')
        "
      />
    </Card>
  </section>
</template>
