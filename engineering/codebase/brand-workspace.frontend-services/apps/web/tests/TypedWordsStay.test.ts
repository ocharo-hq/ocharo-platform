import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { DesignSnapshot } from '@/domain/common/models/EditorModels';
import { createCardTemplate } from '@/domain/design/Templates';

import { productNamed, savedDraft } from './helpers/Commerce';
import { designId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';
import { chooseDeskValue, deskSelect } from './helpers/DeskSelect';
import { openDesk, Org } from './helpers/DeskShell';
import {
  fieldControl,
  fieldValue,
  pointerEvent,
  pressWith,
  tellChangesOnLeaving,
  typeInto,
  type Pointer,
} from './helpers/Fields';

const Typed = 'Maftuna, typed for the name';
const Pointers: readonly Pointer[] = ['mouse', 'pen', 'touch'];
let desk: DesignDeskControls;
let products: Awaited<ReturnType<typeof openDesk>> | undefined;
let endLeaving: () => void;

beforeAll(async () => {
  await import('@/presentation/design/pages/DesignEditorPage.vue');
}, 60_000);
beforeEach(() => {
  endLeaving = tellChangesOnLeaving();
  // jsdom has no pointer capture.
  Object.assign(Element.prototype, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    hasPointerCapture: () => false,
  });
});
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  products?.close();
  products = undefined;
  endLeaving();
  vi.unstubAllGlobals();
});

/** Opens a card's back side and types into its name, without leaving the field. */
async function typeName(): Promise<void> {
  desk?.close();
  desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
    designs: [savedDesign(1, createCardTemplate('labelled', 'en'), 'Card')],
  });
  await desk.wrapper.findAll('.page-tile')[1]!.trigger('click');
  await chooseDeskValue(desk.wrapper, 'Select page element', 'designer-name');
  await typeInto(desk.wrapper, 'Text', Typed);
}
const onCard = (id: string) => {
  const index = createCardTemplate('labelled', 'en').pages[1]!.elements.findIndex((element) => element.id === id);
  return desk.wrapper.findAll('.design-stage .design-element')[index]!;
};
const text = (id: string) => onCard(id).text();
const before = (id: string) =>
  createCardTemplate('labelled', 'en').pages[1]!.elements.find((element) => element.id === id)!.text!;
const button = (label: string) => desk.byText('button', label).element;
const isOn = (label: string) => !(button(label) as HTMLButtonElement).disabled;
const selected = () => deskSelect(desk.wrapper, 'Select page element').props('modelValue');

describe.each(Pointers)('words typed for one element, then a press with a %s', (pointer) => {
  it('on another element: they stay with their own', async () => {
    await typeName();
    await pressWith(pointer, onCard('designer-role').element);
    expect(text('designer-name')).toBe(Typed);
    expect(text('designer-role')).toBe(before('designer-role'));
    expect(selected()).toBe('designer-role');
    expect(fieldValue(desk.wrapper, 'Text')).toBe(before('designer-role'));
  });

  it('on the empty card: they stay, and nothing is selected', async () => {
    await typeName();
    await pressWith(pointer, desk.wrapper.get('.design-stage .design-canvas-clip').element);
    expect(text('designer-name')).toBe(Typed);
    expect(selected()).toBe('');
  });

  it('on Save: one press saves them', async () => {
    await typeName();
    expect(isOn('Save design')).toBe(true);
    await pressWith(pointer, button('Save design'));
    const { snapshot } = desk.saves()[0]!.body as { snapshot: DesignSnapshot };
    expect(snapshot.pages[1]!.elements.find(({ id }) => id === 'designer-name')!.text).toBe(Typed);
    await pressWith(pointer, button('Save design'));
    expect(desk.saves()).toHaveLength(1);
  });

  it('on Undo: they are the step undone, and Redo gives them back to their element', async () => {
    await typeName();
    await pressWith(pointer, button('Undo'));
    expect(text('designer-name')).toBe(before('designer-name'));
    expect(fieldValue(desk.wrapper, 'Text')).toBe(before('designer-name'));
    await pressWith(pointer, button('Redo'));
    expect(text('designer-name')).toBe(Typed);
  });

  it('on a page: they stay on the side they were typed for', async () => {
    await typeName();
    await pressWith(pointer, desk.wrapper.findAll('.page-tile')[0]!.element);
    expect(selected()).toBe('');
    await pressWith(pointer, desk.wrapper.findAll('.page-tile')[1]!.element);
    expect(text('designer-name')).toBe(Typed);
  });

  it('on a tool: it works on the element with its new words', async () => {
    await typeName();
    await pressWith(pointer, button('+ Add text'));
    expect(text('designer-name')).toBe(Typed);
    expect(fieldValue(desk.wrapper, 'Text')).toBe('Your text');
  });

  it('on the element’s own colour, choice and size: the words are in, and the panel stays', async () => {
    await typeName();
    const colour = desk.wrapper.get<HTMLInputElement>('.design-inspector input[type="color"]').element;
    await pressWith(pointer, colour);
    expect(document.activeElement).toBe(colour);
    expect(text('designer-name')).toBe(Typed);

    await chooseDeskValue(desk.wrapper, 'Alignment', 'right');
    expect(onCard('designer-name').attributes('style')).toContain('text-align: right');
    await typeInto(desk.wrapper, 'x', '12');
    await pressWith(pointer, fieldControl(desk.wrapper, 'y').element);
    expect(fieldValue(desk.wrapper, 'x')).toBe('12');
    expect(selected()).toBe('designer-name');
    expect(text('designer-name')).toBe(Typed);
  });

  it('on a colour just picked for it: the next element keeps its own', async () => {
    await typeName();
    const colour = desk.wrapper.get<HTMLInputElement>('.design-inspector input[type="color"]').element;
    colour.focus();
    colour.value = '#102030';
    colour.dispatchEvent(new Event('input', { bubbles: true }));
    await flushPromises();
    const role = onCard('designer-role').attributes('style');
    await pressWith(pointer, onCard('designer-role').element);
    expect(onCard('designer-name').attributes('style')).toContain('rgb(16, 32, 48)');
    expect(onCard('designer-role').attributes('style')).toBe(role);
  });
});

