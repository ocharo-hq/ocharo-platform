<script setup lang="ts">
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import { onScopeDispose, ref, watch } from 'vue';
import { Inbox, Plus, RefreshCw } from 'lucide-vue-next';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { Field, SearchInput } from '@wod-sdk-beta/fe/presentation/forms';

import { notifyError, useErrorToast } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { useSupplierList, type SaveOutcome, type SourcingControls } from '@/application/sourcing/hooks/UseSourcing';
import {
  channelLabels,
  stageLabels,
  supplierInitial,
  supplierStages,
  type SourcingLocation,
  type SupplierInput,
  type SupplierStage,
} from '@/domain/sourcing/models/Sourcing';

import SourcingSupplierForm from './SourcingSupplierForm.vue';
import WorkspaceCollectionSkeleton from '../../common/WorkspaceCollectionSkeleton.vue';

/** Lists suppliers with search and stage filters; the inbox sits above them. */
defineOptions({ name: 'SourcingSupplierList' });
const props = defineProps<{
  access: AccessControls;
  sourcing: SourcingControls;
  current: SourcingLocation;
  unassigned: number | null;
}>();
const emit = defineEmits<{ open: [location: SourcingLocation] }>();
const { t } = useUiLocale();
const search = ref('');
const query = ref('');
const stage = ref<SupplierStage | ''>('');
const adding = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
watch(search, (value) => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    query.value = value.trim();
  }, 250);
});
onScopeDispose(() => clearTimeout(timer));
const list = useSupplierList(props.sourcing, () => ({ query: query.value, stage: stage.value }));

const refreshing = ref(false);
useErrorToast(list.error, failureMessage);
async function refresh(): Promise<void> {
  if (refreshing.value) return;
  refreshing.value = true;
  try {
    await list.refetch();
  } finally {
    refreshing.value = false;
  }
}

function place(country: string | null, city: string | null): string {
  return [city, country].filter(Boolean).join(', ');
}
async function create(input: SupplierInput): Promise<SaveOutcome> {
  const result = await props.sourcing.createSupplier(input);
  if (!result.ok) {
    if (result.failure.code !== 'cancelled') notifyError(failureMessage(result.failure));
    return 'failed';
  }
  props.sourcing.setFormDirty('supplier-create', false);
  adding.value = false;
  emit('open', { view: 'supplier', supplierId: result.value.id });
  return 'saved';
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">{{ t('Suppliers') }}</h2>
      <div class="flex flex-wrap items-center justify-end gap-x-2 gap-y-3">
        <Button
          size="sm"
          variant="ghost"
          :is-loading="refreshing"
          :is-disabled="access.busy.value || list.loading.value"
          @click="refresh"
        >
          <RefreshCw :size="16" aria-hidden="true" />{{ t('Refresh suppliers') }}
        </Button>
        <Button
          v-if="sourcing.canEdit.value && !adding"
          size="sm"
          variant="outline"
          :is-disabled="access.busy.value"
          @click="adding = true"
        >
          <Plus :size="16" aria-hidden="true" />{{ t('Add supplier') }}
        </Button>
      </div>
    </div>
    <section v-if="adding" class="workspace-card p-4" :aria-label="t('New supplier')">
      <h3 class="mb-3 font-semibold">{{ t('New supplier') }}</h3>
      <SourcingSupplierForm
        :sourcing="sourcing"
        dirty-key="supplier-create"
        :disabled="access.busy.value"
        :submit-label="t('Create supplier')"
        :save="create"
        @cancel="adding = false"
      />
    </section>
    <div class="grid gap-3">
      <Field :label="t('Search suppliers')">
        <SearchInput v-model="search" :placeholder="t('Type to search')" autocomplete="off" />
      </Field>
      <Field :label="t('Stage')">
        <DeskSelect
          v-model="stage"
          :label="t('Stage')"
          :options="[
            { value: '' as const, label: t('All stages') },
            ...supplierStages.map((item) => ({ value: item, label: t(stageLabels[item]) })),
          ]"
        />
      </Field>
    </div>
    <nav class="space-y-1" :aria-label="t('Suppliers')">
      <button
        type="button"
        class="sourcing-row"
        :aria-current="current.view === 'inbox' ? 'page' : undefined"
        @click="emit('open', { view: 'inbox', supplierId: null })"
      >
        <span class="sourcing-avatar" aria-hidden="true"><Inbox :size="20" /></span>
        <span class="min-w-0">
          <b class="block text-sm">{{ t('Inbox') }}</b>
          <span class="block text-xs text-muted-foreground">{{
            unassigned === null ? t('Unsorted media') : t('{count} unsorted files', { count: unassigned })
          }}</span>
        </span>
      </button>
      <div class="min-h-72" :aria-busy="list.loading.value || refreshing">
        <WorkspaceCollectionSkeleton
          v-if="list.loading.value && !list.suppliers.value"
          shape="suppliers"
          :label="t('Loading suppliers…')"
        />
        <template v-else>
          <button
            v-for="supplier in list.suppliers.value"
            :key="supplier.id"
            type="button"
            class="sourcing-row"
            :aria-current="current.view === 'supplier' && current.supplierId === supplier.id ? 'page' : undefined"
            @click="emit('open', { view: 'supplier', supplierId: supplier.id })"
          >
            <span class="sourcing-avatar" aria-hidden="true">
              <img
                v-if="supplier.coverMediaId"
                :src="sourcing.thumbnailUrl(supplier.coverMediaId)"
                alt=""
                loading="lazy"
              />
              <template v-else>{{ supplierInitial(supplier.name) }}</template>
            </span>
            <span class="min-w-0 space-y-1">
              <span class="flex min-w-0 items-center justify-between gap-2">
                <b class="truncate text-sm">{{ supplier.name }}</b>
                <InertPill
                  size="sm"
                  :variant="
                    supplier.stage === 'qualified' ? 'success' : supplier.stage === 'dropped' ? 'neutral' : 'brand'
                  "
                  >{{ t(stageLabels[supplier.stage]) }}</InertPill
                >
              </span>
              <span class="block truncate text-xs text-muted-foreground">
                {{
                  [
                    place(supplier.country, supplier.city),
                    supplier.primaryRoute ? t(channelLabels[supplier.primaryRoute.channel]) : '',
                    t('{count} media', { count: supplier.mediaCount }),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }}
              </span>
            </span>
          </button>
          <p v-if="list.suppliers.value && !list.suppliers.value.length && !list.loading.value" class="empty-state">
            {{ query || stage ? t('No suppliers match this search.') : t('No suppliers yet.') }}
          </p>
          <p v-if="list.error.value && !list.suppliers.value && !list.loading.value" class="empty-state">
            {{ t('Suppliers could not be loaded. Choose Refresh suppliers to try again.') }}
          </p>
          <p v-if="list.total.value !== null" class="px-3 pt-2 text-xs text-muted-foreground">
            {{
              t('{count} of {total} suppliers shown', {
                count: list.suppliers.value?.length ?? 0,
                total: list.total.value,
              })
            }}
          </p>
          <Button
            v-if="list.hasNextPage.value"
            size="sm"
            variant="outline"
            :is-disabled="access.busy.value || list.loading.value"
            :is-loading="list.isFetchingNextPage.value"
            @click="list.fetchNextPage()"
            >{{ t('Load more suppliers') }}</Button
          >
        </template>
      </div>
    </nav>
  </div>
</template>
