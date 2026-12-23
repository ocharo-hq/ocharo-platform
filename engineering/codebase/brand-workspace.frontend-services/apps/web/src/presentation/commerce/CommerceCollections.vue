<script setup lang="ts">
import { computed } from 'vue';
import { Trash2 } from 'lucide-vue-next';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import type { CommerceDraftControls } from '@/application/common/hooks/UseCommerceDraft';
import { requestConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { newCollection } from '@/domain/common/CommerceEditing';
import type { Collection } from '@/domain/common/models/Commerce';

const { t } = useUiLocale();

/** Edits a brand's collections: their names, their products and whether the next release carries them. */
defineOptions({ name: 'CommerceCollections' });
const props = defineProps<{ commerce: CommerceDraftControls; canEdit: boolean }>();
const { snapshot, locked, edit } = props.commerce;

const languages = ['uz', 'ru', 'en'] as const;
const collections = computed(() => snapshot.value?.collections ?? []);
const nameOf = (collection: Collection) =>
  collection.names.en || collection.names.uz || collection.names.ru || collection.id;

async function remove(collection: Collection): Promise<void> {
  const accepted = await requestConfirmation(
    t('Remove collection {name}? Its products stay in the brand.', { name: nameOf(collection) }),
    { confirmLabel: t('Remove collection') },
  );
  if (accepted)
    edit((draft) => {
      draft.collections = draft.collections.filter((item) => item.id !== collection.id);
    });
}
function toggleProduct(index: number, id: string, included: boolean): void {
  edit((draft) => {
    const collection = draft.collections[index]!;
    collection.productIds = included
      ? [...collection.productIds, id]
      : collection.productIds.filter((item) => item !== id);
  });
}
</script>

<template>
  <fieldset :disabled="locked" class="min-w-0 space-y-4">
    <Button
      v-if="canEdit"
      variant="outline"
      @click="edit((draft) => draft.collections.push(newCollection(draft.collections.length)))"
      >{{ t('Add collection') }}</Button
    >
    <article
      v-for="(collection, index) in collections"
      :key="collection.id"
      class="workspace-card space-y-4 p-4 sm:p-5"
    >
      <header class="flex items-center justify-between gap-3">
        <p class="min-w-0 truncate text-xs text-muted-foreground">{{ collection.id }}</p>
        <Button
          v-if="canEdit"
          size="sm"
          variant="ghost"
          tone="danger"
          :aria-label="t('Remove collection {name}', { name: nameOf(collection) })"
          @click="remove(collection)"
          ><Trash2 class="size-4" aria-hidden="true" />{{ t('Remove') }}</Button
        >
      </header>
      <div class="grid gap-3 sm:grid-cols-3">
        <Field v-for="language in languages" :key="language" :label="`${language.toUpperCase()} ${t('name')}`">
          <TextInput
            :model-value="collection.names[language] ?? ''"
            @update:model-value="
              (value) => edit((draft) => (draft.collections[index]!.names[language] = value || null))
            "
          />
        </Field>
      </div>
      <Field :label="t('Description')">
        <TextAreaInput
          :model-value="collection.description ?? ''"
          @update:model-value="(value) => edit((draft) => (draft.collections[index]!.description = value || null))"
        />
      </Field>
      <div class="flex flex-wrap gap-4">
        <label v-for="product in snapshot?.products" :key="product.document.id" class="flex gap-2"
          ><input
            type="checkbox"
            :checked="collection.productIds.includes(product.document.id)"
            @change="toggleProduct(index, product.document.id, ($event.target as HTMLInputElement).checked)"
          />{{ product.document.id }}</label
        >
      </div>
      <label class="flex gap-2"
        ><input
          type="checkbox"
          :checked="collection.isPublished"
          @change="
            edit((draft) => (draft.collections[index]!.isPublished = ($event.target as HTMLInputElement).checked))
          "
        />{{ t('Include collection in the next release') }}</label
      >
    </article>
    <p v-if="!collections.length" class="empty-state">{{ t('No collections yet.') }}</p>
  </fieldset>
</template>
