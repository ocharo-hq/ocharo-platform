import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createCardTemplate } from '@/domain/design/Templates';

import { designId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';
import { chooseDeskValue } from './helpers/DeskSelect';
import { pointerEvent } from './helpers/Fields';

let desk: DesignDeskControls | undefined;

beforeAll(async () => {
  await import('@/presentation/design/pages/DesignEditorPage.vue');
}, 60_000);
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the first press on Save design after a crop slider', () => {
  it('saves a slider value that is told only as the finger lands on Save', async () => {
    const template = createCardTemplate('labelled', 'en');
    const image = template.pages.flatMap((page) => page.elements).find((element) => element.type === 'image')!;
    const pageIndex = template.pages.findIndex((page) => page.elements.includes(image));
    desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
      designs: [savedDesign(1, template, 'Card')],
    });
    await desk.wrapper.findAll('.page-tile')[pageIndex]!.trigger('click');
    await chooseDeskValue(desk.wrapper, 'Select page element', image.id);
    const slider = desk.wrapper
      .findAll('label')
      .find((label) => label.text().startsWith('Crop horizontally'))!
      .get<HTMLInputElement>('input[type=range]').element;
    // WebKit with touch: the tap moves the thumb and tells no `change` until the next press lands elsewhere.
    slider.value = '10';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    await flushPromises();

    const save = desk.byText('button', 'Save design').element as HTMLButtonElement;
    const isOff = save.disabled;
    save.dispatchEvent(pointerEvent('pointerdown', 'touch'));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    save.dispatchEvent(pointerEvent('pointerup', 'touch'));
    if (!isOff) save.click();
    await flushPromises();

    expect(desk.saves()).toHaveLength(1);
  });
});
