import { computed, onScopeDispose, readonly, ref, watch } from 'vue';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { publishAskingRemovals, useCommerce } from '@/application/common/hooks/UseCommerce';
import { requestConfirmation, useErrorToast } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { CommerceDraft } from '@/domain/common/models/Commerce';
import type { DesignDocument } from '@/domain/common/models/EditorModels';
import {
  catalogueMetadata,
  eligibleCataloguePdf,
  publicationRefusal,
} from '@/domain/design/catalogue/CatalogueDocuments';
import { connectedBrandId, designBrandId } from '@/domain/design/catalogue/CatalogueEditing';

import { renderCatalogueBundle } from '../ExportDocument';
import { useCommerceDrafts } from './UseCommerceDrafts';
import { useDesignPreflight } from './UseDesignPreflight';

/** Prepares a saved design as a brand's buyer edition, and publishes the edition that was prepared. */
export function useCataloguePublication(
  access: AccessControls,
  workspace: WorkspaceControls,
  saved: () => DesignDocument | null,
  isHeld: () => boolean,
) {
  const { t } = useUiLocale();
  const api = useCommerce(access);
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());
  const preflight = useDesignPreflight();
  const organizationId = workspace.organization.value!.id;
  const busy = ref(false);
  const error = ref('');
  const message = ref('');
  useErrorToast(error);

  /** The brand the design is connected to; its edition goes to no other. */
  const connected = computed(() => {
    const design = saved();
    return design ? connectedBrandId(design.snapshot) : undefined;
  });
  /** The brand picked for a design connected to none; the next design starts without it. */
  const choice = ref<{ documentId: string | undefined; brandId: string } | null>(null);
  const brandId = computed(() => {
    if (connected.value) return connected.value;
    if (choice.value && choice.value.documentId === saved()?.id) return choice.value.brandId;
    return designBrandId(null, workspace.brands.value);
  });
  const chooseBrand = (id: string): void => void (choice.value = { documentId: saved()?.id, brandId: id });
  const products = useCommerceDrafts(
    access,
    () => organizationId,
    () => [brandId.value],
  );
  const draft = computed(() => products.draftOf(brandId.value) ?? null);
  /** The newest edition prepared from this design. */
  const edition = computed(
    () =>
      draft.value?.snapshot.catalogueEditions
        ?.filter((item) => item.sourceDesignId === saved()?.id)
        .sort((a, b) => b.sourceRevision - a.sourceRevision)[0],
  );
  /** The newest edition was prepared from the revision that is open. */
  const isCurrent = computed(() => !!edition.value && edition.value.sourceRevision === saved()?.revision);
  const blocked = computed(() => isHeld() || busy.value || products.loading.value || !saved());
  watch([() => saved()?.id, brandId], () => {
    message.value = '';
    error.value = '';
  });

  /** Says why the server would refuse this design for the brand, before any page is drawn. */
  function refusal(design: DesignDocument, brand: CommerceDraft): string | null {
    const refused = publicationRefusal(design.snapshot, brand);
    if (!refused) return null;
    return refused.reason === 'brand'
      ? t('Pages of this design belong to another brand. Remove them, or connect the design to one brand.')
      : t('This brand has no products {products}. Remove them from the pages, or choose the brand that sells them.', {
          products: refused.productIds.join(', '),
        });
  }
  /** Draws the pages buyers will see into `body`; `false` when the operator stops at a question. */
  async function appendPdf(design: DesignDocument, brand: CommerceDraft, body: FormData): Promise<boolean> {
    const eligible = eligibleCataloguePdf(design.snapshot, [brand], brand.brandId);
    if (!eligible.snapshot.pages.length) throw new Error(t('No active, eligible PDF pages are available.'));
    if (
      eligible.excluded.length &&
      !(await requestConfirmation(
        t('These pages will be excluded: {pages}. Continue with the remaining pages?', {
          pages: eligible.excluded.map((page) => page.title).join(', '),
        }),
      ))
    )
      return false;
    if (!(await preflight.check(eligible.snapshot, { actionLabel: 'Prepare buyer edition' }))) return false;
    const rendered = await renderCatalogueBundle(
      eligible.snapshot,
      design.title,
      (page, total) => {
        message.value = t('Preparing page {page} of {total}…', { page, total });
      },
      controller.signal,
    );
    if (!rendered.ok) throw new Error(rendered.failure.message);
    body.append('pdf', rendered.value.pdf, 'pdf');
    for (const page of rendered.value.pages) {
      body.append(`page-${page.id}.png`, page.png, `page-${page.id}.png`);
      body.append(`page-${page.id}.pdf`, page.pdf, `page-${page.id}.pdf`);
    }
    return true;
  }
  /** Uploads the open revision as a private edition of the brand. */
  async function prepare(): Promise<void> {
    const design = saved(),
      brand = draft.value;
    if (blocked.value || !design || !brand) return;
    busy.value = true;
    error.value = '';
    try {
      message.value = 'Checking all edition pages…';
      const refused = refusal(design, brand);
      if (refused) throw new Error(refused);
      const body = new FormData();
      body.append(
        'metadata',
        JSON.stringify({
          expectedRevision: brand.revision,
          sourceDesignId: design.id,
          sourceRevision: design.revision,
        }),
      );
      if (catalogueMetadata(design.snapshot).outputs.pdf && !(await appendPdf(design, brand, body))) {
        message.value = 'Edition preparation cancelled. Your saved design is unchanged.';
        return;
      }
      message.value = 'Saving the private edition…';
      const result = await access.write(
        (signal) => api.uploadEdition(organizationId, brand.brandId, body, signal),
        controller.signal,
      );
      if (!result.ok) throw new Error(failureMessage(result.failure));
      await products.refresh();
      message.value = 'Edition saved privately. Review the complete pages before publishing.';
    } catch (cause) {
      message.value = '';
      if (!controller.signal.aborted)
        error.value = cause instanceof Error ? cause.message : 'Unable to prepare this edition.';
    } finally {
      busy.value = false;
    }
  }
  /** Publishes the prepared edition with the reviewer's note; what the public site would lose is asked about first. */
  async function publish(note: string): Promise<void> {
    const brand = draft.value;
    if (blocked.value || !brand || !edition.value || !isCurrent.value || !workspace.canApprove.value) return;
    const editionId = edition.value.id;
    busy.value = true;
    error.value = '';
    message.value = '';
    try {
      const result = await publishAskingRemovals(brand, note, (input) =>
        access.write(
          (signal) => api.publishEdition(organizationId, brand.brandId, editionId, input, signal),
          controller.signal,
        ),
      );
      if (!result) {
        message.value = 'Publication cancelled. The public site is unchanged.';
        return;
      }
      if (!result.ok) {
        error.value = failureMessage(result.failure);
        return;
      }
      await products.refresh();
      message.value = t('Catalogue edition published in release {revision}. Buyers receive these exact saved pages.', {
        revision: result.value.revision,
      });
    } finally {
      busy.value = false;
    }
  }
  async function reload(): Promise<void> {
    message.value = '';
    error.value = '';
    await products.refresh();
  }
  return {
    preflight,
    brandId,
    chooseBrand,
    /** The design names its own brand, so there is nothing to choose. */
    isConnected: computed(() => !!connected.value),
    draft,
    edition,
    isCurrent,
    busy: readonly(busy),
    loading: products.loading,
    failure: products.failure,
    blocked,
    message: readonly(message),
    prepare,
    publish,
    reload,
  };
}
