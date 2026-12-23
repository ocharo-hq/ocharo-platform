import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';

import type { DesignElement, DesignPage } from '../src/domain/design/EditorModels';
import DesignCanvas from '../src/presentation/design/DesignCanvas.vue';

const frame = { x: 10, y: 20, width: 40, height: 30 };
const headline: DesignElement = { ...frame, id: 'headline', type: 'text', label: 'Headline', text: 'Woven days' };
const mark: DesignElement = { ...frame, id: 'mark', type: 'shape', label: 'Mark', x: 100 };
const artwork: DesignElement = { ...frame, id: 'artwork', type: 'image', label: 'Artwork', x: 60, locked: true };

let host: VueWrapper;
let page = ref<DesignPage>(designPage());

function designPage(elements: DesignElement[] = [headline, mark, artwork]): DesignPage {
  return { id: 'page', title: 'Cover', width: 210, height: 297, background: '#ffffff', elements };
}
/** Mounts the canvas in a parent that keeps the selection and removes elements, as the designer does. */
function open(selected: string | null = null, editable = true) {
  const selectedId = ref(selected);
  host = mount(
    defineComponent(
      () => () =>
        h(DesignCanvas, {
          page: page.value,
          selectedId: selectedId.value,
          editable,
          onSelect: (id: string | null) => {
            selectedId.value = id;
          },
          onRemove: (id: string) => {
            page.value = designPage(page.value.elements.filter((element) => element.id !== id));
            selectedId.value = null;
          },
        }),
    ),
    { attachTo: document.body },
  );
  return { canvas: host.getComponent(DesignCanvas), selectedId };
}
const node = (id: string) => host.get<HTMLElement>(`[data-element-id="${id}"]`);
const names = () => host.findAll('[data-element-id]').map((item) => item.attributes('aria-label'));
const changes = () => host.getComponent(DesignCanvas).emitted('change') ?? [];
const press = (key: string, options: KeyboardEventInit = {}) =>
  host.get(':focus').trigger('keydown', { key, ...options });

/** Sends a pointer event; one pixel is one millimetre here. */
function point(target: Element, type: string, x: number, y: number, options: PointerEventInit = {}) {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y, ...options }),
  );
}
function drag(id: string, by: [number, number], options: PointerEventInit = {}) {
  const target = node(id).element;
  point(target, 'pointerdown', 0, 0, options);
  point(target, 'pointermove', by[0] / 2, by[1] / 2, options);
  point(target, 'pointermove', by[0], by[1], options);
  point(target, 'pointerup', by[0], by[1], options);
}

beforeEach(() => {
  page = ref(designPage());
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 210, 297));
});
afterEach(() => host.unmount());

describe('canvas by keyboard (CF-25)', () => {
  it('names every element and gives the page one tab stop', () => {
    open();
    expect(names()).toEqual(['Headline, Text: Woven days', 'Mark, Shape', 'Artwork, Image, locked']);
    expect(host.findAll('[tabindex="0"]').map((item) => item.attributes('data-element-id'))).toEqual(['headline']);
    expect(host.find('.design-selection button').exists()).toBe(false);
  });

  it('selects the focused element and walks the others with Page Down, Page Up, Home and End', async () => {
    const { selectedId } = open();
    node('headline').element.focus();
    await host.vm.$nextTick();
    expect([selectedId.value, node('headline').attributes('aria-pressed')]).toEqual(['headline', 'true']);
    const visited: (string | null)[] = [];
    for (const key of ['PageDown', 'PageDown', 'PageDown', 'PageUp', 'Home', 'End']) {
      await press(key);
      visited.push(selectedId.value);
    }
    expect(visited).toEqual(['mark', 'artwork', 'artwork', 'mark', 'headline', 'artwork']);
    expect(node('artwork').attributes('tabindex')).toBe('0');
  });

  it('moves with the arrows and resizes with Alt, 5 mm with Shift, naming the undo step', async () => {
    open();
    node('mark').element.focus();
    await host.vm.$nextTick();
    await press('ArrowRight');
    await press('ArrowUp', { shiftKey: true });
    await press('ArrowRight', { altKey: true });
    await press('ArrowDown', { altKey: true, shiftKey: true });
    expect(changes()).toEqual([
      ['mark', { ...frame, x: 100.5 }, 'position'],
      ['mark', { ...frame, x: 100, y: 15 }, 'position'],
      ['mark', { ...frame, x: 100, width: 40.5 }, 'size'],
      ['mark', { ...frame, x: 100, height: 35 }, 'size'],
    ]);
  });

  it('removes with Delete and keeps the focus on the page', async () => {
    const { selectedId } = open();
    node('mark').element.focus();
    await host.vm.$nextTick();
    await press('Delete');
    await host.vm.$nextTick();
    expect(page.value.elements.map((element) => element.id)).toEqual(['headline', 'artwork']);
    expect([selectedId.value, document.activeElement?.getAttribute('role')]).toEqual([null, 'group']);
  });

  it('changes the layer with the bracket keys on any keyboard layout', async () => {
    const { canvas } = open();
    node('mark').element.focus();
    await host.vm.$nextTick();
    await press('ъ', { code: 'BracketRight' });
    await press('[', { code: 'BracketLeft' });
    expect(canvas.emitted('reorder')).toEqual([
      ['mark', 1],
      ['mark', -1],
    ]);
  });

  it('lets a locked element be selected, never changed, and leaves browser shortcuts alone', async () => {
    const { canvas } = open();
    node('artwork').element.focus();
    await host.vm.$nextTick();
    for (const key of ['ArrowRight', 'Delete']) await press(key);
    node('mark').element.focus();
    await host.vm.$nextTick();
    await press('ArrowRight', { metaKey: true });
    expect([changes(), canvas.emitted('remove')]).toEqual([[], undefined]);
  });

  it('clears the selection with Escape', async () => {
    const { selectedId } = open();
    node('mark').element.focus();
    await host.vm.$nextTick();
    await press('Escape');
    expect([selectedId.value, document.activeElement?.getAttribute('role')]).toEqual([null, 'group']);
  });
});

