import { describe, expect, it } from 'vitest';

import { ElementBounds, PageSizeBounds, readBoundedNumber } from '../src/domain/design/DesignBounds';
import {
  DesignRefusal,
  isSameContent,
  repairSnapshot,
  validateSnapshot,
  type DesignSnapshot,
} from '../src/domain/design/EditorModels';
import { documentFixture } from './NativeDesignFixture';

function edited(edit: (snapshot: DesignSnapshot) => void): DesignSnapshot {
  const { snapshot } = documentFixture();
  edit(snapshot);
  return snapshot;
}
function refusalOf(snapshot: DesignSnapshot): DesignRefusal {
  try {
    validateSnapshot(snapshot);
  } catch (cause) {
    return cause as DesignRefusal;
  }
  throw new Error('The design was accepted.');
}

describe('design bounds (CF-05)', () => {
  it('reads a typed number only inside its range, so an emptied field keeps its value', () => {
    expect(readBoundedNumber('12.5', ElementBounds.width)).toBe(12.5);
    for (const text of ['', '  ', '0', '2001', 'wide', 'Infinity'])
      expect(readBoundedNumber(text, ElementBounds.width)).toBeUndefined();
    expect(readBoundedNumber('1500', ElementBounds.x)).toBeUndefined();
  });

  it('accepts each number at its limits and refuses it just outside, naming the element and field', () => {
    for (const [field, { min, max }] of Object.entries(ElementBounds)) {
      const at = (value: number) => edited((next) => Object.assign(next.pages[0]!.elements[0]!, { [field]: value }));
      expect(() => validateSnapshot(at(min)), field).not.toThrow();
      expect(() => validateSnapshot(at(max)), field).not.toThrow();
      for (const value of [min - 0.01, max + 0.01, Number.NaN]) {
        const refusal = refusalOf(at(value));
        expect(refusal).toBeInstanceOf(DesignRefusal);
        expect(refusal.variables).toMatchObject({ element: 'Catalogue title', page: 1 });
      }
    }
    expect(refusalOf(edited((next) => (next.pages[0]!.elements[0]!.fontSize = 0))).variables.field).toBe('font size');
  });

  it('names the page whose title or size cannot be saved', () => {
    expect(refusalOf(edited((next) => (next.pages[0]!.title = ' '))).variables).toMatchObject({ page: 1 });
    expect(refusalOf(edited((next) => (next.pages[0]!.width = PageSizeBounds.min - 1))).variables).toMatchObject({
      page: 1,
      min: 10,
    });
  });
});

describe('repairing a design', () => {
  it('brings emptied sizes, titles and labels back into range and leaves the rest alone', () => {
    const broken = edited((next) => {
      const page = next.pages[0]!;
      page.title = '';
      page.width = 0;
      page.elements[0]!.label = '';
      page.elements[0]!.width = 0;
      page.elements[0]!.fontSize = 0;
      page.elements[1]!.x = 1500;
    });
    const repaired = repairSnapshot(broken)!;
    const [title, introduction] = repaired.pages[0]!.elements;
    expect(repaired.pages[0]).toMatchObject({ title: 'Page 1', width: 210, height: 297 });
    expect(title).toMatchObject({ label: 'text', width: 10, x: 18 });
    expect(title).not.toHaveProperty('fontSize');
    expect(introduction).toMatchObject({ x: 1000, label: 'Catalogue introduction' });
    expect(validateSnapshot(repaired)).toEqual(repaired);
    expect(broken.pages[0]!.width).toBe(0);
  });

  it('gives up on a design whose structure is gone', () => {
    for (const value of [undefined, null, 'text', { pages: [{}] }, edited((next) => (next.locale = 'xx' as never))])
      expect(repairSnapshot(value)).toBeUndefined();
  });
});

describe('comparing designs', () => {
  it('ignores key order and keys set to undefined, as JSON does', () => {
    expect(isSameContent({ a: 1, b: [1, { c: undefined }] }, { b: [1, {}], a: 1 })).toBe(true);
    expect(isSameContent({ a: [1, 2] }, { a: [1] })).toBe(false);
    expect(isSameContent([], {})).toBe(false);
    expect(isSameContent({ a: null }, {})).toBe(false);
  });
});
