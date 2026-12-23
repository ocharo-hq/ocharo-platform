import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { DesignElement, DesignPage } from '@/domain/common/models/EditorModels';
import { createCardTemplate } from '@/domain/design/Templates';
import DesignCanvas from '@/presentation/design/core/DesignCanvas.vue';

import { designId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';
import { chooseDeskValue } from './helpers/DeskSelect';

let desk: DesignDeskControls | undefined;
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function openCard(answer?: Parameters<typeof openDesignDesk>[1]): Promise<DesignDeskControls> {
  desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
    designs: [savedDesign(1, createCardTemplate('labelled', 'en'), 'Card')],
    ...answer,
  });
  return desk;
}
const field = (label: string) =>
  desk!.wrapper
    .findAll('label.field-label')
    .find((item) => item.text().startsWith(label))!
    .get<HTMLInputElement>('input');
const pageName = () => field('Page name').element.value;
async function rename(name: string): Promise<void> {
  await field('Page name').setValue(name);
  await field('Page name').trigger('change');
  await flushPromises();
}
const isDisabled = (label: string) => desk!.byText('button', label).attributes('disabled') !== undefined;

describe('undo, redo and save from the keyboard', () => {
  it('work while the canvas or nothing has the focus', async () => {
    const { keys, saves } = await openCard();
    await rename('Portrait');
    expect(isDisabled('Undo')).toBe(false);

    expect((await keys('z', { mod: true })).defaultPrevented).toBe(true);
    expect(pageName()).toBe('Front');
    await keys('z', { mod: true, shift: true });
    expect(pageName()).toBe('Portrait');
    await keys('z', { mod: true });
    await keys('y', { mod: true });
    expect(pageName()).toBe('Portrait');

    expect((await keys('s', { mod: true })).defaultPrevented).toBe(true);
    await flushPromises();
    expect(saves()).toHaveLength(1);
    await desk!.byText('button', 'Save design').trigger('click');
    await keys('s', { mod: true });
    await flushPromises();
    expect(saves()).toHaveLength(1);
  });

  it('leave undo to a text field, and save the words still being typed in it', async () => {
    const { keys, saves } = await openCard();
    await rename('Portrait');
    const input = field('Page name').element;
    input.focus();
    expect((await keys('z', { mod: true })).defaultPrevented).toBe(false);
    expect(pageName()).toBe('Portrait');

    // A browser says `change` when the field loses the focus.
    input.addEventListener('blur', () => input.dispatchEvent(new Event('change')), { once: true });
    input.value = 'Profile';
    await keys('s', { mod: true });
    await flushPromises();
    expect((saves()[0]!.body as { snapshot: { pages: DesignPage[] } }).snapshot.pages[0]!.title).toBe('Profile');
    expect(document.activeElement).toBe(input);
  });

  it('wait while a save runs or a question is open', async () => {
    let finish!: (response: Response) => void;
    const { keys, saves, press } = await openCard({
      answer: ({ method }) => (method === 'PUT' ? new Promise((resolve) => (finish = resolve)) : undefined),
    });
    await rename('Portrait');
    await press('New from template');
    await keys('z', { mod: true });
    expect(pageName()).toBe('Portrait');
    resolveConfirmation(false);
    await flushPromises();

    await keys('s', { mod: true });
    await keys('z', { mod: true });
    await keys('s', { mod: true });
    expect(saves()).toHaveLength(1);
    expect(pageName()).toBe('Portrait');
    finish(Response.json({ status: 503 }, { status: 503 }));
    await flushPromises();
  });
});

describe('a colour picked in the inspector', () => {
  const drag = async (input: HTMLInputElement, colours: string[]) => {
    for (const colour of colours) {
      input.value = colour;
      input.dispatchEvent(new Event('input'));
      await flushPromises();
      expect(input.value).toBe(colour);
    }
    input.dispatchEvent(new Event('change'));
    await flushPromises();
  };
  const colours = ['#101010', '#202020', '#303030', '#404040'];

  it('shows every shade on the page while it is dragged, and undoes in one step', async () => {
    const { wrapper, press } = await openCard();
    await chooseDeskValue(wrapper, 'Select page element', 'front-descriptor');
    const text = () =>
      wrapper
        .get('.design-artboard')
        .findAll('.design-element')
        .find((item) => item.attributes('title') && item.classes('is-text'))!
        .attributes('style');
    const before = text();
    const input = field('Text color').element;
    input.value = '#101010';
    input.dispatchEvent(new Event('input'));
    await flushPromises();
    expect(text()).toContain('rgb(16, 16, 16)');
    expect(isDisabled('Undo')).toBe(true);

    await drag(input, colours);
    expect(text()).toContain('rgb(64, 64, 64)');
    await press('Undo');
    expect(text()).toBe(before);
    expect(isDisabled('Undo')).toBe(true);
  });

  it('paints the page background in one step too', async () => {
    const { press } = await openCard();
    await drag(field('Page background').element, colours);
    await press('Undo');
    expect(isDisabled('Undo')).toBe(true);
  });
});

