/** Extends plain values for the three versions a refused save compares: as read, as edited here and as stored now. */
export const MergeExtensions = {
  /** Copies plain data, so an edit never reaches the copy it is compared with. */
  copy<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  },
  /** Tells whether two plain values hold the same data. */
  same(left: unknown, right: unknown): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
  },
  /** Serializes a value's content, whatever its key order and however it spells "none". */
  content(value: unknown): string {
    if (value === null || value === undefined || value === '') return '';
    return JSON.stringify(value, (_key, item: unknown) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(
            Object.entries(item)
              .filter(([, member]) => member !== null && member !== undefined && member !== '')
              .sort(([a], [b]) => a.localeCompare(b)),
          )
        : item,
    );
  },
  /** Keeps the value edited here, else takes the stored one. */
  pick<T>(base: T, mine: T, theirs: T): T {
    return MergeExtensions.same(base, mine) ? theirs : mine;
  },
} as const;
