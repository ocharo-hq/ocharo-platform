<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { Check, Save } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button, RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { CheckboxField, TextAreaInput, TextInput, ToggleGroup, ToggleInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { useCatalogueSettings, useCopyGrid } from '../../application/catalogue';
import type { CopyGridItem } from '../../application/catalogue/UseCopyGrid';
import { requestConfirmation } from '../../application/common/UseFeedback';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { useUnsavedGuard } from '../../application/common/UseUnsavedGuard';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { CatalogueLimits } from '../../domain/catalogue/CatalogueLimits';
import type { LocaleCode } from '../../domain/catalogue/CatalogueModels';
import { locales } from '../../domain/catalogue/CatalogueRules';
import { CopyRowExtensions, type CopyDifference } from '../../domain/catalogue/CopyRowExtensions';
import { ProductNameExtensions } from '../../domain/catalogue/ProductNameExtensions';
import RecoveryNotice from '../common/RecoveryNotice.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import TableSkeletonRows from '../common/TableSkeletonRows.vue';
import UnpublishedSign from '../releases/components/UnpublishedSign.vue';
import StatusBadge from './components/StatusBadge.vue';
import RevisionConflict, { type ConflictField } from './RevisionConflict.vue';

/** Renders the copy of every product in one grid, to fill and approve in three languages. */
defineOptions({ name: 'CopyPage' });
type Field = 'name' | 'fabric' | 'decoration' | 'description';
const settings = useCatalogueSettings();
const grid = useCopyGrid();
const { t } = useUiLocale();
const { canEdit: sessionCanEdit } = useIdentitySession();
const { offered: keptEdits, restore: restoreKept, discard: discardKept } = grid.recovery;
/** Editing waits for the answer about kept edits, so typing cannot replace them. */
const canEdit = computed(() => sessionCanEdit.value && !keptEdits.value);
useUnsavedGuard(() => grid.dirtyCount.value > 0);
const { refresh: refreshRows, refreshing } = useRefresh(() => grid.load());
const resultBusy = computed(() => grid.loading.value || refreshing.value);
async function refresh() {
  if (resultBusy.value || grid.busy.value || grid.rows.value.some((item) => item.saving)) return;
  if (
    grid.dirtyCount.value &&
    !(await requestConfirmation(t('Discard unsaved changes?'), { confirmLabel: t('Discard changes') }))
  )
    return;
  await refreshRows();
}
const languageNames = computed(() => ({ uz: t('Uzbek'), ru: t('Russian'), en: t('English') }));
const field = ref<Field>('name');
const onlyMissing = ref(false);
const fields = computed<{ key: Field; label: string }[]>(() => [
  { key: 'name', label: t('Name') },
  { key: 'fabric', label: t('Fabric') },
  { key: 'decoration', label: t('Decoration') },
  { key: 'description', label: t('Description') },
]);
const visible = computed(() =>
  grid.rows.value.filter(
    // A row with unsaved edits or something to answer is never filtered away.
    (item) =>
      !onlyMissing.value ||
      grid.isDirty(item) ||
      item.error !== null ||
      locales.some(
        (code) => !item.row.locales[code][field.value]?.trim() || item.row.locales[code].status !== 'approved',
      ),
  ),
);
const approved = computed(() =>
  grid.rows.value.reduce(
    (n, item) => n + locales.filter((code) => item.row.locales[code].status === 'approved').length,
    0,
  ),
);
function setValue(code: LocaleCode, item: CopyGridItem, value: string) {
  item.row.locales[code][field.value] = value.trim() === '' ? null : value;
}
/** Shows another copy field; the segment already pressed stays selected. */
function chooseField(value: string | readonly string[] | null) {
  const next = fields.value.find((f) => f.key === value);
  if (next) field.value = next.key;
}
function toggleApproved(code: LocaleCode, item: CopyGridItem) {
  const locale = item.row.locales[code];
  locale.status = locale.status === 'approved' ? 'draft' : 'approved';
}
/** The fields of a refused row as the panel shows them: those in dispute, then the edits that found no place. */
function conflictFields(item: CopyGridItem): ConflictField[] {
  if (!item.conflict) return [];
  const statusText = (value: string | null) => (value === 'approved' ? t('Approved') : t('Draft'));
  const describe = (difference: CopyDifference, suffix = ''): ConflictField => {
    const name =
      difference.field === 'status' ? t('Status') : fields.value.find((f) => f.key === difference.field)!.label;
    const text = (value: string | null) => (difference.field === 'status' ? statusText(value) : (value ?? ''));
    return {
      key: `${difference.key}${suffix}`,
      label: `${languageNames.value[difference.locale]} · ${name}${suffix}`,
      mine: text(difference.mine),
      theirs: text(difference.theirs),
    };
  };
  return [
    ...CopyRowExtensions.differences(item.row, item.conflict.theirs).map((difference) => describe(difference)),
    ...item.conflict.lost.map((difference) => describe(difference, ` (${t('not kept')})`)),
  ];
}
onMounted(() => grid.load());
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="sr-only">{{ t('Product copy') }}</h1>
        <p class="max-w-2xl text-sm text-muted-foreground">
          {{ t('Fill and approve copy in three languages.') }}
          {{ t('{approved} / {total} language versions approved.', { approved, total: grid.rows.value.length * 3 }) }}
          {{ t('A name is required before approval.') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <UnpublishedSign />
        <RefreshButton
          size="md"
          :is-refreshing="resultBusy"
          :is-disabled="grid.busy.value || grid.rows.value.some((item) => item.saving)"
          @click="refresh"
        />
        <Button
          :is-disabled="!canEdit || grid.dirtyCount.value === 0 || resultBusy"
          :is-loading="grid.busy.value"
          @click="grid.saveAll()"
        >
          <template #leading><Icon :icon="Save" :size="15" /></template>
          {{ t('Save {count} changes', { count: grid.dirtyCount.value }) }}
        </Button>
      </div>
    </div>
    <Card radius="2xl" padding="lg" class="mt-6 flex flex-wrap items-center gap-3">
      <ToggleGroup
        variant="segmented"
        :model-value="field"
        :aria-label="t('Copy field')"
        @update:model-value="chooseField"
      >
        <ToggleInput v-for="f in fields" :key="f.key" :value="f.key">{{ f.label }}</ToggleInput>
      </ToggleGroup>
      <CheckboxField v-model="onlyMissing" :label="t('Only missing or unapproved')" />
    </Card>
    <RecoveryNotice
      v-if="keptEdits"
      class="mt-6 rounded-xl border"
      :message="t('This tab kept product copy that was not saved.')"
      @restore="restoreKept"
      @discard="discardKept"
    />
    <div class="catalogue-result-region">
      <SkeletonStateGroup :is-loading="resultBusy" :label="t('Loading product copy')">
        <ResultEmpty
          v-if="!visible.length && (grid.loaded.value || !resultBusy)"
          :label="grid.loaded.value ? t('No products found.') : t('Content unavailable')"
        />
        <Card v-else radius="2xl" class="@container overflow-x-auto">
          <table class="w-full min-w-[980px] text-sm">
            <thead class="bg-muted/60 text-left text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th class="px-4 py-3 font-semibold">{{ t('Product') }}</th>
                <th v-for="code in locales" :key="code" class="px-4 py-3 font-semibold">{{ languageNames[code] }}</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              <TableSkeletonRows v-if="resultBusy && !grid.loaded.value" :columns="5" />
              <template v-for="item in visible" :key="item.row.id">
                <tr :class="['border-t border-border align-top', grid.isDirty(item) ? 'bg-warning-soft/40' : '']">
                  <td class="w-56 px-4 py-3">
                    <RouterLink
                      :to="`/products/${item.row.id}`"
                      class="flex items-center gap-3 hover:text-primary-soft-foreground"
                    >
                      <img
                        v-if="item.row.previewUrl"
                        :src="item.row.previewUrl"
                        alt=""
                        class="h-14 w-10 object-contain"
                        loading="lazy"
                      />
                      <span>
                        <span class="block font-semibold">{{
                          ProductNameExtensions.resolve(item.row.locales) ?? item.row.id
                        }}</span>
                        <span class="block text-xs text-muted-foreground"
                          >{{ item.row.id }} · {{ settings.garmentName(item.row.garmentType) }}</span
                        >
                      </span>
                    </RouterLink>
                    <StatusBadge class="mt-2" :status="item.row.status" />
                  </td>
                  <td v-for="code in locales" :key="code" class="px-2 py-3">
                    <SkeletonStateSlot class="catalogue-value" :is-block="true">
                      <TextAreaInput
                        v-if="field === 'description'"
                        :model-value="item.row.locales[code][field] ?? ''"
                        :rows="3"
                        :maxlength="CatalogueLimits.DescriptionLength"
                        :aria-label="`${item.row.id} ${languageNames[code]}`"
                        :is-disabled="!canEdit || item.saving || resultBusy"
                        @update:model-value="setValue(code, item, $event)"
                      />
                      <TextInput
                        v-else
                        :model-value="item.row.locales[code][field] ?? ''"
                        :maxlength="field === 'name' ? CatalogueLimits.NameLength : CatalogueLimits.TextLength"
                        :aria-label="`${item.row.id} ${languageNames[code]}`"
                        :is-disabled="!canEdit || item.saving || resultBusy"
                        @update:model-value="setValue(code, item, $event)"
                      /> </SkeletonStateSlot
                    ><Button
                      variant="soft"
                      :tone="item.row.locales[code].status === 'approved' ? 'success' : 'neutral'"
                      size="xs"
                      class="mt-1.5 rounded-full"
                      :aria-pressed="item.row.locales[code].status === 'approved'"
                      :is-disabled="!canEdit || item.saving || resultBusy"
                      @click="toggleApproved(code, item)"
                    >
                      <template v-if="item.row.locales[code].status === 'approved'" #leading
                        ><Icon :icon="Check" :size="11"
                      /></template>
                      {{ item.row.locales[code].status === 'approved' ? t('Approved') : t('Draft') }}
                    </Button>
                    <p
                      v-if="grid.losesApproval(item, code)"
                      role="status"
                      class="mt-1 text-xs text-warning-soft-foreground"
                    >
                      {{ t('Saving new wording returns this approved translation to draft.') }}
                    </p>
                  </td>
                  <td class="px-4 py-3 text-right">
                    <Button
                      variant="outline"
                      tone="neutral"
                      :is-disabled="!canEdit || !grid.isDirty(item) || !!item.conflict || resultBusy"
                      :is-loading="item.saving"
                      @click="grid.save(item)"
                    >
                      {{ item.saving ? t('Saving…') : t('Save') }}
                    </Button>
                    <p v-if="item.error && !item.conflict" role="alert" class="mt-1 text-xs text-destructive">
                      {{ item.error }}
                    </p>
                  </td>
                </tr>
                <tr v-if="item.conflict" class="bg-warning-soft/40">
                  <td colspan="5" class="px-4 pb-3">
                    <RevisionConflict
                      class="sticky left-4 w-fit max-w-[calc(100cqw-2rem)]"
                      :message="item.error ?? ''"
                      :fields="conflictFields(item)"
                      :is-disabled="!canEdit || item.saving || resultBusy"
                      @keep="grid.keepMine(item)"
                      @take="grid.takeTheirs(item)"
                    />
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </Card>
      </SkeletonStateGroup>
    </div>
  </section>
</template>
