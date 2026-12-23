<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { slugify } from '@wod-sdk-beta/fe/foundation/formatters';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useCommerceDraft } from '@/application/common/hooks/UseCommerceDraft';
import { handOverTyping, hasTypedWords } from '@/application/common/hooks/UseTypingHandover';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { slugProblem, type CommerceProblem, type CommerceSection } from '@/domain/common/CommerceChecks';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import TypedCopyOffer from '@/presentation/common/TypedCopyOffer.vue';

import CommerceCollections from '../CommerceCollections.vue';
import CommerceIdentity from '../CommerceIdentity.vue';
import CommerceImages from '../CommerceImages.vue';
import CommerceProducts from '../CommerceProducts.vue';
import CommerceReleases from '../CommerceReleases.vue';

const { t } = useUiLocale();

/** Edits one brand's commerce record: its products, identity, collections, image reviews and releases. */
defineOptions({ name: 'CommercePage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
const commerce = useCommerceDraft(props.access, props.workspace);
const { brandId, snapshot, blocked, dirty, kept, loading, problems } = commerce;

/** @internal The section buttons, in order. */
const sections: readonly { id: CommerceSection; label: string }[] = [
  { id: 'products', label: 'Products' },
  { id: 'identity', label: 'Brand identity' },
  { id: 'collections', label: 'Collections' },
  { id: 'images', label: 'Image review' },
  { id: 'releases', label: 'Publish & history' },
];
const section = ref<CommerceSection>('products');
const productId = ref('');
/** The public slug a new record starts under, proposed from the brand's name. */
const slug = ref('');
const slugError = ref('');
const brandName = computed(() => props.workspace.brands.value?.find((brand) => brand.id === brandId.value)?.name ?? '');
watch(
  brandName,
  (name) => {
    slug.value = slugify(name);
    slugError.value = '';
  },
  { immediate: true },
);

/** Runs `begin` under the proposed slug, or says what is wrong with it. */
function beginWith(begin: (slug: string) => unknown): void {
  slugError.value = slugProblem(slug.value) ?? '';
  if (!slugError.value) begin(slug.value);
}
/** Saves the record with the words a field still holds; nothing is written while nothing differs. */
function saveDraft(): void {
  handOverTyping();
  if (dirty.value) void commerce.save();
}
/** Brings a kept version back; one that holds a note alone opens where the note is typed. */
function restore(token: string): void {
  commerce.restoreKept(token);
  if (!dirty.value && commerce.releaseNote.value) section.value = 'releases';
}
/** Opens the section, and the product, a refused value belongs to. */
function open(problem: CommerceProblem): void {
  section.value = problem.section;
  if (problem.productId) productId.value = problem.productId;
}
</script>

<template>
  <section class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="sr-only">{{ t('Products & releases') }}</h1>
        <p class="text-muted-foreground">
          {{ t('Manage your products, identity and the catalogue your customers see.') }}
        </p>
      </div>
      <div class="flex flex-wrap items-end gap-3">
        <Button
          variant="outline"
          :is-disabled="blocked || dirty || !brandId"
          :is-loading="loading"
          @click="commerce.refresh"
          >{{ t('Refresh') }}</Button
        >
        <Field :label="t('Brand')" class="min-w-48">
          <DeskSelect
            v-model="brandId"
            :disabled="dirty || blocked"
            :label="t('Brand')"
            :options="[
              { value: '', label: t('Choose a brand') },
              ...(workspace.brands.value ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
            ]"
          />
        </Field>
      </div>
    </div>
    <p v-if="commerce.message.value" role="status" class="rounded-lg bg-muted p-3 text-sm">
      {{ t(commerce.message.value) }}
    </p>
    <TypedCopyOffer
      v-if="kept.length && workspace.canEdit.value && (snapshot || commerce.isEmpty.value)"
      :copies="kept"
      :saved-revision="commerce.saved.value?.revision ?? null"
      :typing="commerce.unsaved.value"
      :disabled="blocked"
      @restore="restore"
      @discard="commerce.discardKept"
    />
    <p v-if="!brandId" class="empty-state">{{ t('Create a brand in Brands to begin.') }}</p>
    <ContentSkeleton v-else-if="loading && !snapshot" variant="form" :label="t('Loading brand records…')" />
    <p v-else-if="commerce.unavailable.value" class="query-label" role="status">
      {{ t('Product library unavailable') }}
    </p>
    <section v-else-if="commerce.isEmpty.value" class="workspace-card space-y-4 p-7">
      <h2 class="text-xl font-semibold">{{ t('Start this brand’s product library') }}</h2>
      <p>{{ t('Records remain private until an owner publishes a release.') }}</p>
      <template v-if="workspace.canEdit.value">
        <Field
          :label="t('Public slug')"
          :helper="t('Names the brand in its public addresses. Fixed after first publication.')"
          :error="t(slugError)"
          class="max-w-sm"
        >
          <TextInput v-model="slug" :maxlength="100" autocapitalize="none" autocomplete="off" spellcheck="false" />
        </Field>
        <div class="flex flex-wrap gap-3">
          <Button :is-disabled="blocked" @click="beginWith(commerce.start)">{{ t('Start an empty draft') }}</Button
          ><Button
            v-if="workspace.canApprove.value"
            variant="outline"
            :is-disabled="blocked"
            @click="beginWith(commerce.adoptPreserved)"
            >{{ t('Adopt preserved Ocharo records') }}</Button
          >
        </div>
      </template>
      <p class="text-sm text-muted-foreground">
        {{
          t(
            'Adoption preserves original product IDs, copy, prices, collections and image hashes. Every image starts awaiting publication review.',
          )
        }}
      </p>
    </section>
    <div v-if="snapshot" class="space-y-6" :aria-busy="loading">
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted p-4" data-save-bar>
        <div>
          <b>{{ snapshot.products.length }}</b> {{ t('products ·') }} <b>{{ snapshot.collections.length }}</b>
          {{ t('collections · Draft') }} {{ commerce.revision.value ?? t('unsaved') }}
          <!-- Both keep their place while clean, so the first edit moves nothing under the press that saves it. -->
          <span :class="{ invisible: !dirty }" data-unsaved>{{ t('· Unsaved changes') }}</span>
        </div>
        <div v-if="workspace.canEdit.value" class="flex flex-wrap gap-3">
          <Button variant="ghost" :class="{ invisible: !dirty }" :is-disabled="blocked" @click="commerce.discard">{{
            t('Discard changes')
          }}</Button
          ><Button :is-disabled="blocked || !(dirty || hasTypedWords)" @click="saveDraft">{{ t('Save draft') }}</Button>
        </div>
      </div>
      <section v-if="problems.length" role="alert" class="space-y-2 rounded-xl border border-border p-4" data-problems>
        <h2 class="text-sm font-semibold">{{ t('Correct these before saving') }}</h2>
        <ul class="space-y-1">
          <li v-for="problem in problems" :key="problem.field">
            <button
              type="button"
              class="min-h-11 text-left text-sm text-destructive underline-offset-4 hover:underline sm:min-h-0"
              @click="open(problem)"
            >
              <b>{{ t(problem.subject) }}:</b> {{ t(problem.message) }}
            </button>
          </li>
        </ul>
      </section>
      <nav :aria-label="t('Brand review')" class="flex flex-wrap gap-x-2 gap-y-3">
        <Button
          v-for="item in sections"
          :key="item.id"
          size="sm"
          :variant="section === item.id ? 'soft' : 'ghost'"
          :aria-pressed="section === item.id"
          @click="section = item.id"
          >{{ t(item.label) }}</Button
        >
      </nav>
      <CommerceProducts
        v-if="section === 'products'"
        v-model:product-id="productId"
        :commerce="commerce"
        :workspace="workspace"
      />
      <CommerceIdentity v-else-if="section === 'identity'" :commerce="commerce" :workspace="workspace" />
      <CommerceCollections
        v-else-if="section === 'collections'"
        :commerce="commerce"
        :can-edit="workspace.canEdit.value"
      />
      <CommerceImages v-else-if="section === 'images'" :commerce="commerce" :workspace="workspace" />
      <CommerceReleases v-else :commerce="commerce" :workspace="workspace" />
    </div>
  </section>
</template>
