import { computed, ref, shallowRef } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { useChangesRefresh } from '../releases/UseReleaseChanges';
import { useUiLocale } from '../shared/UseUiLocale';
import type {
  MediaRole,
  ProductDetail,
  ProductInput,
  ProductLocale,
  RevisionSummary,
} from '../../domain/catalogue/CatalogueModels';
import { activationProblem, emptyLocale, tierProblem, toInput } from '../../domain/catalogue/CatalogueRules';
import {
  catalogueLanguages,
  ensureProductLocale,
  productLocale,
  type CatalogueLanguage,
} from '../../domain/catalogue/CatalogueLanguages';
import { catalogueApi, describeFailure, describeRefusal, ProblemReasonExtensions } from '../../integration/catalogue';
import { useCatalogueStore } from './CatalogueStore';
import { ProductInputExtensions } from './ProductInputExtensions';

/** Represents a save that met another: the content both sides started from, and the saved product. */
export interface ProductConflict {
  readonly base: ProductInput;
  readonly theirs: ProductDetail;
}

/** Represents unsaved edits with the content they started from. */
export interface ProductEdits {
  readonly base: ProductInput;
  readonly input: ProductInput;
}

/** Defines the authored fields of a language's copy. */
export type CopyField = Exclude<keyof ProductLocale, 'status'>;

