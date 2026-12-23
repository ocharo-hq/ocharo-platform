import type { DesignPage, DesignSnapshot } from '../common/models/EditorModels';

/** @internal Whether two JSON values hold the same content, whatever the order of their keys. */
function sameJson(one: unknown, other: unknown): boolean {
  if (one === other) return true;
  if (typeof one !== 'object' || typeof other !== 'object' || !one || !other) return false;
  if (Array.isArray(one) !== Array.isArray(other)) return false;
  const keys = Object.keys(one);
  return (
    keys.length === Object.keys(other).length &&
    keys.every(
      (key) => Object.hasOwn(other, key) && sameJson(one[key as keyof typeof one], other[key as keyof typeof other]),
    )
  );
}

/** Gives `next` the page objects of `previous` wherever a page did not change, so only edited pages are drawn. */
export function keepUnchangedPages(previous: DesignSnapshot, next: DesignSnapshot): DesignSnapshot {
  const known = new Map<string, DesignPage>(previous.pages.map((page) => [page.id, page]));
  return {
    ...next,
    pages: next.pages.map((page) => {
      const before = known.get(page.id);
      return before && sameJson(before, page) ? before : page;
    }),
  };
}

/** Whether two snapshots hold the same design; a page they share is not compared again. */
export const isSameDesign = (one: DesignSnapshot, other: DesignSnapshot): boolean => sameJson(one, other);

/** The title of a page's copy, inside the 160 characters a title may have. */
export const copiedPageTitle = (title: string): string => `${title.slice(0, 155).trimEnd()} copy`;
