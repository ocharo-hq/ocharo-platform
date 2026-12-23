<script setup lang="ts">
import { notifyError } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { onScopeDispose, watch } from 'vue';

import { useAppForm } from '@wod-sdk-beta/fe/forms-engine/house';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';

const { t } = useUiLocale();

/** Creates brand configuration without implying any scheduling capability. */
defineOptions({ name: 'BrandsPage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
const form = useAppForm(() => ({
  defaultValues: { name: '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' },
  isDisabled: props.access.busy.value,
  onSubmit: async (values, { signal }) => {
    const result = await props.workspace.createBrand(values, signal);
    if (result.ok) form.reset();
    if (!result.ok && result.failure.code !== 'cancelled') notifyError(failureMessage(result.failure));
    return result;
  },
}));
watch(
  () => form.state.isDirty,
  (dirty) => {
    props.access.setDirty(dirty);
  },
);
onScopeDispose(() => {
  props.access.setDirty(false);
});
</script>

<template>
  <h1 class="sr-only">{{ t('Brands') }}</h1>
  <div class="grid gap-8 lg:grid-cols-2">
    <section :aria-label="t('Existing brands')" class="space-y-3">
      <div v-for="brand in workspace.brands.value" :key="brand.id" class="workspace-card p-5">
        <h2 class="font-semibold">{{ brand.name }}</h2>
        <p class="mt-2 text-sm text-muted-foreground">{{ brand.timeZone }}</p>
      </div>
      <p v-if="!workspace.brands.value?.length" class="empty-state">
        {{ t('No brands yet. An owner can create the first brand.') }}
      </p>
    </section>
    <form
      v-if="workspace.canApprove.value"
      class="workspace-card h-fit space-y-5 p-6"
      @submit.prevent="form.handleSubmit($event)"
    >
      <h2 class="text-xl font-semibold">{{ t('Create a brand') }}</h2>
      <Field :label="t('Brand name')" is-required :field="form.field('name')" v-slot="{ field: f }">
        <TextInput v-model="f.value" is-required :maxlength="120" @blur="f.onBlur" />
      </Field>
      <Field
        :label="t('Time zone')"
        :helper="t('For example Asia/Tashkent or UTC.')"
        is-required
        :field="form.field('timeZone')"
        v-slot="{ field: f }"
      >
        <TextInput v-model="f.value" is-required :maxlength="100" @blur="f.onBlur" />
      </Field>
      <Button type="submit" :is-loading="form.state.isSubmitting" :is-disabled="access.busy.value">{{
        t('Create brand')
      }}</Button>
    </form>
  </div>
</template>
