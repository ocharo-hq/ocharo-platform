<script setup lang="ts">
import { computed, watch } from 'vue';
import { RouterLink } from 'vue-router';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

import { InertPill } from '@wod-sdk-beta/fe/presentation/display';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';

const { t } = useUiLocale();

/** Lists the signed-in person's organization; organizations and members are managed in Ocharo Identity. */
defineOptions({ name: 'OrganizationPage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls; catalogueEntry?: boolean }>();
const organizationPath = (id: string) => `/organizations/${id}${props.catalogueEntry ? '/catalogue' : ''}`;
/** The person's only organization; there is nothing to choose then. */
const sole = computed(() => {
  const list = props.workspace.organizations.value;
  return list?.length === 1 ? list[0]! : null;
});

watch(
  sole,
  (organization) => {
    if (!organization) return;
    const path = organizationPath(organization.id);
    // The chooser leaves history first, so Back does not land on it and be sent forward again.
    window.history.replaceState(window.history.state, '', path);
    void props.access.navigate(path);
  },
  { immediate: true },
);
</script>

<template>
  <p v-if="sole" role="status" class="query-label">{{ t('Opening {name}…', { name: sole.name }) }}</p>
  <div v-else class="grid gap-8">
    <section aria-labelledby="organizations-title">
      <p class="eyebrow">{{ t('Your memberships') }}</p>
      <h1 id="organizations-title" class="page-title">
        {{ t(catalogueEntry ? 'Choose your catalogue workspace' : 'Choose a workspace') }}
      </h1>
      <p class="mb-7 text-muted-foreground">
        {{
          t(
            catalogueEntry
              ? 'Open the catalogue designer for one of your organizations.'
              : 'Each organization keeps its own brands, media, and content.',
          )
        }}
      </p>
      <div class="space-y-3">
        <RouterLink
          v-for="org in workspace.organizations.value"
          :key="org.id"
          class="workspace-card flex w-full items-center justify-between gap-4 p-5 text-left"
          :to="organizationPath(org.id)"
        >
          <span
            ><b class="block">{{ org.name }}</b
            ><span class="text-sm text-muted-foreground">{{ org.slug }}</span></span
          ><InertPill variant="outline">{{ t(org.role) }}</InertPill>
        </RouterLink>
        <p v-if="!workspace.organizations.value?.length" class="empty-state">
          {{ t('Your account has no organization yet. Ask an Ocharo owner or admin for an invite.') }}
        </p>
      </div>
    </section>
  </div>
</template>
