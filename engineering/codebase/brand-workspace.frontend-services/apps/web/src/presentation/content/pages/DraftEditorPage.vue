<script setup lang="ts">
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';
import TypedCopyOffer from '@/presentation/common/TypedCopyOffer.vue';
import { notifyError, requestConfirmation, useErrorToast } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { formatDeskDate } from '@/domain/common/DeskDates';
import { mediaImage } from '@/domain/common/StoredImages';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { RouterLink } from 'vue-router';

import { formatBytes } from '@wod-sdk-beta/fe/foundation/formatters';
import { AppErrorFactory, ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useAppForm } from '@wod-sdk-beta/fe/forms-engine/house';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { useSaveOver } from '@/application/common/hooks/UseSaveOver';
import { useTypedCopy } from '@/application/common/hooks/UseTypedCopy';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { isDraftInput, type Draft, type DraftInput, type ManualExport } from '@/domain/common/models/Workspace';
import { isSameJson } from '@/domain/common/JsonValues';
import { draftDifferences } from '@/domain/common/TextDifferences';
import { isRecord } from '@/domain/common/WireGuards';

const { t, uiLocale } = useUiLocale();

/** Edits a detached draft buffer and acts only on exact saved revisions. */
defineOptions({ name: 'DraftEditorPage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
const saved = shallowRef<Draft | null>(props.workspace.draft.value ?? null);
const actionError = ref<string | null>(null);
useErrorToast(actionError);
const actionName = ref('');
/** Somebody saved meanwhile; the newest revision is offered in place of what is on screen. */
const conflicted = ref(false);
const reloading = ref(false);
const revokeReason = ref('');
const revoking = ref(false);
const prepared = shallowRef<ManualExport | null>(null);
const exportKey = ref<string | null>(null);
const controller = new AbortController();
const { saveOver } = useSaveOver(props.access);
const orgId = props.workspace.organization.value!.id;
/** Edits wait while a write or a reload runs, and stay closed to a viewer. */
const locked = computed(() => props.access.busy.value || reloading.value || !props.workspace.canEdit.value);

/** @internal Produces detached form values from the saved immutable revision. */
function inputOf(draft: Draft | null): DraftInput {
  return draft
    ? {
        brandId: draft.brandId,
        title: draft.title,
        caption: draft.caption,
        language: draft.language,
        destination: draft.destination,
        sourceNotes: draft.sourceNotes,
        mediaIds: draft.media.map((item) => item.id),
      }
    : {
        brandId: props.workspace.brands.value?.[0]?.id ?? '',
        title: '',
        caption: '',
        language: 'en',
        destination: '',
        sourceNotes: '',
        mediaIds: [],
      };
}
/** What the form holds now: its fields stay open while a revision is read. */
function typedNow(): DraftInput {
  return { ...form.values };
}
const form = useAppForm<DraftInput>(() => ({
  defaultValues: inputOf(saved.value),
  isDisabled: locked.value,
  onSubmit: async (values, { signal }) => {
    actionError.value = '';
    conflicted.value = false;
    const id = saved.value?.id;
    let sent = values;
    const result = await saveOver({
      revision: revision.value,
      send: (named) => {
        sent = typedNow();
        return props.workspace.saveDraft(sent, id ? { id, revision: named ?? 0 } : null, signal);
      },
      readNewest: () => props.workspace.reloadDraft(id!, signal),
      differences: (newest) => draftDifferences(typedNow(), inputOf(newest), newest.status),
      isUntouched: () => isSameJson(typedNow(), inputOf(saved.value)),
    });
    if (!result) {
      // A no keeps the text on screen, over the revision it was typed over.
      conflicted.value = true;
      return ResultExtensions.fail(AppErrorFactory.cancelled());
    }
    if (result.ok) {
      // What was typed since the text went out stays on top of the answer, unsaved.
      const now = typedNow();
      const typedSince = (Object.keys(now) as (keyof DraftInput)[]).filter(
        (part) => !isSameJson(now[part], sent[part]),
      );
      settle();
      saved.value = result.value;
      form.reset(inputOf(result.value));
      for (const part of typedSince) form.setValue(part, now[part]);
      prepared.value = null;
      exportKey.value = null;
      // A new draft moves to its own address once leaving loses nothing.
      if (!props.workspace.draft.value && !typedSince.length) {
        props.access.setDirty(false);
        props.access.navigate(`/organizations/${orgId}/drafts/${result.value.id}`);
      }
    } else {
      conflicted.value = result.failure.status === 409 && saved.value !== null;
      actionError.value = failureMessage(result.failure);
    }
    return result;
  },
}));
/** Something typed here is in no saved revision yet. */
const unsaved = computed(() => form.state.isDirty || revokeReason.value.length > 0);
/** The revision a restored text was typed over; `undefined` while the text was typed over the saved one. */
const restoredRevision = ref<number | null>();
/** The revision a save names, so somebody else's changes since the text was typed are never written over. */
const revision = computed(() =>
  restoredRevision.value === undefined ? (saved.value?.revision ?? null) : restoredRevision.value,
);
watch(
  () => form.state.isDirty,
  (isDirty) => {
    if (!isDirty) restoredRevision.value = undefined;
  },
  { flush: 'sync' },
);
/** @internal Everything typed on this page: the form once it differs from the saved draft, and a reason to revoke. */
interface TypedDraft {
  readonly input: DraftInput | null;
  readonly revokeReason: string;
}
const { offered, restore, discard, settle } = useTypedCopy<TypedDraft>(props.access, orgId, {
  place: () => `draft:${saved.value?.id ?? 'new'}`,
  typed: () =>
    unsaved.value
      ? {
          value: { input: form.state.isDirty ? { ...form.values } : null, revokeReason: revokeReason.value },
          revision: revision.value,
        }
      : null,
  show({ value, revision: typedOver }) {
    const input = value.input ?? inputOf(saved.value);
    for (const field of Object.keys(input) as (keyof DraftInput)[]) form.setValue(field, input[field]);
    restoredRevision.value = form.state.isDirty ? typedOver : undefined;
    revokeReason.value = value.revokeReason;
    revoking.value = value.revokeReason !== '';
  },
  isValue: (value): value is TypedDraft =>
    isRecord(value) && (value.input === null || isDraftInput(value.input)) && typeof value.revokeReason === 'string',
});
const selectedBytes = computed(() =>
  (props.workspace.media.value ?? [])
    .filter((m) => form.values.mediaIds.includes(m.id))
    .reduce((sum, m) => sum + m.byteLength, 0),
);
const actionDisabled = computed(
  () => props.access.busy.value || reloading.value || form.state.isDirty || !saved.value || conflicted.value,
);
const downloadUrl = computed(() => {
  if (!prepared.value) return null;
  const expected = `/api/organizations/${orgId}/exports/${prepared.value.id}/download`;
  try {
    const url = new URL(prepared.value.downloadUrl, window.location.origin);
    return url.origin === window.location.origin && url.pathname === expected && !url.search && !url.hash
      ? expected
      : null;
  } catch {
    return null;
  }
});
watch(
  () => form.state.submitError,
  (error) => {
    if (error && !actionError.value && !conflicted.value)
      notifyError('The service could not complete this request. Your edits are still here; try again.');
  },
);
watch(prepared, (value) => {
  if (value && !downloadUrl.value)
    notifyError('The service returned an unexpected download location.', 'draft-export-location');
});
watch(unsaved, (dirty) => props.access.setDirty(dirty), { flush: 'sync' });
// A newer read of the open draft, such as the top bar's Refresh, replaces the form while nothing in it is unsaved.
watch(
  () => props.workspace.draft.value,
  (latest) => {
    const current = saved.value;
    if (!latest || !current || latest.id !== current.id || latest.revision < current.revision) return;
    if (!unsaved.value && !form.state.isSubmitting) adopt(latest);
  },
);
onScopeDispose(() => {
  controller.abort();
  props.access.setDirty(false);
});

/** Shows `latest` as the saved revision, dropping what belonged to an older one. */
function adopt(latest: Draft): void {
  if (latest.revision !== saved.value?.revision || latest.status !== saved.value.status) {
    prepared.value = null;
    exportKey.value = null;
  }
  revoking.value = false;
  revokeReason.value = '';
  conflicted.value = false;
  saved.value = latest;
  form.reset(inputOf(latest));
}
/** Replaces the form with the latest saved revision, asking first when that would lose edits. */
async function reloadLatest(): Promise<void> {
  const current = saved.value;
  if (!current || reloading.value || props.access.busy.value) return;
  if (
    unsaved.value &&
    !(await requestConfirmation(t('Discard unsaved changes and load the latest version?'), {
      confirmLabel: t('Discard changes'),
    }))
  )
    return;
  reloading.value = true;
  const result = await props.workspace.reloadDraft(current.id, controller.signal);
  reloading.value = false;
  if (result.ok) {
    settle();
    adopt(result.value);
  } else notifyError(failureMessage(result.failure), 'draft-reload');
}
function toggleMedia(id: string): void {
  if (locked.value) return;
  const selected = form.values.mediaIds;
  form.setValue('mediaIds', selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
}
async function transition(action: 'request-review' | 'approve' | 'revoke-approval'): Promise<void> {
  if (actionDisabled.value || !saved.value) return;
  actionError.value = '';
  actionName.value = action;
  const result = await props.workspace.transition(action, saved.value, revokeReason.value, controller.signal);
  actionName.value = '';
  if (result.ok) {
    settle();
    saved.value = result.value;
    revoking.value = false;
    revokeReason.value = '';
    prepared.value = null;
    exportKey.value = null;
  } else {
    actionError.value = failureMessage(result.failure);
    conflicted.value = result.failure.status === 409;
  }
}
async function prepareExport(): Promise<void> {
  if (actionDisabled.value || !saved.value) return;
  exportKey.value ??= crypto.randomUUID();
  actionError.value = '';
  actionName.value = 'export';
  const result = await props.workspace.createExport(saved.value, exportKey.value, controller.signal);
  actionName.value = '';
  if (result.ok) prepared.value = result.value;
  else {
    actionError.value = failureMessage(result.failure);
    conflicted.value = result.failure.status === 409;
  }
}
</script>

<template>
  <div class="mb-7 flex flex-wrap items-center justify-between gap-4">
    <div>
      <h1 class="sr-only">{{ t(saved ? 'Prepare your content' : 'A new draft') }}</h1>
      <p class="text-sm text-muted-foreground">
        {{ saved ? t('Saved revision {revision}', { revision: saved.revision }) : t('Not saved yet')
        }}<span v-if="form.state.isDirty"> {{ t('· Unsaved changes') }}</span>
      </p>
    </div>
    <Button as-child variant="outline"
      ><RouterLink :to="`/organizations/${orgId}/content`">{{ t('All drafts') }}</RouterLink></Button
    >
  </div>
  <TypedCopyOffer
    v-if="offered.length && workspace.canEdit.value"
    :copies="offered"
    :saved-revision="saved?.revision ?? null"
    :typing="unsaved"
    :disabled="locked"
    @restore="restore"
    @discard="discard"
  />
  <div class="grid items-start gap-7 xl:grid-cols-[1.65fr_1fr]">
    <form class="workspace-card space-y-6 p-6 sm:p-8" @submit.prevent="form.handleSubmit($event)">
      <div class="grid gap-5 sm:grid-cols-2">
        <Field :label="t('Brand')" is-required :field="form.field('brandId')" v-slot="{ field: f }">
          <DeskSelect
            v-model="f.value"
            required
            :disabled="locked"
            @blur="f.onBlur"
            :label="t('Brand')"
            :options="[
              { value: '' as const, label: t('Choose a brand'), disabled: true },
              ...(workspace.brands.value ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
            ]"
          />
        </Field>
        <Field
          :label="t('Language')"
          :helper="t('For example uz, uz-Latn, ru, or en.')"
          is-required
          :field="form.field('language')"
          v-slot="{ field: f }"
        >
          <TextInput
            v-model="f.value"
            is-required
            :maxlength="35"
            pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*"
            @blur="f.onBlur"
          />
        </Field>
      </div>
      <Field :label="t('Working title')" is-required :field="form.field('title')" v-slot="{ field: f }">
        <TextInput v-model="f.value" is-required :maxlength="200" @blur="f.onBlur" />
      </Field>
      <Field :label="t('Caption')" is-required :field="form.field('caption')" v-slot="{ field: f }">
        <TextAreaInput v-model="f.value" is-required :maxlength="10000" :rows="9" @blur="f.onBlur" />
      </Field>
      <Field
        :label="t('Intended destination')"
        :helper="t('For example Instagram feed or Telegram channel.')"
        is-required
        :field="form.field('destination')"
        v-slot="{ field: f }"
      >
        <TextInput v-model="f.value" is-required :maxlength="200" @blur="f.onBlur" />
      </Field>
      <Field
        :label="t('Source notes')"
        :helper="
          t('Record the facts and source records behind this copy. A render is not evidence of a finished product.')
        "
        :field="form.field('sourceNotes')"
        v-slot="{ field: f }"
      >
        <TextAreaInput v-model="f.value" :maxlength="4000" :rows="4" @blur="f.onBlur" />
      </Field>
      <fieldset class="space-y-4" :disabled="locked">
        <legend class="mb-2 font-medium">{{ t('Images for this revision') }}</legend>
        <p class="text-sm text-muted-foreground">
          {{ t('Selection order becomes package order. Up to 10 images and 25 MiB combined.') }}
        </p>
        <div class="grid max-h-96 gap-3 overflow-y-auto sm:grid-cols-2">
          <label
            v-for="asset in workspace.media.value"
            :key="asset.id"
            class="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-3"
            ><input
              type="checkbox"
              :checked="form.values.mediaIds.includes(asset.id)"
              :disabled="
                !form.values.mediaIds.includes(asset.id) &&
                (form.values.mediaIds.length >= 10 || selectedBytes + asset.byteLength > 25 * 1024 * 1024)
              "
              @change="toggleMedia(asset.id)"
            /><ThumbnailImage
              :image="mediaImage(orgId, asset.id)"
              alt=""
              class="size-12 shrink-0 rounded bg-muted object-cover"
              width="48"
              height="48"
            /><span class="min-w-0 break-all text-xs"
              >{{ asset.fileName
              }}<span v-if="form.values.mediaIds.includes(asset.id)" class="mt-1 block text-primary"
                >{{ t('Order') }} {{ form.values.mediaIds.indexOf(asset.id) + 1 }}</span
              ></span
            ></label
          >
        </div>
        <p v-if="!workspace.media.value?.length" class="text-sm text-muted-foreground">
          {{ t('No images available. You can save a text-only draft, then add originals through Media.') }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ form.values.mediaIds.length }} {{ t('selected ·') }} {{ formatBytes(selectedBytes, { binary: true }) }}
        </p>
      </fieldset>
      <div class="flex flex-wrap gap-3">
        <Button
          v-if="workspace.canEdit.value"
          type="submit"
          :is-loading="form.state.isSubmitting"
          :is-disabled="access.busy.value || reloading"
          >{{ t('Save revision') }}</Button
        ><Button
          v-if="conflicted"
          variant="outline"
          :is-loading="reloading"
          :is-disabled="access.busy.value"
          @click="reloadLatest"
          >{{ t('Reload latest version') }}</Button
        >
      </div>
      <p class="text-xs leading-5 text-muted-foreground">
        {{
          t(
            'Saving creates a new immutable revision and clears its current review and approval. Unsaved changes are never included in review or export.',
          )
        }}
      </p>
    </form>

    <aside class="space-y-5" :aria-label="t('Review and manual export')">
      <section class="workspace-card space-y-5 p-6">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">{{ t('Review the saved revision') }}</h2>
          <InertPill :variant="saved?.status === 'approved' ? 'success' : 'neutral'">{{
            t(saved?.status ?? 'Unsaved')
          }}</InertPill>
        </div>
        <p v-if="!saved" class="text-sm leading-6 text-muted-foreground">
          {{ t('Save this draft before requesting review.') }}
        </p>
        <template v-else
          ><p class="text-sm leading-6">
            {{ t('Actions apply to revision') }} <b>{{ saved.revision }}</b
            >{{ t(': its exact caption, language, destination, source notes, and selected image bytes.') }}
          </p>
          <p v-if="form.state.isDirty" class="text-sm text-warning-soft-foreground">
            {{ t('Save your changes before continuing with review or export.') }}
          </p>
          <p v-if="saved.requestedReviewRevision" class="text-sm text-muted-foreground">
            {{ t('Review requested for revision') }} {{ saved.requestedReviewRevision }}.
          </p>
          <div v-if="saved.approval" class="rounded-xl bg-success-soft p-4 text-sm text-success-soft-foreground">
            <p>{{ t('Revision') }} {{ saved.approval.revision }} {{ t('approved.') }}</p>
            <p class="mt-2">
              {{ t('Approved by') }}
              {{
                saved.approval.approvedBy === access.session.value?.user?.id
                  ? `${access.session.value.user.displayName} (you)`
                  : 'an organization owner'
              }}.
            </p>
            <time class="mt-2 block" :datetime="saved.approval.approvedAtUtc">{{
              formatDeskDate(saved.approval.approvedAtUtc, uiLocale)
            }}</time>
            <details class="mt-3 text-xs">
              <summary>{{ t('Audit reference') }}</summary>
              <p class="mt-2 break-all">{{ t('Operator') }} {{ saved.approval.approvedBy }}</p>
            </details>
          </div>
          <Button
            v-if="workspace.canEdit.value && saved.status === 'draft'"
            :is-disabled="actionDisabled"
            :is-loading="actionName === 'request-review'"
            @click="transition('request-review')"
            >{{ t('Request review') }}</Button
          >
          <template v-if="workspace.canApprove.value && saved.status === 'in-review'"
            ><p class="text-xs leading-5 text-muted-foreground">
              {{ t('Owners may approve their own work in this initial workflow. Your operator identity is recorded.') }}
            </p>
            <Button :is-disabled="actionDisabled" :is-loading="actionName === 'approve'" @click="transition('approve')"
              >{{ t('Approve revision') }} {{ saved.revision }}</Button
            ></template
          >
          <p v-if="!workspace.canApprove.value && saved.status === 'in-review'" class="text-sm text-muted-foreground">
            {{ t('An organization owner can approve this revision.') }}
          </p>
          <Button
            v-if="workspace.canApprove.value && saved.status === 'approved' && !revoking"
            variant="outline"
            :is-disabled="actionDisabled"
            @click="revoking = true"
            >{{ t('Revoke approval') }}</Button
          >
          <form v-if="revoking" class="space-y-3" @submit.prevent="transition('revoke-approval')">
            <Field :label="t('Reason for revocation')"
              ><TextAreaInput
                v-model="revokeReason"
                is-required
                :maxlength="1000"
                :is-disabled="access.busy.value" /></Field
            ><Button
              type="submit"
              variant="outline"
              :is-disabled="actionDisabled || !revokeReason.trim()"
              :is-loading="actionName === 'revoke-approval'"
              >{{ t('Confirm revocation') }}</Button
            >
          </form>
        </template>
      </section>
      <section class="workspace-card space-y-4 p-6">
        <p class="eyebrow">{{ t('Manual handoff') }}</p>
        <h2 class="text-lg font-semibold">{{ t('Prepare an approved package') }}</h2>
        <p class="text-sm leading-6 text-muted-foreground">
          {{
            t(
              'The ZIP contains caption.txt, a source manifest, and the selected original media. Preparation does not confirm download or publication.',
            )
          }}
        </p>
        <Button
          v-if="workspace.canEdit.value"
          :is-disabled="actionDisabled || saved?.status !== 'approved'"
          :is-loading="actionName === 'export'"
          @click="prepareExport"
          >{{ t('Prepare ZIP') }}</Button
        >
        <div v-if="prepared" class="rounded-xl bg-muted p-4 text-sm">
          <p role="status">{{ t('Package prepared from revision') }} {{ prepared.revision }}.</p>
          <Button v-if="downloadUrl" as-child variant="outline" class="mt-3" :is-disabled="access.busy.value"
            ><a :href="downloadUrl">{{ t('Download approved ZIP') }}</a></Button
          >
          <p v-else class="mt-3 text-sm text-muted-foreground">
            {{ t('Download unavailable. Prepare the package again to retry.') }}
          </p>
          <p class="mt-3 text-xs text-muted-foreground">
            {{ t('Publication remains unverified. Prepared copies cannot be recalled.') }}
          </p>
        </div>
      </section>
    </aside>
  </div>
</template>