/** Edits one product: load, dirty tracking, revision-checked save, images, history and restore. */
export function useProductEditor() {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const refreshChanges = useChangesRefresh();
  const detail = shallowRef<ProductDetail | null>(null);
  const draft = ref<ProductInput | null>(null);
  const baseline = ref('');
  const saving = ref(false);
  const uploading = ref(false);
  const history = shallowRef<RevisionSummary[]>([]);
  const isNew = ref(false);
  const conflict = shallowRef<ProductConflict | null>(null);

  const dirty = computed(() => draft.value !== null && JSON.stringify(draft.value) !== baseline.value);
  const differences = computed(() => {
    const met = conflict.value;
    if (!met || !draft.value) return [];
    return ProductInputExtensions.differences(met.base, draft.value, toInput(met.theirs.document, met.theirs.revision));
  });
  const problems = computed(() => {
    const value = draft.value;
    if (!value) return [];
    const list: string[] = [];
    if (value.pricing) {
      const tiers = tierProblem(value.pricing.tiers);
      if (tiers) list.push(t(tiers));
    }
    if (value.status === 'active') {
      const media =
        detail.value?.document.media
          .filter((m) => value.media?.some((x) => x.id === m.id && x.isActive !== false))
          .map((m) => ({ ...m, isActive: true })) ?? [];
      const reason = activationProblem({ locales: value.locales, media });
      if (reason) list.push(t(reason));
    }
    for (const { code } of catalogueLanguages)
      if (
        productLocale(value.locales, code)?.status === 'approved' &&
        !productLocale(value.locales, code)?.name?.trim()
      )
        list.push(t('Approved {language} copy needs a name.', { language: code.toUpperCase() }));
    return list;
  });

  function adopt(next: ProductDetail) {
    detail.value = next;
    draft.value = toInput(next.document, next.revision);
    baseline.value = JSON.stringify(draft.value);
    isNew.value = false;
    conflict.value = null;
  }

  /** Reads the product and what is not public yet again, after the API accepted a save. */
  async function refreshAcknowledged(next: ProductDetail) {
    void refreshChanges();
    const fresh = await catalogueApi.getProduct(next.document.id);
    // Retain the server receipt if projection refresh fails: never retry a durable create automatically.
    adopt(fresh.ok ? fresh.value : next);
    return fresh.ok ? null : describeFailure(fresh.failure, t);
  }

  async function loadHistory() {
    if (!detail.value) return;
    const result = await catalogueApi.revisions(detail.value.document.id);
    if (result.ok) history.value = result.value;
  }

  /** The content the draft started from. */
  function base(): ProductInput {
    return JSON.parse(baseline.value) as ProductInput;
  }

  /** Reads the newer product a stale write met; null for any other refusal, or when it could not be read. */
  async function readNewer(failure: ApiFailure, id: string) {
    if (!ProblemReasonExtensions.isStale(failure)) return null;
    const current = await catalogueApi.getProduct(id);
    return current.ok ? current.value : null;
  }

  /** Shows the saved product after an image or a restore lost to another write; these start with nothing unsaved. */
  async function reloadAfter(failure: ApiFailure, shown: ProductDetail): Promise<boolean> {
    const newer = await readNewer(failure, shown.document.id);
    if (newer) adopt(newer);
    return newer !== null;
  }

  const newerShown = () => t('This product changed elsewhere; the latest version is shown. Try again.');

  return {
    detail,
    draft,
    dirty,
    saving,
    uploading,
    history,
    isNew,
    problems,
    conflict,
    differences,
    base,
    async load(id: string) {
      const result = await catalogueApi.getProduct(id);
      if (!result.ok) {
        store.fail(describeFailure(result.failure, t));
        return false;
      }
      adopt(result.value);
      await loadHistory();
      return true;
    },
    /** Opens a blank draft of `garmentType`, sized by the catalogue's size preset. */
    startNew(garmentType: string, sizePreset: readonly string[] = []) {
      detail.value = null;
      history.value = [];
      isNew.value = true;
      conflict.value = null;
      draft.value = {
        garmentType,
        status: 'draft',
        sortOrder: 0,
        sizes: [...sizePreset],
        fabricCodes: [],
        decorationCodes: [],
        tags: [],
        locales: { uz: emptyLocale(), ru: emptyLocale(), en: emptyLocale() },
        pricing: null,
        issues: [],
        notes: null,
      };
      baseline.value = JSON.stringify(draft.value);
    },
    /** Writes changed fields into the draft. */
    update(fields: Partial<ProductInput>) {
      if (draft.value) Object.assign(draft.value, fields);
    },
    /** Writes one field of a language's copy, which then needs review; the first text in a language creates it. */
    updateCopy(code: CatalogueLanguage, field: CopyField, value: string) {
      const locales = draft.value?.locales;
      if (!locales || (!value && !productLocale(locales, code))) return;
      const copy = ensureProductLocale(locales, code);
      copy[field] = value;
      copy.status = 'draft';
    },
    /** Confirms or reopens a language's copy. */
    updateCopyApproval(code: CatalogueLanguage, approved: boolean) {
      const copy = draft.value && productLocale(draft.value.locales, code);
      if (copy) copy.status = approved ? 'approved' : 'draft';
    },
    async save(changeSummary?: string) {
      if (!draft.value || saving.value || conflict.value) return null;
      if (problems.value.length) {
        store.fail(problems.value.join(' '));
        return null;
      }
      saving.value = true;
      const payload = { ...ProductInputExtensions.withOfferedStock(draft.value), changeSummary };
      const shown = isNew.value ? null : detail.value;
      const result = shown
        ? await catalogueApi.updateProduct(shown.document.id, payload)
        : await catalogueApi.createProduct(payload);
      if (!result.ok) {
        const theirs = shown && (await readNewer(result.failure, shown.document.id));
        if (theirs) {
          // The edits stay as they are; the person decides what happens to them.
          conflict.value = { base: base(), theirs };
          await loadHistory();
        } else store.fail(describeRefusal(result.failure, t));
        saving.value = false;
        return null;
      }
      const refreshError = await refreshAcknowledged(result.value);
      await loadHistory();
      store.succeed(`${t('Saved')} · ${result.value.document.id} · ${t('Revision')} ${result.value.revision}`);
      if (refreshError) store.fail(refreshError);
      saving.value = false;
      return result.value.document.id;
    },
    /** Rebases the edits onto the saved revision; fields only the saved product changed take its value. */
    keepMine() {
      const met = conflict.value;
      if (!met || !draft.value) return;
      const theirs = toInput(met.theirs.document, met.theirs.revision);
      const rebased = ProductInputExtensions.rebase(met.base, draft.value, theirs);
      adopt(met.theirs);
      draft.value = rebased;
    },
    /** Gives up the edits for the saved product. */
    takeTheirs() {
      if (conflict.value) adopt(conflict.value.theirs);
    },
    /** Puts back edits kept from an earlier visit; edits made on an older revision meet the saved one as a conflict. */
    restoreEdits(kept: ProductEdits) {
      const loaded = detail.value;
      draft.value = kept.input;
      if (loaded && kept.base.expectedRevision !== loaded.revision) {
        baseline.value = JSON.stringify(kept.base);
        conflict.value = { base: kept.base, theirs: loaded };
      }
    },
    async upload(files: FileList | File[], role: MediaRole) {
      if (saving.value || uploading.value) return;
      if (!detail.value) return store.fail(t('Save the product before adding images.'));
      if (dirty.value) return store.fail(t('Save your changes before adding images.'));
      uploading.value = true;
      for (const file of Array.from(files)) {
        const shown = detail.value;
        const result = await catalogueApi.uploadImage(shown.document.id, file, role, shown.revision);
        if (!result.ok) {
          const newer = await reloadAfter(result.failure, shown);
          store.fail(newer ? newerShown() : `${file.name}: ${describeRefusal(result.failure, t)}`);
          break;
        }
        const refreshError = await refreshAcknowledged(result.value);
        if (refreshError) store.fail(refreshError);
      }
      uploading.value = false;
      await loadHistory();
    },
    async restore(revision: number) {
      const shown = detail.value;
      if (!shown || saving.value || uploading.value) return;
      saving.value = true;
      const result = await catalogueApi.restore(shown.document.id, revision, shown.revision);
      if (!result.ok) {
        const newer = await reloadAfter(result.failure, shown);
        if (newer) await loadHistory();
        saving.value = false;
        return store.fail(newer ? newerShown() : describeRefusal(result.failure, t));
      }
      const refreshError = await refreshAcknowledged(result.value);
      await loadHistory();
      saving.value = false;
      store.succeed(
        t('Restored revision {revision} as new revision {newRevision}.', {
          revision,
          newRevision: result.value.revision,
        }),
      );
      if (refreshError) store.fail(refreshError);
    },
    reset() {
      const latest = conflict.value?.theirs ?? detail.value;
      if (latest) adopt(latest);
    },
  };
}

/** Defines the editor a page and its companions work with. */
export type ProductEditorControls = ReturnType<typeof useProductEditor>;
