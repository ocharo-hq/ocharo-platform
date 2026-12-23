import { computed, shallowRef } from 'vue';

import type { DraftEditOptions } from '../../application/design/UseCatalogueDraft';
import type { CatalogueDocumentControls } from '../../application/design/UseCatalogueDocument';
import { requestConfirmation } from '../../application/common/UseFeedback';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { DesignLimits } from '../../domain/design/DesignBounds';
import type { DesignSnapshot } from '../../domain/design/EditorModels';

/** Defines what the page list needs to know of a page. */
interface ListedPage {
  readonly id: string;
  title: string;
}

/** Defines how a page list reads and copies its pages. */
export interface DesignerPagesOptions<TPage extends ListedPage> {
  readonly editor: Pick<CatalogueDocumentControls, 'snapshot' | 'change'>;
  /** Answers a design's own list of pages, which edits change in place. */
  readonly listOf: (snapshot: DesignSnapshot) => TPage[];
  /** Copies a page under new IDs. */
  readonly copy: (page: TPage) => TPage;
}

/** Manages a designer's page list: the open page, and adding, moving, copying and removing pages. */
export function useDesignerPages<TPage extends ListedPage>({ editor, listOf, copy }: DesignerPagesOptions<TPage>) {
  const { t } = useUiLocale();
  const selectedId = shallowRef('');
  const pages = computed<ReadonlyArray<TPage>>(() => (editor.snapshot.value ? listOf(editor.snapshot.value) : []));
  /** The open page; the first one when the chosen page is gone. */
  const page = computed<TPage | undefined>(
    () => pages.value.find((item) => item.id === selectedId.value) ?? pages.value[0],
  );
  const isFull = computed(() => pages.value.length >= DesignLimits.Pages);

  function select(id: string): void {
    selectedId.value = id;
  }

  /** Edits the open page; quick edits sharing a `coalesceKey` become one undo step. */
  function edit(change: (page: TPage) => void, options?: DraftEditOptions): boolean {
    const id = page.value?.id;
    return editor.change((next) => {
      const target = listOf(next).find((item) => item.id === id);
      if (target) change(target);
    }, options);
  }

  /** Adds a page at the end and opens it. */
  function add(value: TPage): boolean {
    if (isFull.value || !editor.change((next) => void listOf(next).push(value))) return false;
    select(value.id);
    return true;
  }

  function move(index: number, delta: number): void {
    editor.change((next) => {
      const list = listOf(next);
      const target = index + delta;
      if (target < 0 || target >= list.length) return;
      list.splice(target, 0, ...list.splice(index, 1));
    });
  }

  function duplicate(): boolean {
    if (!page.value) return false;
    const value = copy(page.value);
    value.title = `${page.value.title} · ${t('Copy')}`.slice(0, DesignLimits.TitleLength);
    return add(value);
  }

  /** Removes the open page after asking, and opens the one that takes its place. */
  async function remove(): Promise<boolean> {
    const id = page.value?.id;
    if (!id) return false;
    const isAccepted = await requestConfirmation(t('Remove this page? You can restore it with Undo.'), {
      confirmLabel: t('Remove page'),
    });
    if (!isAccepted) return false;
    const index = pages.value.findIndex((item) => item.id === id);
    const neighbour = pages.value[index + 1] ?? pages.value[index - 1];
    if (index < 0 || !editor.change((next) => void listOf(next).splice(index, 1))) return false;
    select(neighbour?.id ?? '');
    return true;
  }

  return { pages, page, isFull, select, edit, add, move, duplicate, remove };
}
