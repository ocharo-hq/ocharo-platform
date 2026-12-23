import { isSameJson } from '../common/JsonValues';
import type { DesignPage, DesignSnapshot } from '../common/models/EditorModels';

/** Gives `next` the page objects of `previous` wherever a page did not change, so only edited pages are drawn. */
export function keepUnchangedPages(previous: DesignSnapshot, next: DesignSnapshot): DesignSnapshot {
  const known = new Map<string, DesignPage>(previous.pages.map((page) => [page.id, page]));
  return {
    ...next,
    pages: next.pages.map((page) => {
      const before = known.get(page.id);
      return before && isSameJson(before, page) ? before : page;
    }),
  };
}

/** Whether two snapshots hold the same design; a page they share is not compared again. */
export const isSameDesign = (one: DesignSnapshot, other: DesignSnapshot): boolean => isSameJson(one, other);

/** The title of a page's copy, inside the 160 characters a title may have. */
export const copiedPageTitle = (title: string): string => `${title.slice(0, 155).trimEnd()} copy`;
