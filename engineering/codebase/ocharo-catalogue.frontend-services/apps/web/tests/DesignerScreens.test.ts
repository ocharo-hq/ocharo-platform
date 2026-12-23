import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { DesignDocument, DesignPage } from '../src/domain/design/EditorModels';
import { api, catalogueDocument, refused } from './helpers/DesignerHost';
import { stubDesignCanvas } from './helpers/DesignCanvasStub';
import { openScreen, typeText, type DesignerScreen } from './helpers/DesignerScreen';
import { OwnerUser, publishSession } from './helpers/IdentitySessions';
import { editionSummary } from './helpers/Releases';
import { productFixture } from './NativeDesignFixture';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

let screen: DesignerScreen;
let clock = Date.UTC(2026, 11, 3);
const errors: string[] = [];
let unsubscribe = () => {};

/** Two pages: the first holds a mark, a caption and a photo, all inside the page. */
function design(): DesignDocument {
  const value = catalogueDocument(['Cover', 'Looks']);
  const product = productFixture();
  value.snapshot.pages[0]!.elements.push(
    { id: 'caption', type: 'text', label: 'Caption', text: 'Season', x: 10, y: 60, width: 80, height: 10 },
    {
      id: 'photo',
      type: 'image',
      label: 'Photo',
      productId: product.document.id,
      src: `/api/catalogue/media/${product.document.media[0]!.sha256}`,
      x: 10,
      y: 80,
      width: 50,
      height: 50,
    },
  );
  value.snapshot.catalogue!.web.pages = [
    { id: 'looks', title: 'Looks', layout: 'spread', isActive: true, productIds: [] },
    { id: 'more', title: 'More', layout: 'grid', isActive: true, productIds: [] },
  ];
  return value;
}
async function open(mode: 'web' | 'pdf' = 'pdf', query = '') {
  screen = await openScreen(design(), mode, query);
  return screen;
}
const element = (id: string) => screen.page.get<HTMLElement>(`[data-element-id="${id}"]`);
const left = (id: string) => element(id).element.style.left;
const pageNames = () => screen.page.findAll('.page-name').map((item) => item.text());
const savedPage = (): DesignPage => api.save.mock.calls.at(-1)![2].pages[0]!;
async function focus(id: string) {
  element(id).element.focus();
  await flushPromises();
}
async function drag(id: string, x: number) {
  const target = element(id).element;
  for (const [type, clientX] of [
    ['pointerdown', 0],
    ['pointermove', x / 2],
    ['pointermove', x],
    ['pointerup', x],
  ] as const)
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX, clientY: 0 }));
  await flushPromises();
}
const press = (key: string, options: KeyboardEventInit = {}) =>
  screen.page.get(':focus').trigger('keydown', { key, ...options });
const undoAll = async () => {
  let steps = 0;
  for (; !screen.button('Undo').element.disabled; steps++) await screen.button('Undo').trigger('click');
  return steps;
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  errors.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') errors.push(String(notice.description));
  });
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 210, 297));
  api.releases.mockResolvedValue(ResultExtensions.ok([]));
  api.revisions.mockResolvedValue(
    ResultExtensions.ok([{ revision: 2, title: 'Woven days', savedAtUtc: '2026-12-01T00:00:00Z', savedBy: null }]),
  );
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  screen?.page.unmount();
});