describe('words still being typed', () => {
  it('are left alone while a finger only scrolls the page', async () => {
    await typeName();
    const field = fieldControl(desk.wrapper, 'Text').element;
    const told = vi.fn();
    field.addEventListener('change', told);
    const page = desk.wrapper.get('.design-heading').element;
    for (const type of ['pointerdown', 'pointercancel']) page.dispatchEvent(pointerEvent(type, 'touch'));
    await flushPromises();
    expect(told).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe(Typed);
  });

  it('stay in their field while it is pressed itself', async () => {
    await typeName();
    const field = fieldControl(desk.wrapper, 'Text').element;
    for (const pointer of Pointers) await pressWith(pointer, field);
    expect(document.activeElement).toBe(field);
    expect(isOn('Undo')).toBe(false);
  });

  it('go to their element by the keyboard alone: Tab, then Save', async () => {
    await typeName();
    fieldControl(desk.wrapper, 'x').element.focus();
    await flushPromises();
    expect(text('designer-name')).toBe(Typed);
    expect(isOn('Save design')).toBe(true);
  });

  it('are saved from the keyboard, and the field goes on', async () => {
    await typeName();
    const field = fieldControl(desk.wrapper, 'Text').element;
    await desk.keys('s', { mod: true });
    await flushPromises();
    expect(desk.saves()).toHaveLength(1);
    expect(document.activeElement).toBe(field);

    await typeInto(desk.wrapper, 'Text', `${Typed}, twice`);
    await pressWith('mouse', button('Save design'));
    expect(desk.saves()).toHaveLength(2);
    expect(text('designer-name')).toBe(`${Typed}, twice`);
  });
});

describe('a field of Products that hands its words over once it is left', () => {
  it.each(Pointers)('lets one press on Save save them (%s)', async (pointer) => {
    products = await openDesk(`/organizations/${Org}/products`, ({ path, method, body }) => {
      if (path.endsWith('/brands'))
        return Response.json({ data: [{ id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' }] });
      if (!path.endsWith('/commerce')) return undefined;
      const { snapshot } = (body ?? {}) as { snapshot?: object };
      const draft = savedDraft(3, (next) => void next.products.push(productNamed('vest', 'Vest')));
      return Response.json({ data: method === 'PUT' ? { ...draft, revision: 4, snapshot } : draft });
    });
    const { wrapper, requests, access } = products;
    await flushPromises();
    const find = (label: string) => wrapper.findAll('button').find((item) => item.text().startsWith(label))!.element;
    await pressWith(pointer, find('Vest'));
    await typeInto(wrapper, 'Sizes, separated by commas', 'M, L, XL');
    await pressWith(pointer, find('Save draft'));

    const saves = requests.filter(({ method }) => method === 'PUT');
    expect(saves).toHaveLength(1);
    expect(saves[0]!.body).toMatchObject({ snapshot: { products: [{ document: { sizes: ['M', 'L', 'XL'] } }] } });
    expect(access.dirty.value).toBe(false);
  });
});
