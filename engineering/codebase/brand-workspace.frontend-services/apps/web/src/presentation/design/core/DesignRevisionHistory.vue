<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { DesignDocument } from '@/domain/common/models/EditorModels';
import type { DesignRevisionCopy } from '@/domain/common/models/DesignRevisions';
import DesignRevisionPanel from './DesignRevisionPanel.vue';

const { t } = useUiLocale();

defineOptions({ name: 'DesignRevisionHistory' });
const props = defineProps<{
  access: AccessControls;
  organizationId: string;
  document: DesignDocument | null;
  canEdit: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{ restore: [copy: DesignRevisionCopy] }>();
const panelId = useId();
const expanded = ref(false);
const locked = computed(() => !!props.disabled || props.access.busy.value);
watch([() => props.document, () => props.access.invalidated.value], ([document, invalidated]) => {
  if (!document || invalidated) expanded.value = false;
});
</script>

<template>
  <section class="design-paper revision-history" :aria-label="t('Saved design history')">
    <button
      type="button"
      class="history-toggle"
      :aria-expanded="expanded"
      :aria-controls="panelId"
      :disabled="locked || !document"
      @click="expanded = !expanded"
    >
      <span>{{ t('Saved revision history') }}</span
      ><span aria-hidden="true">{{ expanded ? '−' : '+' }}</span>
    </button>
    <p v-if="!document" class="history-hint">{{ t('Save a design to start its revision history.') }}</p>
    <DesignRevisionPanel
      v-else-if="expanded"
      :id="panelId"
      :key="`${organizationId}/${document.id}/${document.revision}`"
      :access="access"
      :document="document"
      :can-edit="canEdit"
      :locked="locked"
      @restore="emit('restore', $event)"
    />
  </section>
</template>

<style scoped>
.revision-history {
  margin-top: 20px;
  border: 1px solid #e3ddd2;
  border-radius: 12px;
  background: #fffdf8;
  min-width: 0;
  overflow: hidden;
}
.history-toggle {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  border: 0;
  background: transparent;
  padding: 18px 20px;
  text-align: left;
  font:
    600 14px/1.5 Arial,
    sans-serif;
  color: #34372b;
  cursor: pointer;
}
.history-toggle:disabled {
  cursor: default;
  opacity: 0.6;
}
.history-hint {
  font-size: 13px;
  line-height: 1.6;
  color: #68675e;
  padding: 0 20px 12px;
  margin: 0;
}
</style>