describe('fields that refuse a value (CF-05)', () => {
  it('keeps the page and its size when a number is emptied or out of range, and says why', async () => {
    await open();
    for (const value of ['', '5', '1001']) {
      await screen.enter('Width', value);
      expect([screen.field('Width').element.value, screen.status()]).toEqual(['210', 'Saved · Revision 2']);
      expect(screen.page.text()).toContain('Use a number from 10 to 1000. The last value was kept.');
    }
    await screen.enter('Width', '148');
    expect(screen.page.get('.page-rail .hint').text()).toBe('Page dimensions: 148.0 × 297.0 mm');
    expect(screen.page.text()).not.toContain('The last value was kept.');
    expect(errors).toEqual([]);
  });

  it('holds an element inside the range the model takes', async () => {
    await open();
    await focus('mark-1');
    await screen.enter('x (mm)', '2000');
    await screen.enter('width (mm)', '0');
    expect([screen.field('x (mm)').element.value, screen.field('width (mm)').element.value]).toEqual(['10', '40']);
    expect([screen.status(), errors]).toEqual(['Saved · Revision 2', []]);
  });

  it('keeps a page title, an element label and the catalogue name when they are emptied', async () => {
    await open();
    await focus('mark-1');
    for (const [label, value] of [
      ['Page title', 'Cover'],
      ['Label', 'Mark'],
      ['Name', 'Woven days'],
    ] as const) {
      await screen.enter(label, '  ');
      expect(screen.field(label).element.value).toBe(value);
    }
    expect([screen.status(), errors]).toEqual(['Saved · Revision 2', []]);
  });

  it('returns a name cleared letter by letter to the whole name, not to its first letter', async () => {
    await open();
    const name = screen.field('Name');
    name.element.focus();
    for (const value of ['Wo', 'W', '']) await typeText(name, value);
    await name.trigger('change');
    expect([name.element.value, screen.status()]).toEqual(['Woven days', 'Saved · Revision 2']);
  });

  /** Types a label for the first mark and stays in its field, which sends its change event once it is left. */
  async function typeLabel(value: string) {
    await focus('mark-1');
    const { element: input } = screen.field('Label');
    input.focus();
    input.value = value;
    // A browser sends the event only from a field that is still in the page.
    const leave = () => input.isConnected && input.dispatchEvent(new Event('change', { bubbles: true }));
    input.addEventListener('blur', leave, { once: true });
  }

  it('commits a typed label to its own element when another one is pressed', async () => {
    await open();
    await typeLabel('Red mark');
    await drag('caption', 0);
    expect(screen.field('Label').element.value).toBe('Caption');
    expect(element('mark-1').attributes('title')).toBe('Red mark');
  });

  it('commits a typed label when the empty page is pressed, which also ends the selection', async () => {
    await open();
    await typeLabel('Red mark');
    await screen.page.get('.design-canvas-clip').trigger('pointerdown', { pointerType: 'mouse', button: 0 });
    await flushPromises();
    expect(element('mark-1').attributes('title')).toBe('Red mark');
    expect(screen.page.find('.design-element.is-selected').exists()).toBe(false);
  });
});

describe('one gesture, one undo step (CF-25)', () => {
  it('undoes a drag at once, and two drags one by one', async () => {
    await open();
    const start = left('mark-1');
    await drag('mark-1', 21);
    const moved = left('mark-1');
    await drag('mark-1', 21);
    await screen.button('Undo').trigger('click');
    expect(left('mark-1')).toBe(moved);
    await screen.button('Undo').trigger('click');
    expect([left('mark-1'), screen.button('Undo').element.disabled]).toEqual([start, true]);
  });

  it('undoes a held arrow key and a slider move as one step each', async () => {
    await open();
    await focus('mark-1');
    for (let repeat = 0; repeat < 10; repeat++) await press('ArrowRight', { repeat: repeat > 0 });
    expect(screen.field('x (mm)').element.value).toBe('15');
    for (const value of ['5', '10', '15']) await typeText(screen.field('Rotation'), value);
    await screen.field('Rotation').trigger('change');
    expect(element('mark-1').element.style.transform).toBe('rotate(15deg)');
    expect(await undoAll()).toBe(2);
  });

  it('layers and removes by keyboard, and Undo brings the element back', async () => {
    await open();
    await focus('mark-1');
    const order = () => screen.page.findAll('[data-element-id]').map((item) => item.attributes('data-element-id'));
    await press(']', { code: 'BracketRight' });
    await flushPromises();
    expect([order(), document.activeElement]).toEqual([['caption', 'mark-1', 'photo'], element('mark-1').element]);
    await press('Delete');
    await flushPromises();
    expect(order()).toEqual(['caption', 'photo']);
    await screen.command('z');
    expect(order()).toEqual(['caption', 'mark-1', 'photo']);
  });
});

describe('designer shortcuts (CG-01)', () => {
  it.each(['pdf', 'web'] as const)('undoes, redoes and saves in the %s designer', async (mode) => {
    await open(mode);
    await screen.enter('Page title', 'Opening');
    expect(pageNames()[0]).toContain('Opening');
    await screen.command('z');
    expect(pageNames()[0]).not.toContain('Opening');
    await screen.command('z', { shiftKey: true });
    expect(pageNames()[0]).toContain('Opening');
    const event = await screen.command('s');
    expect([event.defaultPrevented, api.save.mock.calls.length, screen.status()]).toEqual([
      true,
      1,
      'Saved · Revision 3',
    ]);
  });

  it('leaves Undo to a text field while it is being typed in', async () => {
    await open();
    await screen.enter('Page title', 'Opening');
    screen.field('Name').element.focus();
    const event = await screen.command('z');
    expect([event.defaultPrevented, screen.status()]).toEqual([false, 'Unsaved changes · Revision 2']);
  });

  it('saves what the focused field still holds and gives it back the focus', async () => {
    await open();
    const title = screen.field('Page title');
    title.element.focus();
    await typeText(title, 'Typed only');
    await screen.command('s');
    expect([savedPage().title, document.activeElement]).toEqual(['Typed only', title.element]);
  });

  it('answers no shortcut while a question is open', async () => {
    await open();
    await screen.enter('Page title', 'Opening');
    await screen.button('Remove page').trigger('click');
    await screen.command('z');
    await screen.command('s');
    expect([api.save.mock.calls.length, screen.status()]).toEqual([0, 'Unsaved changes · Revision 2']);
  });
});