describe('canvas by pointer (CF-25)', () => {
  it('sends one change for a whole drag, with no undo step name', () => {
    open();
    drag('mark', [10, 5]);
    expect(changes()).toEqual([['mark', { ...frame, x: 110, y: 25 }]]);
  });

  it('resizes a rotated element along its own sides', async () => {
    page.value = designPage([{ ...mark, rotation: 90 }]);
    open('mark');
    const handle = host.get('.design-resize').element;
    // The page's down is the width of an element turned a quarter.
    point(handle, 'pointerdown', 0, 0);
    point(handle, 'pointermove', 0, 10);
    point(handle, 'pointerup', 0, 10);
    const [id, resized] = changes()[0] as [string, Record<string, number>];
    expect(id).toBe('mark');
    expect(resized.width).toBeCloseTo(50);
    expect(resized.height).toBeCloseTo(30);
    // The corner opposite the handle stays: the centre moves half the growth, down the page.
    expect(resized.x! + resized.width! / 2).toBeCloseTo(100 + 20);
    expect(resized.y! + resized.height! / 2).toBeCloseTo(20 + 15 + 5);
  });

  it('ignores a second pointer while one drags', () => {
    const { selectedId } = open();
    const target = node('mark').element;
    point(target, 'pointerdown', 0, 0);
    point(node('headline').element, 'pointerdown', 50, 50, { pointerId: 2 });
    point(target, 'pointermove', 90, 90, { pointerId: 2 });
    point(target, 'pointermove', 10, 0);
    point(target, 'pointerup', 90, 90, { pointerId: 2 });
    point(target, 'pointerup', 10, 0);
    expect([selectedId.value, changes()]).toEqual(['mark', [['mark', { ...frame, x: 110 }]]]);
  });

  it('lets a finger scroll over an element until a tap selects it, then drags it', async () => {
    const { selectedId } = open();
    const touch = { pointerType: 'touch' };
    drag('mark', [0, 40], touch);
    expect([selectedId.value, changes()]).toEqual([null, []]);
    await node('mark').trigger('click');
    expect(selectedId.value).toBe('mark');
    drag('mark', [0, 40], touch);
    expect(changes()).toEqual([['mark', { ...frame, x: 100, y: 60 }]]);
  });

  it('drops a cancelled drag, and one that Escape stops', async () => {
    open('mark');
    const target = node('mark').element;
    point(target, 'pointerdown', 0, 0);
    point(target, 'pointermove', 10, 0);
    point(target, 'pointercancel', 10, 0);
    point(target, 'pointerdown', 0, 0);
    point(target, 'pointermove', 10, 0);
    await press('Escape');
    point(target, 'pointerup', 10, 0);
    expect(changes()).toEqual([]);
  });

  it('keeps a drag running when another field commits its edit', async () => {
    open('mark');
    const target = node('mark').element;
    point(target, 'pointerdown', 0, 0);
    page.value = designPage([{ ...headline, label: 'Renamed' }, { ...mark }, artwork]);
    await host.vm.$nextTick();
    point(target, 'pointermove', 10, 0);
    point(target, 'pointerup', 10, 0);
    expect(changes()).toEqual([['mark', { ...frame, x: 110 }]]);
  });

  it('changes nothing while an action runs', async () => {
    const { canvas } = open('mark', false);
    drag('mark', [10, 5]);
    await press('ArrowRight');
    await press('Delete');
    expect([changes(), canvas.emitted('remove'), host.find('.design-resize').exists()]).toEqual([[], undefined, false]);
  });
});
