<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button, RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { LabelText } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { CheckboxField, NumberInput, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import { Modal, ModalContent, ModalTitle } from '@wod-sdk-beta/fe/presentation/overlays';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import {
  CollectionWrite,
  useCollectionForm,
  useCollections,
  useDeletedCollections,
  useProductList,
} from '../../application/catalogue';
import { useCollectionRecovery } from '../../application/catalogue/UseCollectionRecovery';
import { requestConfirmation } from '../../application/common/UseFeedback';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { useRecordText } from '../../application/common/UseRecordText';
import { useUnsavedGuard } from '../../application/common/UseUnsavedGuard';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { CatalogueLimits, SortOrderBounds, toSortOrder } from '../../domain/catalogue/CatalogueLimits';
import type { CollectionDifference, CollectionField } from '../../domain/catalogue/CollectionExtensions';
import { ProductNameExtensions } from '../../domain/catalogue/ProductNameExtensions';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import RecoveryNotice from '../common/RecoveryNotice.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import SessionConnection from '../common/SessionConnection.vue';
import UnpublishedSign from '../releases/components/UnpublishedSign.vue';
import DeletedCollectionsSection from './components/DeletedCollectionsSection.vue';
import RevisionConflict, { type ConflictField } from './RevisionConflict.vue';

/** Renders ordered product selections: seasons, lookbooks, merchant sheets. */
defineOptions({ name: 'CollectionsPage' });
const { t } = useUiLocale();
const text = useRecordText();
const { canEdit: sessionCanEdit, isAuthenticated } = useIdentitySession();
const collections = useCollections();
const form = useCollectionForm(collections);
const { draft, busy, dirty, conflict } = form;
const { offered: keptEdits, restore: restoreKept, discard: discardKept } = useCollectionRecovery(form, collections);
const keptName = computed(() => keptEdits.value?.draft.names.uz.trim() ?? '');
const list = useProductList();
const deleted = useDeletedCollections();
const pick = ref('');
const loading = ref(true);
const { refresh, refreshing } = useRefresh(() => Promise.all([collections.load(), list.load(), deleted.refresh()]));
const resultBusy = computed(() => loading.value || collections.loading.value || refreshing.value);
useUnsavedGuard(() => dirty.value);
const byId = computed(() => new Map(list.products.value.map((p) => [p.id, p])));
const productName = (id: string) => {
  const product = byId.value.get(id);
  return (product && ProductNameExtensions.resolveListed(product)) ?? id;
};
const available = computed(() =>
  list.products.value.filter((p) => !draft.value?.productIds.includes(p.id) && p.status !== 'archived'),
);
const isFull = computed(() => (draft.value?.productIds.length ?? 0) >= CatalogueLimits.CollectionProducts);
const conflictMessage = computed(() =>
  conflict.value?.write === CollectionWrite.Delete
    ? t('This collection changed elsewhere after you opened it. Delete it anyway, or take their version.')
    : t('This collection changed elsewhere. Keep your values or take theirs.'),
);
const conflictFields = computed<ConflictField[]>(() => {
  const labels: Record<CollectionField, string> = {
    uz: t('Name (uz)'),
    ru: t('Name (ru)'),
    en: t('Name (en)'),
    description: t('Description'),
    sortOrder: t('Order'),
    isPublished: t('Show in the public catalogue feed'),
    productIds: t('Product order'),
  };
  const describe = (value: CollectionDifference['mine']) => {
    if (typeof value === 'boolean') return value ? t('Yes') : t('No');
    return Array.isArray(value) ? value.map((id) => productName(id)).join(', ') : String(value);
  };
  return form.differences.value.map(({ key, mine, theirs }) => ({
    key,
    label: labels[key],
    mine: describe(mine),
    theirs: describe(theirs),
  }));
});

async function close() {
  if (busy.value) return;
  if (
    dirty.value &&
    !(await requestConfirmation(t('Discard unsaved changes?'), { confirmLabel: t('Discard changes') }))
  )
    return;
  form.close();
}
function add() {
  if (draft.value && pick.value && !isFull.value) draft.value.productIds.push(pick.value);
  pick.value = '';
}
function move(index: number, delta: number) {
  const ids = draft.value?.productIds;
  if (!ids) return;
  const target = index + delta;
  if (target < 0 || target >= ids.length) return;
  const [id] = ids.splice(index, 1);
  if (id) ids.splice(target, 0, id);
}
async function remove() {
  const isAccepted = await requestConfirmation(t('Delete this collection? Its products will remain.'), {
    confirmLabel: t('Delete collection'),
  });
  if (!isAccepted) return;
  await form.remove();
  await deleted.refresh();
}
onMounted(async () => {
  await Promise.all([collections.load(), list.load()]);
  loading.value = false;
});
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="sr-only">{{ t('Collections') }}</h1>
        <p class="text-sm text-muted-foreground">
          {{ t('Seasonal selections, lookbooks and retailer collections.') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <UnpublishedSign />
        <RefreshButton size="md" :is-refreshing="resultBusy" :is-disabled="busy" @click="refresh" /><Button
          :is-disabled="!sessionCanEdit || !!keptEdits || (resultBusy && !collections.loaded.value)"
          @click="form.create"
        >
          <template #leading><Icon :icon="Plus" :size="15" /></template>
          {{ t('New collection') }}
        </Button>
      </div>
    </div>
    <RecoveryNotice
      v-if="keptEdits"
      class="mt-6 rounded-xl border"
      :message="t('This tab kept changes to a collection that were not saved.')"
      :note="keptName ? t('Collection: {name}', { name: keptName }) : undefined"
      @restore="restoreKept"
      @discard="discardKept"
    />
    <div class="catalogue-result-region">
      <ContentSkeleton
        v-if="resultBusy && !collections.loaded.value"
        :cards="3"
        variant="collection"
        :label="t('Loading collections')"
      />
      <SkeletonStateGroup v-else :is-loading="resultBusy" :label="t('Loading collections')">
        <ResultEmpty
          v-if="!collections.collections.value.length"
          :label="collections.loaded.value ? t('No collections yet.') : t('Content unavailable')"
        />
        <ul v-else class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <li v-for="c in collections.collections.value" :key="c.document.id">
            <Button
              :variant="draft?.id === c.document.id ? 'soft' : 'outline'"
              :tone="draft?.id === c.document.id ? 'primary' : 'neutral'"
              is-full-width
              is-multiline
              class="h-auto flex-col items-start rounded-xl p-4 text-left font-normal text-foreground"
              :is-disabled="!!keptEdits"
              :aria-pressed="draft?.id === c.document.id"
              @click="form.edit(c)"
            >
              <p class="font-editorial text-lg">{{ ProductNameExtensions.resolveListed(c) ?? c.document.id }}</p>
              <SkeletonStateSlot class="catalogue-value" :is-block="true"
                ><p class="mt-1 text-xs text-muted-foreground">
                  {{ t('Products: {count}', { count: c.document.productIds.length }) }} ·
                  {{ t(c.document.isPublished ? 'Part of releases' : 'Internal') }}
                </p>
                <p class="mt-1 text-xs text-muted-foreground">
                  {{ t('Saved {time} by {person}', { time: text.when(c.updatedAt), person: text.who(c.savedBy) }) }}
                </p></SkeletonStateSlot
              >
            </Button>
          </li>
        </ul>
      </SkeletonStateGroup>
    </div>
    <DeletedCollectionsSection
      class="mt-8"
      :deletions="deleted.deletions.value"
      :is-loading="deleted.loading.value"
      :is-loaded="deleted.loaded.value"
      @open="deleted.load"
    />

    <Modal
      :open="!!draft"
      :can-dismiss-on-escape="!busy"
      :can-dismiss-on-outside-click="!busy"
      @update:open="
        (value) => {
          if (!value) void close();
        }
      "
      ><ModalContent
        v-if="draft"
        :is-blurred="true"
        class="catalogue-edit-modal w-[min(70rem,calc(100vw-3rem))] max-h-[90dvh] overflow-y-auto bg-card text-foreground"
      >
        <div class="flex items-start justify-between">
          <ModalTitle class="font-editorial text-2xl">
            {{ draft.expectedRevision === null ? t('New collection') : draft.names.uz }}
          </ModalTitle>
          <Button
            variant="ghost"
            tone="neutral"
            shape="square"
            :is-disabled="busy"
            :aria-label="t('Close')"
            @click="close"
          >
            <Icon :icon="X" :size="16" />
          </Button>
        </div>
        <SessionConnection v-if="!isAuthenticated" class="mt-4" />
        <fieldset :disabled="!sessionCanEdit || busy" class="min-w-0 border-0 p-0">
          <div class="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <LabelText for="c-uz" class="mb-1.5 block">{{ t('Name (uz)') }}</LabelText>
              <TextInput id="c-uz" v-model="draft.names.uz" :maxlength="CatalogueLimits.NameLength" />
            </div>
            <div>
              <LabelText for="c-ru" class="mb-1.5 block">{{ t('Name (ru)') }}</LabelText>
              <TextInput
                id="c-ru"
                :model-value="draft.names.ru ?? ''"
                :maxlength="CatalogueLimits.NameLength"
                @update:model-value="draft.names.ru = $event"
              />
            </div>
            <div>
              <LabelText for="c-en" class="mb-1.5 block">{{ t('Name (en)') }}</LabelText>
              <TextInput
                id="c-en"
                :model-value="draft.names.en ?? ''"
                :maxlength="CatalogueLimits.NameLength"
                @update:model-value="draft.names.en = $event"
              />
            </div>
          </div>
          <div class="mt-4 grid gap-4 sm:grid-cols-[1fr_140px]">
            <div>
              <LabelText for="c-desc" class="mb-1.5 block">{{ t('Description') }}</LabelText>
              <TextAreaInput
                id="c-desc"
                :rows="2"
                :model-value="draft.description ?? ''"
                :maxlength="CatalogueLimits.DescriptionLength"
                @update:model-value="draft.description = $event"
              />
            </div>
            <div>
              <LabelText for="c-order" class="mb-1.5 block">{{ t('Order') }}</LabelText>
              <NumberInput
                id="c-order"
                :model-value="draft.sortOrder"
                :min="SortOrderBounds.min"
                :max="SortOrderBounds.max"
                @update:model-value="draft.sortOrder = toSortOrder($event)"
              />
            </div>
          </div>
          <CheckboxField
            v-model="draft.isPublished"
            wrapper-class-name="mt-4"
            :label="t('Show in the public catalogue feed')"
          />

          <h3 class="mt-6 text-sm font-semibold">{{ t('Product order') }}</h3>
          <div class="mt-2 flex gap-2">
            <CatalogueSelect
              v-model="pick"
              :label="t('Choose a product…')"
              :options="[
                { value: '', label: t('Choose a product…') },
                ...available.map((p) => ({ value: p.id, label: productName(p.id) + ' — ' + p.id })),
              ]"
            />
            <Button variant="outline" tone="neutral" class="shrink-0" :is-disabled="!pick || isFull" @click="add">{{
              t('Add')
            }}</Button>
          </div>
          <p v-if="isFull" role="status" class="mt-1 text-xs text-muted-foreground">
            {{ t('A collection holds up to {count} products.', { count: CatalogueLimits.CollectionProducts }) }}
          </p>
          <ol class="mt-3 space-y-2">
            <li
              v-for="(id, index) in draft.productIds"
              :key="id"
              class="flex items-center gap-3 rounded-lg border border-border px-3 py-2"
            >
              <span class="w-6 text-xs text-muted-foreground">{{ index + 1 }}</span>
              <img
                v-if="byId.get(id)?.primaryPreviewUrl"
                :src="byId.get(id)!.primaryPreviewUrl!"
                alt=""
                class="h-10 w-8 object-contain"
              />
              <span class="flex-1 text-sm"
                >{{ productName(id) }} <span class="text-xs text-muted-foreground">{{ id }}</span></span
              >
              <Button
                variant="ghost"
                tone="neutral"
                shape="square"
                size="sm"
                :aria-label="t('Move up')"
                @click="move(index, -1)"
              >
                <Icon :icon="ArrowUp" :size="13" />
              </Button>
              <Button
                variant="ghost"
                tone="neutral"
                shape="square"
                size="sm"
                :aria-label="t('Move down')"
                @click="move(index, 1)"
              >
                <Icon :icon="ArrowDown" :size="13" />
              </Button>
              <Button
                variant="ghost"
                tone="danger"
                shape="square"
                size="sm"
                :aria-label="t('Remove product')"
                @click="draft.productIds.splice(index, 1)"
              >
                <Icon :icon="X" :size="13" />
              </Button>
            </li>
          </ol>
          <div class="mt-6 flex items-center gap-3">
            <Button
              :is-disabled="!sessionCanEdit || !draft.names.uz.trim() || !!conflict"
              :is-loading="busy"
              @click="form.save"
            >
              {{ busy ? t('Saving…') : t('Save') }}
            </Button>
            <Button
              v-if="draft.expectedRevision !== null && draft.id"
              variant="ghost"
              tone="danger"
              class="ml-auto"
              :is-disabled="!sessionCanEdit || busy || !!conflict"
              @click="remove"
            >
              <template #leading><Icon :icon="Trash2" :size="14" /></template>
              {{ t('Delete') }}
            </Button>
          </div>
          <RevisionConflict
            v-if="conflict"
            class="mt-4"
            :message="conflictMessage"
            :fields="conflictFields"
            :keep-label="conflict.write === CollectionWrite.Delete ? t('Delete anyway') : undefined"
            :is-disabled="!sessionCanEdit"
            @keep="form.keepMine"
            @take="form.takeTheirs"
          />
        </fieldset> </ModalContent
    ></Modal>
  </section>
</template>
