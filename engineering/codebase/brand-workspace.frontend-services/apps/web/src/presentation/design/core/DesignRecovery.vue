<script setup lang="ts">
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { formatDeskDate } from '@/domain/common/DeskDates';
import type { DesignRecoveryControls } from '@/application/design/hooks/UseDesignRecovery';

const { t, uiLocale } = useUiLocale();

defineOptions({ name: 'DesignRecovery' });
defineProps<{ recovery: DesignRecoveryControls; disabled: boolean }>();
</script>

<template>
  <section v-if="recovery.supported.value" class="design-paper design-recovery" :aria-label="t('Tab design recovery')">
    <div>
      <b>{{ t('Keep unsaved changes in this tab') }}</b>
      <p>
        {{
          t(
            'Optional recovery through reload and re-sign-in, for this account in this tab. Save before closing the tab.',
          )
        }}
      </p>
    </div>
    <p role="status">{{ t(recovery.status.value) }}</p>
    <div v-for="version in recovery.offered.value" :key="version.token" class="recovery-candidate">
      <b>{{ version.title || t('Untitled design') }}</b>
      <span :id="`recovery-${version.token}`"
        >{{ formatDeskDate(version.savedAt, uiLocale) }} · {{ version.snapshot.pages.length }} {{ t('pages')
        }}<span v-if="version.source"> {{ t('· source revision') }} {{ version.source.revision }}</span></span
      >
      <div class="recovery-actions">
        <button
          type="button"
          class="quiet-button"
          :disabled="disabled"
          :aria-describedby="`recovery-${version.token}`"
          @click="recovery.restore(version.token)"
        >
          {{ t('Restore as new copy') }}</button
        ><button
          type="button"
          class="quiet-button"
          :disabled="disabled"
          :aria-describedby="`recovery-${version.token}`"
          @click="recovery.discard(version.token)"
        >
          {{ t('Discard this copy') }}
        </button>
      </div>
    </div>
    <div class="recovery-actions">
      <button
        v-if="!recovery.enabled.value"
        type="button"
        class="quiet-button"
        :disabled="disabled"
        @click="recovery.enable"
      >
        {{ t('Enable tab recovery') }}</button
      ><button v-else type="button" class="quiet-button" :disabled="disabled" @click="recovery.disable">
        {{ t('Stop keeping new changes') }}</button
      ><button
        v-if="recovery.hasOwn.value"
        type="button"
        class="quiet-button"
        :disabled="disabled"
        @click="recovery.discard()"
      >
        {{ t('Discard tab recovery') }}
      </button>
    </div>
    <p v-if="recovery.error.value" role="alert">{{ t(recovery.error.value) }}</p>
  </section>
</template>

<style scoped>
.design-recovery {
  margin-block: 16px;
  padding: 16px 20px;
  border: 1px solid #dcd6c8;
  border-radius: 10px;
  background: #fbf9f3;
  display: grid;
  gap: 8px;
  font-size: 13px;
  line-height: 1.6;
}
.design-recovery p {
  margin: 0;
}
.design-recovery > div > p {
  color: #6b655b;
  font-size: 12px;
}
.recovery-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.recovery-candidate {
  display: grid;
  gap: 4px;
  border-top: 1px solid #dcd6c8;
  padding-top: 10px;
}
.recovery-candidate span {
  color: #6b655b;
  font-size: 12px;
}
.design-recovery [role='alert'] {
  color: #963e2d;
}
</style>
