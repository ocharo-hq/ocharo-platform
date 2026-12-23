import { computed, shallowRef, type ComputedRef } from 'vue';

import type { DraftEditOptions } from '../../application/design/UseCatalogueDraft';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { DesignElement, DesignPage } from '../../domain/design/EditorModels';
import { moveFrame } from './ElementFrame';

/** How far a copied element sits from its original, right and down (mm). */
const CopyOffsetMm = 3;
/** @internal The interface copy that names each kind of element. */
export const ElementTypeLabels: Readonly<Record<DesignElement['type'], string>> = {
  text: 'Text',
  shape: 'Shape',
  image: 'Image',
};

/** Defines the open page and the edit that changes it. */
export interface PageElementsOptions {
  readonly page: ComputedRef<DesignPage | undefined>;
  readonly editPage: (change: (page: DesignPage) => void, options?: DraftEditOptions) => boolean;
}

/** Manages the open page's elements: the selected one, and adding, changing, layering and removing them. */
export function usePageElements({ page, editPage }: PageElementsOptions) {
  const { t } = useUiLocale();
  const selectedId = shallowRef<string | null>(null);
  const element = computed(() => page.value?.elements.find((item) => item.id === selectedId.value));

  function select(id: string | null): void {
    selectedId.value = id;
  }

  /** Changes one element; quick changes sharing a `field` become one undo step. */
  function update(id: string, patch: Partial<DesignElement>, field?: string): boolean {
    return editPage(
      (target) => {
        const item = target.elements.find((candidate) => candidate.id === id);
        if (item) Object.assign(item, patch);
      },
      { coalesceKey: field && `${id}:${field}` },
    );
  }

  function insert(value: DesignElement): void {
    if (editPage((target) => void target.elements.push(value))) select(value.id);
  }

  /** Adds an element of a type and selects it; an image shows a product's photos. */
  function add(type: DesignElement['type'], productId?: string): void {
    const base = { id: crypto.randomUUID(), type, label: t(ElementTypeLabels[type]), x: 18, y: 30 };
    if (type === 'text')
      insert({
        ...base,
        width: 130,
        height: 20,
        text: t('New text'),
        fontSize: 5,
        fontFamily: 'sans',
        color: '#302b25',
      });
    else if (type === 'shape') insert({ ...base, width: 70, height: 70, background: '#d1c3af' });
    else insert({ ...base, width: 70, height: 70, fit: 'contain', productId });
  }

  function duplicate(): void {
    if (!element.value) return;
    const copy = { ...element.value, ...moveFrame(element.value, CopyOffsetMm, CopyOffsetMm) };
    insert({ ...copy, id: crypto.randomUUID() });
  }

  function remove(id: string): void {
    const isRemoved = editPage((target) => {
      target.elements = target.elements.filter((item) => item.id !== id);
    });
    if (isRemoved && selectedId.value === id) select(null);
  }

  /** Moves an element one layer towards the front, or the back for a negative `delta`. */
  function reorder(id: string, delta: number): void {
    editPage((target) => {
      const index = target.elements.findIndex((item) => item.id === id);
      const next = index + delta;
      if (index < 0 || next < 0 || next >= target.elements.length) return;
      target.elements.splice(next, 0, ...target.elements.splice(index, 1));
    });
  }

  return { selectedId, element, select, update, add, duplicate, remove, reorder };
}