describe('actions that would be refused (CG-03, CG-07)', () => {
  it('offers Save only when there is something to save', async () => {
    await open();
    expect(screen.button('Save catalogue').element.disabled).toBe(true);
    await screen.command('s');
    expect(api.save).not.toHaveBeenCalled();
    // Typed text counts before the field is left, or the first press on Save would do nothing.
    await typeText(screen.field('Page title'), 'Opening');
    expect([screen.button('Save catalogue').element.disabled, screen.status()]).toEqual([
      false,
      'Unsaved changes · Revision 2',
    ]);
    await screen.field('Page title').trigger('change');
    await screen.button('Save catalogue').trigger('click');
    await flushPromises();
    expect([savedPage().title, screen.button('Save catalogue').element.disabled]).toEqual(['Opening', true]);
  });

  it('settles a conflict in place, with Save waiting for the answer', async () => {
    await open();
    await screen.enter('Page title', 'Mine');
    api.save.mockResolvedValueOnce(refused(409, 'The catalogue changed. Reload before saving.', 'stale_revision'));
    await screen.command('s');
    api.get.mockResolvedValueOnce(ResultExtensions.ok({ ...design(), revision: 3 }));
    expect(screen.page.get('[role="alert"]').text()).toContain('saved elsewhere after revision 2');
    expect(screen.button('Save catalogue').element.disabled).toBe(true);
    await screen.button('Keep mine on the latest').trigger('click');
    await flushPromises();
    expect([savedPage().title, screen.status()]).toEqual(['Mine', 'Saved · Revision 4']);
    expect(screen.page.find('[role="alert"]').exists()).toBe(false);
  });

  it('blocks Save and Prepare for an account that may only view, and says so', async () => {
    publishSession({ ...OwnerUser, permissions: [] });
    await open('web');
    await screen.enter('Page title', 'Opening');
    expect(screen.button('Save catalogue').element.disabled).toBe(true);
    const prepare = screen.button('Prepare release');
    await prepare.trigger('click');
    expect(prepare.attributes('aria-disabled')).toBe('true');
    expect(api.preparation).not.toHaveBeenCalled();
    expect(screen.status()).toContain('Your account can view this catalogue, not change it.');
  });
});

describe('publication at a glance (CG-06)', () => {
  const release = (id: string, designRevision: number, publishedAtUtc: string | null) =>
    editionSummary({ id, designRevision, slug: `edition-${designRevision}`, locale: 'ru', publishedAtUtc });
  async function openPublication() {
    await open('web');
    const details = screen.page.get<HTMLDetailsElement>('.publication details');
    details.element.open = true;
    await details.trigger('toggle');
    await flushPromises();
    return details;
  }

  it('says a catalogue was never published and offers no public link', async () => {
    api.releases.mockResolvedValue(ResultExtensions.ok([release('prepared', 2, null)]));
    const details = await openPublication();
    expect(details.get('summary').text()).toContain('Not public');
    expect(details.text()).not.toContain('Open public catalogue');
    expect(screen.button('Withdraw catalogue').attributes('aria-disabled')).toBe('true');
  });

  it('links the newest public edition by its own address, not the draft’s', async () => {
    api.releases.mockResolvedValue(
      ResultExtensions.ok([
        release('old', 1, '2026-12-01T00:00:00Z'),
        { ...release('new', 2, '2026-12-02T00:00:00Z'), isCurrent: true },
        { ...release('gone', 3, '2026-12-03T00:00:00Z'), withdrawnAtUtc: '2026-12-04T00:00:00Z' },
      ]),
    );
    const details = await openPublication();
    expect(details.get('summary').text()).toContain('Published: Russian (revision 2)');
    expect(details.get('a').attributes('href')).toBe('/c/edition-2?locale=ru');
  });
});

