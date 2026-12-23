<script setup lang="ts">
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { SaveOutcome, SourcingControls } from '@/application/sourcing/hooks/UseSourcing';
import { useSourcingForm } from '@/application/sourcing/hooks/UseSourcingForm';
import { optionalText, sourcingLimits, type PersonInput, type SupplierPerson } from '@/domain/sourcing/models/Sourcing';

/** Records a named person behind a supplier's routes. */
defineOptions({ name: 'SourcingPersonForm' });
const props = defineProps<{
  sourcing: SourcingControls;
  dirtyKey: string;
  initial?: SupplierPerson | null | undefined;
  disabled: boolean;
  unavailable?: boolean;
  save: (input: PersonInput, expectedRevision?: number) => Promise<SaveOutcome>;
}>();
const emit = defineEmits<{ cancel: []; reload: [] }>();
const { t } = useUiLocale();
const baseline = () => ({
  name: props.initial?.name ?? '',
  role: props.initial?.role ?? '',
  notes: props.initial?.notes ?? '',
});
const { draft, errors, saving, conflict, submit } = useSourcingForm({
  sourcing: props.sourcing,
  dirtyKey: props.dirtyKey,
  baseline,
  revision: props.initial?.revision,
  disabled: () => props.disabled,
  problems: (value) => {
    const name = value.name.trim();
    return [
      !name || name.length > sourcingLimits.name ? 'Enter a name of up to 160 characters.' : null,
      value.role.trim().length > sourcingLimits.role ? 'Role is limited to 120 characters.' : null,
      value.notes.length > sourcingLimits.notes ? 'Notes are limited to 4000 characters.' : null,
    ].filter((problem): problem is string => problem !== null);
  },
  input: (value): PersonInput => ({
    name: value.name.trim(),
    role: optionalText(value.role),
    notes: value.notes.trim(),
  }),
  save: (input, revision) => props.save(input, revision),
});
</script>

<template>
  <form class="space-y-4" novalidate @submit.prevent="submit">
    <div v-if="unavailable" role="alert" class="sourcing-alert space-y-2">
      <p>{{ t('This item is no longer in this view. Your edits are still here; copy them before closing.') }}</p>
      <Button size="sm" variant="outline" :is-disabled="disabled || saving" @click="emit('reload')">{{
        t('Reload latest')
      }}</Button>
    </div>
    <fieldset :disabled="disabled || saving" class="grid min-w-0 gap-4 sm:grid-cols-2">
      <Field :label="t('Person name')" is-required>
        <TextInput v-model="draft.name" :maxlength="sourcingLimits.name" autocomplete="off" />
      </Field>
      <Field :label="t('Role')">
        <TextInput
          v-model="draft.role"
          :maxlength="sourcingLimits.role"
          autocomplete="off"
          :placeholder="t('e.g. Export manager')"
        />
      </Field>
      <Field :label="t('Notes')" class="sm:col-span-2">
        <TextAreaInput v-model="draft.notes" :rows="3" :maxlength="sourcingLimits.notes" />
      </Field>
    </fieldset>
    <div v-if="conflict" role="alert" class="sourcing-alert space-y-2">
      <p>{{ t('This record changed. Your edits are still here. Reload the latest version before trying again.') }}</p>
      <Button size="sm" variant="outline" :is-disabled="disabled || saving" @click="emit('reload')">{{
        t('Discard my edits and reload')
      }}</Button>
    </div>
    <ul v-if="errors.length" role="alert" class="space-y-1">
      <li v-for="error in errors" :key="error" class="form-error">{{ t(error) }}</li>
    </ul>
    <div class="flex flex-wrap gap-3">
      <Button type="submit" size="sm" :is-loading="saving" :is-disabled="disabled">{{
        initial ? t('Save person') : t('Add person')
      }}</Button>
      <Button size="sm" variant="ghost" :is-disabled="disabled || saving" @click="emit('cancel')">{{
        t('Cancel')
      }}</Button>
    </div>
  </form>
</template>
