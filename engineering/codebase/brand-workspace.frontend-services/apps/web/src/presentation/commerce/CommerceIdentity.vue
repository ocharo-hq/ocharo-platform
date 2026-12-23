<script setup lang="ts">
import { computed, ref } from 'vue';
import { Trash2 } from 'lucide-vue-next';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import type { CommerceDraftControls } from '@/application/common/hooks/UseCommerceDraft';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { commerceField } from '@/domain/common/CommerceChecks';
import { removeLink, setLinkVerified } from '@/domain/common/CommerceEditing';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';

import LibraryImageSelect from './LibraryImageSelect.vue';

const { t } = useUiLocale();

/** Edits a brand's name, wording, palette, official destinations and logos. */
defineOptions({ name: 'CommerceIdentity' });
const props = defineProps<{ commerce: CommerceDraftControls; workspace: WorkspaceControls }>();
const { snapshot, locked, releases, edit, problemAt } = props.commerce;

const languages = ['uz', 'ru', 'en'] as const;
const logoSlots = ['master', 'on-light', 'on-dark', 'avatar', 'favicon', 'social'] as const;
const logoSlot = ref<string>('master');
const libraryId = ref('');
const identity = computed(() => snapshot.value!.identity);

function addColor(): void {
  edit((draft) =>
    draft.identity.palette.push({
      key: crypto.randomUUID(),
      name: t('New color'),
      hex: '#000000',
      role: 'accent',
    }),
  );
}
function addDestination(): void {
  edit((draft) => draft.identity.links.push({ key: crypto.randomUUID(), label: '', url: '', handle: null }));
}
async function assignLogo(): Promise<void> {
  const media = props.workspace.media.value?.find((item) => item.id === libraryId.value);
  if (!media) return;
  const slot = logoSlot.value;
  const assigned = await props.commerce.attach(media, (draft) => {
    draft.logos[slot] = {
      ...media,
      slot,
      status: 'draft',
      uploadedAt: media.createdAtUtc,
      width: null,
      height: null,
      hasPreview: false,
      alt: null,
      sourcePath: null,
      role: 'logo',
    };
  });
  if (assigned) libraryId.value = '';
}
</script>

