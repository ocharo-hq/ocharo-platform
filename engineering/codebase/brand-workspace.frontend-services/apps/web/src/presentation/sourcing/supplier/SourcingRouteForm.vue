<script setup lang="ts">
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { SaveOutcome, SourcingControls } from '@/application/sourcing/hooks/UseSourcing';
import { useSourcingForm } from '@/application/sourcing/hooks/UseSourcingForm';
import {
  channelLabels,
  contactChannels,
  destinationProblem,
  optionalText,
  safeHttpUrl,
  sourcingLimits,
  type ContactChannel,
  type ContactRoute,
  type RouteInput,
  type SupplierPerson,
} from '@/domain/sourcing/models/Sourcing';

/** Records one way to reach a supplier. Saving never contacts anyone. */
defineOptions({ name: 'SourcingRouteForm' });
const props = defineProps<{
  sourcing: SourcingControls;
  dirtyKey: string;
  people: readonly SupplierPerson[];
  initial?: ContactRoute | null | undefined;
  disabled: boolean;
  unavailable?: boolean;
  save: (input: RouteInput, expectedRevision?: number) => Promise<SaveOutcome>;
}>();
const emit = defineEmits<{ cancel: []; reload: [] }>();
const { t } = useUiLocale();
const baseline = () => ({
  channel: (props.initial?.channel ?? 'whatsapp') as ContactChannel,
  destination: props.initial?.destination ?? '',
  label: props.initial?.label ?? '',
  sourceUrl: props.initial?.sourceUrl ?? '',
  verified: props.initial?.verified ?? false,
  isPrimary: props.initial?.isPrimary ?? false,
  personId: props.initial?.personId ?? '',
  notes: props.initial?.notes ?? '',
});
const { draft, errors, saving, conflict, submit } = useSourcingForm({
  sourcing: props.sourcing,
  dirtyKey: props.dirtyKey,
  baseline,
  revision: props.initial?.revision,
  disabled: () => props.disabled,
  problems: (value) => {
    const sourceUrl = value.sourceUrl.trim();
    return [
      destinationProblem(value.channel, value.destination),
      value.label.trim().length > sourcingLimits.label ? 'Label is limited to 120 characters.' : null,
      sourceUrl && (!safeHttpUrl(sourceUrl) || sourceUrl.length > sourcingLimits.url)
        ? 'Enter the source as a full http:// or https:// address.'
        : null,
      value.notes.length > sourcingLimits.notes ? 'Notes are limited to 4000 characters.' : null,
    ].filter((problem): problem is string => problem !== null);
  },
  input: (value): RouteInput => ({
    channel: value.channel,
    destination: value.destination.trim(),
    label: optionalText(value.label),
    sourceUrl: optionalText(value.sourceUrl),
    verified: value.verified,
    isPrimary: value.isPrimary,
    personId: props.people.some((person) => person.id === value.personId) ? value.personId : null,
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
      <Field :label="t('Channel')">
        <DeskSelect
          v-model="draft.channel"
          :label="t('Channel')"
          :disabled="disabled || saving"
          :options="[...contactChannels.map((channel) => ({ value: channel, label: t(channelLabels[channel]) }))]"
        />
      </Field>
      <Field :label="t('Destination')" is-required>
        <TextInput
          v-model="draft.destination"
          :maxlength="sourcingLimits.destination"
          autocomplete="off"
          :placeholder="t('Number, address or link')"
        />
      </Field>
      <Field :label="t('Label')">
        <TextInput
          v-model="draft.label"
          :maxlength="sourcingLimits.label"
          autocomplete="off"
          :placeholder="t('e.g. Sales desk')"
        />
      </Field>
      <Field :label="t('Person')">
        <DeskSelect
          v-model="draft.personId"
          :label="t('Person')"
          :disabled="disabled || saving"
          :options="[
            { value: '' as const, label: t('No person') },
            ...people.map((person) => ({ value: person.id, label: person.name })),
          ]"
        />
      </Field>
      <Field :label="t('Where this contact was found')" class="sm:col-span-2">
        <TextInput
          v-model="draft.sourceUrl"
          type="url"
          :maxlength="sourcingLimits.url"
          placeholder="https://"
          autocomplete="off"
        />
      </Field>
      <Field :label="t('Notes')" class="sm:col-span-2">
        <TextAreaInput v-model="draft.notes" :rows="3" :maxlength="sourcingLimits.notes" />
      </Field>
      <div class="flex flex-wrap gap-5 sm:col-span-2">
        <label class="sourcing-check"><input v-model="draft.verified" type="checkbox" />{{ t('Verified') }}</label>
        <label class="sourcing-check"
          ><input v-model="draft.isPrimary" type="checkbox" />{{ t('Primary route') }}</label
        >
      </div>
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
        initial ? t('Save route') : t('Add route')
      }}</Button>
      <Button size="sm" variant="ghost" :is-disabled="disabled || saving" @click="emit('cancel')">{{
        t('Cancel')
      }}</Button>
    </div>
  </form>
</template>
