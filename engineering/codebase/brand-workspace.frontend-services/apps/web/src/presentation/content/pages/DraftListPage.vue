<script setup lang="ts">
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { DeskDateFormat, formatDeskDate } from '@/domain/common/DeskDates';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { RouterLink } from 'vue-router';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';

const { t, uiLocale } = useUiLocale();

/** Lists real saved draft heads, without fabricated activity or publishing metrics. */
defineOptions({ name: 'DraftListPage' });
defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
</script>

<template>
  <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 class="sr-only">{{ t('Content') }}</h1>
      <p class="text-muted-foreground">{{ t('Draft, review, and prepare an approved package for manual sharing.') }}</p>
    </div>
    <Button v-if="workspace.canEdit.value && workspace.brands.value?.length" as-child
      ><RouterLink :to="`/organizations/${workspace.organization.value!.id}/drafts/new`">{{
        t('New draft')
      }}</RouterLink></Button
    >
  </div>
  <div v-if="!workspace.brands.value?.length" class="workspace-card mb-6 p-6">
    <h2 class="font-semibold">{{ t('Start with a brand') }}</h2>
    <p class="mt-2 text-sm text-muted-foreground">
      {{ t('A draft belongs to a brand. An organization owner can create the first one.') }}
    </p>
    <Button as-child variant="outline" class="mt-4"
      ><RouterLink :to="`/organizations/${workspace.organization.value!.id}/brands`">{{
        t('Open brands')
      }}</RouterLink></Button
    >
  </div>
  <section :aria-label="t('Saved drafts')" class="space-y-3">
    <RouterLink
      v-for="draft in workspace.drafts.value"
      :key="draft.id"
      class="workspace-card flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left sm:p-6"
      :to="`/organizations/${workspace.organization.value!.id}/drafts/${draft.id}`"
    >
      <span class="min-w-0"
        ><b class="block break-words">{{ draft.title }}</b
        ><span class="mt-2 block text-sm text-muted-foreground"
          >{{ workspace.brands.value?.find((brand) => brand.id === draft.brandId)?.name }} {{ t('· Revision') }}
          {{ draft.revision }}</span
        ></span
      >
      <span class="flex flex-wrap items-center gap-3"
        ><InertPill
          :variant="draft.status === 'approved' ? 'success' : draft.status === 'in-review' ? 'warning' : 'neutral'"
          >{{
            t(draft.status === 'in-review' ? 'In review' : draft.status === 'approved' ? 'Approved' : 'Draft')
          }}</InertPill
        ><time class="text-xs text-muted-foreground" :datetime="draft.updatedAtUtc">{{
          formatDeskDate(draft.updatedAtUtc, uiLocale, DeskDateFormat.Date)
        }}</time></span
      >
    </RouterLink>
    <p v-if="!workspace.drafts.value?.length" class="empty-state">
      {{ t('No drafts yet. Start with one real piece of content.') }}
    </p>
  </section>
</template>