describe('page and design names', () => {
  it('keep a page’s name when its field is emptied, and say why', async () => {
    const { wrapper } = await openCard();
    const { feedbackBus } = await import('@/application/common/hooks/UseFeedback');
    const notify = vi.spyOn(feedbackBus, 'notify');
    await rename('   ');
    expect(pageName()).toBe('Front');
    expect(isDisabled('Undo')).toBe(true);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ description: 'Give this page a name.' }));
    expect(wrapper.text()).not.toContain('Invalid page');
  });

  it('let a page with a long name be duplicated', async () => {
    const { wrapper, press } = await openCard();
    await rename('n'.repeat(160));
    await press('Duplicate page');
    expect(wrapper.findAll('.page-tile')).toHaveLength(3);
    expect(pageName()).toMatch(/^n{155} copy$/);
  });

  it('stay on the open page and element when a new design is declined', async () => {
    const { wrapper, press } = await openCard();
    await wrapper.findAll('.page-tile')[1]!.trigger('click');
    await chooseDeskValue(wrapper, 'Select page element', 'designer-name');
    await field('x').setValue('12');
    await field('x').trigger('change');
    await press('New from template');
    resolveConfirmation(false);
    await flushPromises();
    expect(wrapper.get('.page-tile.active').text()).toContain('Back');
    expect(wrapper.get('.inspector-heading').text()).toContain('Selected element');
  });
});

describe('the canvas from the keyboard', () => {
  let canvas: VueWrapper;
  afterEach(() => canvas.unmount());
  const photo: DesignElement = {
    id: 'photo',
    type: 'image',
    label: 'Garment',
    x: 10,
    y: 20,
    width: 30,
    height: 40,
    src: '/templates/photo.png',
  };
  const open = (element: DesignElement = photo) => {
    const page: DesignPage = {
      id: 'page',
      title: 'Canvas',
      width: 100,
      height: 100,
      background: '#fff',
      elements: [element],
    };
    canvas = mount(DesignCanvas, { props: { page, selectedId: 'photo', editable: true }, attachTo: document.body });
  };
  const press = async (selector: string, key: string, options: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
    canvas.get(selector).element.dispatchEvent(event);
    await flushPromises();
    return event;
  };
  const last = () => (canvas.emitted('change')!.at(-1)![0] as DesignElement[])[0]!;

  it('moves with the arrows, and resizes with Alt', async () => {
    open();
    await press('.design-canvas', 'ArrowRight');
    expect(last()).toMatchObject({ x: 10.5, y: 20, width: 30, height: 40 });
    const event = await press('.design-canvas', 'ArrowRight', { altKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(last()).toMatchObject({ x: 10, y: 20, width: 30.5, height: 40 });
    await press('.design-canvas', 'ArrowUp', { altKey: true, shiftKey: true });
    expect(last()).toMatchObject({ width: 30, height: 35 });
  });

  it('reaches the corner handle by Tab, by name, and resizes there without Alt', async () => {
    open();
    const handle = canvas.get('button.design-resize');
    expect(handle.element.closest('[aria-hidden="true"]')).toBeNull();
    expect(handle.attributes('aria-label')).toBe('Resize selected element');
    await press('button.design-resize', 'ArrowDown');
    expect(last()).toMatchObject({ x: 10, y: 20, width: 30, height: 40.5 });

    (handle.element as HTMLElement).focus();
    await press('button.design-resize', 'Escape');
    expect(canvas.emitted('select')!.at(-1)).toEqual([null]);
    expect(document.activeElement).toBe(canvas.get('.design-canvas').element);
  });

  it('keeps the focus when a save locks the canvas for a moment', async () => {
    open();
    canvas.get<HTMLButtonElement>('button.design-resize').element.focus();
    await canvas.setProps({ editable: false });
    expect(canvas.find('button.design-resize').exists()).toBe(false);
    expect(document.activeElement).toBe(canvas.get('.design-canvas').element);
    await canvas.setProps({ editable: true });
    await press('.design-canvas', 'ArrowRight', { altKey: true });
    expect(last()).toMatchObject({ width: 30.5 });
  });

  it('keeps a turned element’s corner in place, and leaves locked artwork alone', async () => {
    open({ ...photo, rotation: 90 });
    await press('.design-canvas', 'ArrowRight', { altKey: true, shiftKey: true });
    const { x, y, width, height } = last();
    // Turned by 90 degrees, the first corner sits at the right of the box around the same centre.
    const corner = (box: Pick<DesignElement, 'x' | 'y' | 'width' | 'height'>) => ({
      x: box.x + box.width / 2 + box.height / 2,
      y: box.y + box.height / 2 - box.width / 2,
    });
    expect({ width, height }).toEqual({ width: 35, height: 40 });
    expect(corner({ x, y, width, height }).x).toBeCloseTo(corner(photo).x);
    expect(corner({ x, y, width, height }).y).toBeCloseTo(corner(photo).y);
    canvas.unmount();

    open({ ...photo, locked: true });
    await press('.design-canvas', 'ArrowRight', { altKey: true });
    expect(canvas.emitted('change')).toBeUndefined();
  });

  it('leaves the arrows to the browser when Ctrl or Command is held', async () => {
    open();
    expect((await press('.design-canvas', 'ArrowLeft', { metaKey: true })).defaultPrevented).toBe(false);
    expect(canvas.emitted('change')).toBeUndefined();
  });
});