describe('page check findings (CG-04)', () => {
  /** A page check that finds the caption hanging over the edge of the page. */
  async function check(mode: 'web' | 'pdf') {
    stubDesignCanvas();
    const value = design();
    value.snapshot.pages.reverse();
    const cover = value.snapshot.pages[1]!;
    // The check fetches every photo, and no server answers here.
    cover.elements = cover.elements.filter(({ type }) => type !== 'image');
    cover.elements[1]!.x = 180;
    screen = await openScreen(value, mode);
    api.preparation.mockResolvedValue(
      ResultExtensions.ok({
        designRevision: 2,
        fingerprint: 'f'.repeat(64),
        pdfPageIds: ['page-1', 'page-2'],
      }),
    );
    await screen.button('Prepare release').trigger('click');
    await vi.waitFor(() => expect(screen.page.text()).toContain('Export check'));
    resolveConfirmation(false);
    await flushPromises();
  }

  it('opens the page and focuses the element a finding names', async () => {
    await check('pdf');
    expect(screen.page.find('[data-element-id="caption"]').exists()).toBe(false);
    await screen.button('Cover / Caption').trigger('click');
    await flushPromises();
    expect(document.activeElement).toBe(element('caption').element);
    expect(screen.field('Label').element.value).toBe('Caption');
  });

  it('leads from the web designer to the element in the PDF designer', async () => {
    await check('web');
    const link = screen.page.findAll('a').find((item) => item.text() === 'Cover / Caption')!;
    await link.trigger('click');
    await flushPromises();
    await flushPromises();
    expect(screen.router.currentRoute.value.path).toMatch(/\/pdf$/);
    expect(document.activeElement).toBe(element('caption').element);
  });

  it('says when the element is gone', async () => {
    await open('pdf', '?page=page-1&element=removed');
    expect(errors).toEqual(['This element is no longer in the catalogue.']);
  });
});

describe('page rail (CX-02)', () => {
  it.each(['pdf', 'web'] as const)(
    'moves a page and keeps the focus on its button in the %s designer',
    async (mode) => {
      await open(mode);
      const down = screen.page.findAll('button[aria-label="Move page down"]')[0]!;
      (down.element as HTMLElement).focus();
      await down.trigger('click');
      await flushPromises();
      expect(pageNames().map((name) => name.slice(0, 1))).toEqual(['1', '2']);
      expect(pageNames()[1]).toMatch(mode === 'pdf' ? /Cover/ : /Looks/);
      // The page is last now, so its other button takes the focus.
      const row = document.activeElement?.closest('li');
      expect(row?.textContent).toMatch(mode === 'pdf' ? /Cover/ : /Looks/);
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Move page up');
    },
  );

  it.each(['pdf', 'web'] as const)(
    'duplicates a page and opens its neighbour after removing it in %s',
    async (mode) => {
      await open(mode);
      const first = mode === 'pdf' ? 'Cover' : 'Looks';
      await screen.button('Duplicate page').trigger('click');
      expect(pageNames()).toHaveLength(3);
      expect(screen.field('Page title').element.value).toBe(`${first} · Copy`);
      await screen.button('Remove page').trigger('click');
      resolveConfirmation(true);
      await flushPromises();
      expect(pageNames()).toHaveLength(2);
      expect(screen.field('Page title').element.value).toBe(mode === 'pdf' ? 'Looks' : 'More');
      expect(await undoAll()).toBe(2);
    },
  );
});

describe('photo picker (CO-02)', () => {
  it('shows small copies where they are stored, loaded as they scroll into view', async () => {
    const value = design();
    screen = await openScreen(value, 'pdf');
    const source = await api.source();
    if (!source.ok) throw new Error('No source.');
    source.value.products[0]!.document.media[0]!.hasPreview = true;
    api.source.mockResolvedValue(source);
    await screen.button('Refresh product fields').trigger('click');
    await flushPromises();
    await focus('photo');
    const images = screen.page.findAll('.image-picker img');
    const [first, second] = source.value.products[0]!.document.media;
    expect(images.map((image) => image.attributes('loading'))).toEqual(Array(6).fill('lazy'));
    expect(images.slice(0, 2).map((image) => image.attributes('src'))).toEqual([
      `/api/catalogue/media/${first!.sha256}/preview`,
      `/api/catalogue/media/${second!.sha256}`,
    ]);
    await screen.page.findAll('.image-picker button')[1]!.trigger('click');
    // The page keeps the original: a print needs every pixel.
    expect(element('photo').get('img').attributes('src')).toBe(`/api/catalogue/media/${second!.sha256}`);
  });
});