<template>
  <fieldset :disabled="locked" class="workspace-card min-w-0 space-y-6 p-4 sm:p-6">
    <div class="grid gap-4 sm:grid-cols-2">
      <Field :label="t('Brand name')" is-required :error="t(problemAt(commerceField.name))">
        <TextInput
          :model-value="identity.name"
          :maxlength="120"
          @update:model-value="(value) => edit((draft) => (draft.identity.name = value))"
        />
      </Field>
      <Field
        :label="t('Public slug')"
        is-required
        :helper="t('Fixed after first publication.')"
        :error="t(problemAt(commerceField.slug))"
      >
        <TextInput
          :model-value="snapshot!.slug"
          :is-disabled="releases.length > 0"
          :maxlength="100"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          @update:model-value="(value) => edit((draft) => (draft.slug = value))"
        />
      </Field>
    </div>
    <div v-for="language in languages" :key="language" class="grid gap-4 sm:grid-cols-2">
      <Field :label="`${language.toUpperCase()} ${t('tagline')}`">
        <TextInput
          :model-value="identity.tagline[language] ?? ''"
          @update:model-value="(value) => edit((draft) => (draft.identity.tagline[language] = value || null))"
        />
      </Field>
      <Field :label="`${language.toUpperCase()} ${t('description')}`">
        <TextAreaInput
          :model-value="identity.descriptor[language] ?? ''"
          :rows="2"
          @update:model-value="(value) => edit((draft) => (draft.identity.descriptor[language] = value || null))"
        />
      </Field>
    </div>

    <section class="space-y-3" aria-labelledby="brand-palette-title">
      <h3 id="brand-palette-title" class="font-semibold">{{ t('Palette') }}</h3>
      <div
        v-for="(color, index) in identity.palette"
        :key="color.key"
        class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto]"
      >
        <input
          type="color"
          class="size-10"
          :value="color.hex"
          :aria-label="color.name"
          @input="edit((draft) => (draft.identity.palette[index]!.hex = ($event.target as HTMLInputElement).value))"
        /><TextInput
          :model-value="color.name"
          :aria-label="t('Color name')"
          @update:model-value="(value) => edit((draft) => (draft.identity.palette[index]!.name = value))"
        /><TextInput
          class="max-sm:col-start-2 max-sm:row-start-2"
          :model-value="color.role"
          :aria-label="t('Color role')"
          @update:model-value="(value) => edit((draft) => (draft.identity.palette[index]!.role = value))"
        /><Button
          v-if="workspace.canEdit.value"
          size="sm"
          variant="ghost"
          tone="danger"
          :aria-label="t('Remove color {name}', { name: color.name })"
          @click="edit((draft) => draft.identity.palette.splice(index, 1))"
          ><Trash2 class="size-4" aria-hidden="true"
        /></Button>
      </div>
      <Button v-if="workspace.canEdit.value" size="sm" variant="outline" @click="addColor">{{ t('Add color') }}</Button>
    </section>

    <section class="space-y-3" aria-labelledby="brand-destinations-title">
      <h3 id="brand-destinations-title" class="font-semibold">{{ t('Official destinations') }}</h3>
      <div
        v-for="(link, index) in identity.links"
        :key="link.key"
        class="space-y-3 rounded-lg border border-border p-4"
      >
        <div class="grid gap-3 sm:grid-cols-2">
          <Field :label="t('Link label')">
            <TextInput
              :model-value="link.label"
              @update:model-value="(value) => edit((draft) => (draft.identity.links[index]!.label = value))"
            />
          </Field>
          <Field :label="t('HTTPS destination')" is-required :error="t(problemAt(commerceField.linkUrl(link.key)))">
            <TextInput
              type="url"
              inputmode="url"
              placeholder="https://"
              autocomplete="off"
              :model-value="link.url"
              @update:model-value="(value) => edit((draft) => (draft.identity.links[index]!.url = value.trim()))"
            />
          </Field>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <label v-if="workspace.canApprove.value" class="flex gap-2"
            ><input
              type="checkbox"
              :checked="snapshot!.verifiedLinkKeys.includes(link.key)"
              @change="edit((draft) => setLinkVerified(draft, link.key, ($event.target as HTMLInputElement).checked))"
            />{{ t('Verified official destination') }}</label
          >
          <Button
            v-if="workspace.canEdit.value"
            size="sm"
            variant="ghost"
            tone="danger"
            class="ml-auto"
            :aria-label="t('Remove destination {name}', { name: link.label || link.url || index + 1 })"
            @click="edit((draft) => removeLink(draft, link.key))"
            ><Trash2 class="size-4" aria-hidden="true" />{{ t('Remove') }}</Button
          >
        </div>
      </div>
      <Button v-if="workspace.canEdit.value" size="sm" variant="outline" @click="addDestination">{{
        t('Add destination')
      }}</Button>
    </section>

    <section class="space-y-3" aria-labelledby="brand-logos-title">
      <h3 id="brand-logos-title" class="font-semibold">{{ t('Brand logos') }}</h3>
      <div class="flex flex-wrap gap-4">
        <figure v-for="(logo, slot) in snapshot!.logos" :key="slot" class="w-28 space-y-1">
          <ThumbnailImage
            :image="commerce.imageOf(logo.sha256)"
            :alt="t(String(slot))"
            width="112"
            height="112"
            class="size-28 rounded-lg bg-muted object-contain"
          />
          <figcaption class="flex items-center justify-between gap-1 text-sm">
            <span class="min-w-0 truncate">{{ t(String(slot)) }}</span
            ><Button
              v-if="workspace.canEdit.value"
              size="sm"
              variant="ghost"
              tone="danger"
              :aria-label="t('Remove logo {name}', { name: slot })"
              @click="edit((draft) => delete draft.logos[slot])"
              ><Trash2 class="size-4" aria-hidden="true"
            /></Button>
          </figcaption>
        </figure>
      </div>
      <div v-if="workspace.canEdit.value" class="flex flex-wrap items-center gap-3">
        <DeskSelect
          v-model="logoSlot"
          class="w-auto"
          :label="t('Logo slot')"
          :disabled="locked"
          :options="logoSlots.map((slot) => ({ value: slot, label: t(slot) }))"
        /><LibraryImageSelect
          v-model="libraryId"
          :workspace="workspace"
          :label="t('Uploaded logo')"
          :placeholder="t('Choose image')"
          :disabled="locked"
        /><Button :is-disabled="locked || !libraryId" variant="outline" size="sm" @click="assignLogo">{{
          t('Assign logo')
        }}</Button>
      </div>
    </section>
  </fieldset>
</template>
