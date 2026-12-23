<script setup lang="ts">
import { DigestsPanel } from '@wod-sdk-beta/fe-events/admin';
import { DigestChannelConstants } from '@wod-sdk-beta/fe-events/contracts';

import { useTelegramDelivery } from '@/application/delivery/UseTelegramDelivery';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

/** The organization's Telegram delivery for its admins: WoD Events' digest editor with Ocharo's defaults. */
defineOptions({ name: 'TelegramDeliveryPage' });
const props = defineProps<{ organizationId: string; subject: string | null }>();
const { t, uiLocale } = useUiLocale();
const { client, catalog, defaults, workflow, linkTemplate } = useTelegramDelivery(props.organizationId);
const channels = [DigestChannelConstants.telegram];
</script>

<template>
  <section class="space-y-6">
    <header class="space-y-2">
      <h1 class="sr-only">{{ t('Telegram delivery') }}</h1>
      <p class="max-w-2xl text-muted-foreground">
        {{
          t(
            "Ocharo's events go out through the Ocharo Telegram bot to the people named here, on the schedule set here. Each event links to its page in Events.",
          )
        }}
      </p>
      <p class="max-w-2xl text-sm text-muted-foreground" data-test="recipients-hint">
        {{
          t(
            'Recipients default to every member of the organization; a member who has not linked Telegram shows as not linked in the run history.',
          )
        }}
      </p>
      <p v-if="subject" class="break-all text-sm text-muted-foreground" data-test="own-subject">
        {{ t('Your account id: {id}', { id: subject }) }}
      </p>
    </header>
    <DigestsPanel
      class="pointer-coarse:[&_[data-test='digest-item']]:min-h-11 pointer-coarse:[&_label:has([type='checkbox'])]:min-h-11"
      :client="client"
      :catalog="catalog"
      :locale="uiLocale"
      :defaults="defaults"
      :channels="channels"
      :link-template="linkTemplate"
      :workflow="workflow"
    />
  </section>
</template>
