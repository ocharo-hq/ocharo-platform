<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import type { CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { RecoveryCondition } from '../../application/design/UseDraftRecovery';
import { useUiLocale } from '../../application/shared/UseUiLocale';

/** Defines props for the notices about a catalogue's draft. */
interface DraftNoticeGroupProps {
  readonly editor: CatalogueDocumentControls;
}

/** Renders what the draft waits for: a save conflict, a recovery copy to decide on, and the running action. */
defineOptions({ name: 'DraftNoticeGroup' });
/** What each kind of recovery copy says of itself. @internal */
const RecoveryLabels: Readonly<Record<RecoveryCondition, string>> = {
  [RecoveryCondition.Intact]: 'Unsaved changes from this browser tab are available.',
  [RecoveryCondition.Repairable]:
    'Unsaved changes from this browser tab hold values that cannot be used. Restoring corrects them.',
  [RecoveryCondition.Unreadable]: 'Unsaved changes from this browser tab cannot be opened. Download them to keep them.',
};
const props = defineProps<DraftNoticeGroupProps>();
const { t } = useUiLocale();
const { canEdit: sessionCanEdit } = useIdentitySession();
const recoveryCopy = computed(() => {
  const offer = props.editor.recovery.value;
  if (!offer) return '';
  return offer.condition === RecoveryCondition.Intact && props.editor.recoveryOutdated.value
    ? t('Unsaved changes from this browser tab started from revision {base}, before the latest save.', {
        base: offer.baseRevision ?? 0,
      })
    : t(RecoveryLabels[offer.condition]);
});
</script>

<template>
  <Card
    v-if="props.editor.conflict.value"
    v-bind="{ role: 'alert' }"
    radius="2xl"
    padding="xl"
    class="mb-4 flex flex-wrap items-center gap-3"
  >
    <p>
      {{
        t('This catalogue was saved elsewhere after revision {revision}. Your changes are still here.', {
          revision: props.editor.conflict.value.revision,
        })
      }}
    </p>
    <Button variant="outline" tone="neutral" :is-disabled="props.editor.busy.value" @click="props.editor.reloadTheirs">
      {{ t('Reload theirs') }}
    </Button>
    <Button :is-disabled="!sessionCanEdit || props.editor.busy.value" @click="props.editor.keepMine">
      {{ t('Keep mine on the latest') }}
    </Button>
  </Card>
  <Card v-if="props.editor.recovery.value" radius="2xl" padding="xl" class="mb-4 flex flex-wrap items-center gap-3">
    <p>{{ recoveryCopy }}</p>
    <Button
      v-if="props.editor.recovery.value.snapshot"
      variant="outline"
      tone="neutral"
      :is-disabled="props.editor.busy.value"
      @click="props.editor.restoreRecovery"
    >
      {{ t('Restore recovery copy') }}
    </Button>
    <Button variant="outline" tone="neutral" @click="props.editor.downloadRecovery">{{ t('Download copy') }}</Button>
    <Button variant="ghost" tone="neutral" @click="props.editor.dismissRecovery">{{ t('Dismiss') }}</Button>
  </Card>
  <!-- The status stays in the page while it is empty, so a screen reader hears its next text. -->
  <div class="flex flex-wrap items-center gap-2">
    <p role="status" class="text-sm whitespace-pre-line not-empty:py-2.5">{{ props.editor.notice.value }}</p>
    <Button
      v-if="props.editor.cancellable.value"
      variant="outline"
      tone="neutral"
      size="sm"
      @click="props.editor.cancel"
    >
      {{ t('Cancel') }}
    </Button>
  </div>
</template>
