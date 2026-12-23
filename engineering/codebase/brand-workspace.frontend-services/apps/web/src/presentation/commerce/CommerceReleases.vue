<script setup lang="ts">
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput } from '@wod-sdk-beta/fe/presentation/forms';

import type { CommerceDraftControls } from '@/application/common/hooks/UseCommerceDraft';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { formatDeskDate } from '@/domain/common/DeskDates';
import type { CommerceRelease } from '@/domain/common/models/Commerce';

const { t, uiLocale } = useUiLocale();

/** Publishes the saved draft as a release, lists every release, and withdraws one or makes it live again. */
defineOptions({ name: 'CommerceReleases' });
const props = defineProps<{ commerce: CommerceDraftControls; workspace: WorkspaceControls }>();
/** Why the operator publishes or withdraws; the page keeps it while other sections are open. */
const note = defineModel<string>('note', { required: true });
const { snapshot, saved, blocked, dirty, releases } = props.commerce;

function stateOf(release: CommerceRelease): string {
  if (release.withdrawnAt) return 'Withdrawn';
  return release.isLive ? 'Live' : 'Published';
}

async function publish(): Promise<void> {
  if (await props.commerce.publish(note.value)) note.value = '';
}
async function withdraw(release: CommerceRelease): Promise<void> {
  if (await props.commerce.withdraw(release, note.value)) note.value = '';
}
</script>

<template>
  <section class="space-y-5">
    <div class="workspace-card space-y-4 p-4 sm:p-6">
      <h2 class="text-xl font-semibold">{{ t('Publish a reviewed version') }}</h2>
      <p class="text-sm text-muted-foreground">
        {{
          t(
            'Only active products with approved language copy and resolved questions appear. Draft prices, source notes, exact stock and unapproved images remain private.',
          )
        }}
      </p>
      <p v-if="dirty" class="text-sm">{{ t('Save your changes before publication.') }}</p>
      <template v-if="workspace.canApprove.value">
        <Field :label="t('Release or withdrawal note')">
          <TextAreaInput v-model="note" :rows="2" :maxlength="1000" />
        </Field>
        <Button :is-disabled="blocked || dirty || !saved || !note.trim()" @click="publish">{{
          t('Publish catalogue')
        }}</Button>
      </template>
      <p v-else class="text-sm text-muted-foreground">
        {{ t('An organization owner can publish or withdraw a release.') }}
      </p>
    </div>
    <article
      v-for="release in releases"
      :key="release.id"
      class="workspace-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"
    >
      <div class="min-w-0">
        <h3 class="font-semibold">{{ t('Release') }} {{ release.revision }} · {{ t(stateOf(release)) }}</h3>
        <p class="break-words text-sm">{{ release.note }}</p>
        <p class="text-xs text-muted-foreground">
          {{ formatDeskDate(release.publishedAt, uiLocale) }} {{ t('· Draft') }} {{ release.sourceRevision }}
        </p>
        <a
          v-if="!release.withdrawnAt"
          :href="`/api/public/v1/brands/${snapshot!.slug}/catalogue?locale=en&release=${release.id}`"
          target="_blank"
          rel="noopener noreferrer"
          class="text-sm underline"
          >{{ t('View published catalogue data') }}</a
        >
      </div>
      <div v-if="workspace.canApprove.value && !release.withdrawnAt" class="flex flex-wrap gap-2">
        <Button
          v-if="!release.isLive"
          variant="ghost"
          size="sm"
          :is-disabled="blocked"
          @click="commerce.activate(release)"
          >{{ t('Make live again') }}</Button
        ><Button
          variant="outline"
          size="sm"
          :is-disabled="blocked || dirty || !note.trim()"
          @click="withdraw(release)"
          >{{ t('Withdraw with note') }}</Button
        >
      </div>
    </article>
  </section>
</template>
