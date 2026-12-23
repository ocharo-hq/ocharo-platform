<script setup lang="ts">
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { SaveOutcome, SourcingControls } from '@/application/sourcing/hooks/UseSourcing';
import { useSourcingForm } from '@/application/sourcing/hooks/UseSourcingForm';
import {
  optionalText,
  safeHttpUrl,
  sourcingLimits,
  stageLabels,
  supplierStages,
  type Supplier,
  type SupplierInput,
  type SupplierStage,
} from '@/domain/sourcing/models/Sourcing';

/** Creates or edits a supplier's own fields; contacts and people have their own cards. */
defineOptions({ name: 'SourcingSupplierForm' });
const props = defineProps<{
  sourcing: SourcingControls;
  dirtyKey: string;
  initial?: Supplier | null | undefined;
  disabled: boolean;
  submitLabel: string;
  save: (input: SupplierInput, expectedRevision?: number) => Promise<SaveOutcome>;
}>();
const emit = defineEmits<{ cancel: []; reload: [] }>();
const { t } = useUiLocale();
const baseline = () => ({
  name: props.initial?.name ?? '',
  stage: (props.initial?.stage ?? 'lead') as SupplierStage,
  country: props.initial?.country ?? '',
  city: props.initial?.city ?? '',
  website: props.initial?.website ?? '',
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
    const country = value.country.trim().toUpperCase();
    const website = value.website.trim();
    return [
      !name || name.length > sourcingLimits.name ? 'Enter a name of up to 160 characters.' : null,
      country && !/^[A-Z]{2}$/.test(country) ? 'Use a two-letter country code, for example IN or UZ.' : null,
      value.city.trim().length > sourcingLimits.city ? 'City is limited to 120 characters.' : null,
      website && (!safeHttpUrl(website) || website.length > sourcingLimits.url)
        ? 'Enter the website as a full http:// or https:// address.'
        : null,
      value.notes.length > sourcingLimits.supplierNotes ? 'Notes are limited to 8000 characters.' : null,
    ].filter((problem): problem is string => problem !== null);
  },
  input: (value): SupplierInput => ({
    name: value.name.trim(),
    stage: value.stage,
    country: optionalText(value.country.toUpperCase()),
    city: optionalText(value.city),
    website: optionalText(value.website),
    notes: value.notes.trim(),
  }),
  save: (input, revision) => props.save(input, revision),
});
</script>

<template>
  <form class="space-y-4" novalidate @submit.prevent="submit">
    <fieldset :disabled="disabled || saving" class="grid min-w-0 gap-4 sm:grid-cols-2">
      <Field :label="t('Supplier name')" is-required class="sm:col-span-2">
        <TextInput v-model="draft.name" :maxlength="sourcingLimits.name" autocomplete="off" />
      </Field>
      <Field :label="t('Stage')">
        <DeskSelect
          v-model="draft.stage"
          :label="t('Stage')"
          :disabled="disabled || saving"
          :options="[...supplierStages.map((stage) => ({ value: stage, label: t(stageLabels[stage]) }))]"
        />
      </Field>
      <Field :label="t('Country code')">
        <TextInput
          v-model="draft.country"
          class="uppercase placeholder:normal-case"
          :maxlength="2"
          autocomplete="off"
          :placeholder="t('e.g. IN')"
        />
      </Field>
      <Field :label="t('City')">
        <TextInput v-model="draft.city" :maxlength="sourcingLimits.city" autocomplete="off" />
      </Field>
      <Field :label="t('Website')">
        <TextInput
          v-model="draft.website"
          type="url"
          :maxlength="sourcingLimits.url"
          placeholder="https://"
          autocomplete="off"
        />
      </Field>
      <Field :label="t('Notes')" class="sm:col-span-2">
        <TextAreaInput v-model="draft.notes" :rows="4" :maxlength="sourcingLimits.supplierNotes" />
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
      <Button type="submit" size="sm" :is-loading="saving" :is-disabled="disabled">{{ submitLabel }}</Button>
      <Button size="sm" variant="ghost" :is-disabled="disabled || saving" @click="emit('cancel')">{{
        t('Cancel')
      }}</Button>
    </div>
  </form>
</template>
