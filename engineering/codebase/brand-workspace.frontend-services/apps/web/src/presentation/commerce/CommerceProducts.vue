<script setup lang="ts">
import { computed, ref } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import type { CommerceDraftControls } from '@/application/common/hooks/UseCommerceDraft';
import { requestConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { productReviewIssueCount, unconfirmedProductLocales } from '@/domain/commerce/ProductReview';
import { productIdProblem } from '@/domain/common/CommerceChecks';
import { editionsShowing, newProduct, removeProduct } from '@/domain/common/CommerceEditing';
import type { Product } from '@/domain/common/models/Commerce';

import LibraryImageSelect from './LibraryImageSelect.vue';
import ProductEditor from './ProductEditor.vue';

const { t } = useUiLocale();

/** Lists a brand's products and edits the chosen one; a member who may only read can still open each. */
defineOptions({ name: 'CommerceProducts' });
const props = defineProps<{ commerce: CommerceDraftControls; workspace: WorkspaceControls }>();
const productId = defineModel<string>('productId', { required: true });
const { snapshot, locked } = props.commerce;

const products = computed(() => snapshot.value?.products ?? []);
/** The chosen product; the first one until a choice is made, or once the choice is gone. */
const selected = computed(
  () => products.value.find((item) => item.document.id === productId.value) ?? products.value[0] ?? null,
);
const nameOf = (product: Product) =>
  product.document.locales.en.name || product.document.locales.uz.name || product.document.id;
/** The catalogue editions that keep the chosen product in the record. */
const editions = computed(() =>
  snapshot.value && selected.value ? editionsShowing(snapshot.value, selected.value.document.id) : [],
);

const newId = ref('');
const newIdError = ref('');
function add(): void {
  const id = newId.value.trim();
  newIdError.value = productIdProblem(id, products.value) ?? '';
  if (newIdError.value) return;
  props.commerce.edit((draft) => draft.products.push(newProduct(id, draft.products.length)));
  productId.value = id;
  newId.value = '';
}
/** Edits the chosen product inside the working copy. */
function change(edit: (product: Product) => void): void {
  const id = selected.value?.document.id;
  props.commerce.edit((draft) => {
    const product = draft.products.find((item) => item.document.id === id);
    if (product) edit(product);
  });
}
function replace(next: Product): void {
  props.commerce.edit((draft) => {
    const index = draft.products.findIndex((item) => item.document.id === next.document.id);
    if (index >= 0) draft.products[index] = next;
  });
}
async function remove(product: Product): Promise<void> {
  const accepted = await requestConfirmation(
    t('Remove {name} from this brand? Its wording, prices and image choices leave the draft.', {
      name: nameOf(product),
    }),
    { confirmLabel: t('Remove product') },
  );
  if (accepted) props.commerce.edit((draft) => removeProduct(draft, product.document.id));
}

const libraryId = ref('');
const attachError = ref('');
async function attach(): Promise<void> {
  const media = props.workspace.media.value?.find((item) => item.id === libraryId.value);
  if (!media || !selected.value) return;
  const { id, media: images } = selected.value.document;
  attachError.value = images.some((image) => image.id === media.id) ? 'This product already has this image.' : '';
  if (attachError.value) return;
  const attached = await props.commerce.attach(media, (draft) => {
    draft.products
      .find((item) => item.document.id === id)
      ?.document.media.push({
        id: media.id,
        role: 'photo',
        fileName: media.fileName,
        contentType: media.contentType,
        byteLength: media.byteLength,
        sha256: media.sha256,
        width: null,
        height: null,
        hasPreview: false,
        alt: null,
        sourcePath: null,
      });
  });
  if (attached) libraryId.value = '';
}
</script>

<template>
  <div class="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
    <aside class="min-w-0 space-y-3">
      <form v-if="workspace.canEdit.value" @submit.prevent="add">
        <fieldset :disabled="locked" class="min-w-0 space-y-3">
          <Field :label="t('New product ID')" :error="t(newIdError)">
            <TextInput
              v-model="newId"
              :placeholder="t('e.g. nimcha-v08')"
              :maxlength="120"
              autocapitalize="none"
              autocomplete="off"
              spellcheck="false"
            />
          </Field>
          <Button type="submit" variant="outline" size="sm" :is-disabled="locked || !newId.trim()">{{
            t('Add product')
          }}</Button>
        </fieldset>
      </form>
      <button
        v-for="item in products"
        :key="item.document.id"
        type="button"
        class="block w-full rounded-xl border p-4 text-left"
        :class="selected?.document.id === item.document.id ? 'border-primary bg-muted' : 'border-border'"
        :aria-pressed="selected?.document.id === item.document.id"
        @click="productId = item.document.id"
      >
        <b class="block break-words">{{ nameOf(item) }}</b
        ><span class="text-xs text-muted-foreground">{{ item.document.id }} · {{ t(item.document.status) }}</span
        ><span v-if="productReviewIssueCount(item)" class="mt-2 block text-xs font-medium text-destructive">{{
          t('{count} review issues', { count: productReviewIssueCount(item) })
        }}</span
        ><span v-if="unconfirmedProductLocales(item).length" class="mt-1 block text-xs text-muted-foreground"
          >{{ t('Unconfirmed') }}: {{ unconfirmedProductLocales(item).join(', ') }}</span
        >
      </button>
    </aside>
    <article v-if="selected" class="workspace-card min-w-0 space-y-5 p-4 sm:p-6">
      <header>
        <h2 class="break-words text-xl font-semibold">{{ selected.document.id }}</h2>
        <p class="text-xs text-muted-foreground">
          {{ t('Stable ID · Product revision') }} {{ selected.revision
          }}<span v-if="selected.sourceRevision">
            {{ t('· Imported source revision') }} {{ selected.sourceRevision }}</span
          >
        </p>
      </header>
      <ProductEditor
        :product="selected"
        :disabled="locked"
        :can-approve="workspace.canApprove.value"
        :image-of="commerce.imageOf"
        :problem-at="commerce.problemAt"
        @update:product="replace"
      />
      <fieldset :disabled="locked" class="min-w-0 space-y-5">
        <div v-if="workspace.canEdit.value" class="space-y-2">
          <div class="flex flex-wrap items-center gap-3">
            <LibraryImageSelect
              v-model="libraryId"
              :workspace="workspace"
              :label="t('Image from media library')"
              :placeholder="t('Choose an uploaded image')"
              :disabled="locked"
            /><Button size="sm" variant="outline" :is-disabled="locked || !libraryId" @click="attach">{{
              t('Attach image')
            }}</Button>
          </div>
          <p v-if="attachError" role="alert" class="form-error">{{ t(attachError) }}</p>
        </div>
        <Field :label="t('Private notes')">
          <TextAreaInput
            :model-value="selected.document.notes ?? ''"
            :rows="2"
            @update:model-value="(value) => change((product) => (product.document.notes = value || null))"
          />
        </Field>
        <section v-if="selected.document.issues.length" class="space-y-2">
          <h3 class="font-semibold">{{ t('Product checks') }}</h3>
          <label v-for="(issue, index) in selected.document.issues" :key="issue.id" class="flex gap-2"
            ><input
              type="checkbox"
              :checked="issue.status === 'resolved'"
              @change="
                change(
                  (product) =>
                    (product.document.issues[index]!.status = ($event.target as HTMLInputElement).checked
                      ? 'resolved'
                      : 'open'),
                )
              "
            />{{ issue.question }}</label
          >
          <p class="text-xs text-muted-foreground">
            {{ t('These are unresolved product facts, not customer FAQs. Resolve them before publication.') }}
          </p>
        </section>
        <footer v-if="workspace.canEdit.value" class="space-y-2 border-t border-border pt-5">
          <Button
            size="sm"
            variant="outline"
            tone="danger"
            :is-disabled="locked || editions.length > 0"
            @click="remove(selected)"
            >{{ t('Remove product') }}</Button
          >
          <p v-if="editions.length" class="text-sm text-muted-foreground">
            {{
              t('Catalogue editions show this product: {editions}. Set its status to Archived to retire it instead.', {
                editions: editions.join(', '),
              })
            }}
          </p>
        </footer>
      </fieldset>
    </article>
    <p v-else class="editor-prompt">{{ t('Select a product or add its stable ID.') }}</p>
  </div>
</template>
