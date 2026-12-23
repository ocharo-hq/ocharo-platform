import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { eligiblePdf } from '../src/domain/design/CatalogueDesign';
import type { DesignDocument, DesignSnapshot } from '../src/domain/design/EditorModels';
import { hasOriginalCopy, loadOriginalTemplates, OriginalLocales } from '../src/domain/design/OriginalCatalogue';
import { catalogueDocument } from './helpers/DesignerHost';
import { openScreen, typeText, type DesignerScreen } from './helpers/DesignerScreen';

const loaded = vi.hoisted((): string[] => []);
vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});
vi.mock('../src/domain/design/CatalogueDesign', async (original) => {
  const actual = await original<typeof import('../src/domain/design/CatalogueDesign')>();
  return { ...actual, eligiblePdf: vi.fn(actual.eligiblePdf) };
});
vi.mock('../src/domain/design/templates/catalogue-uz.json', async (original) => {
  loaded.push('uz');
  return original<object>();
});
vi.mock('../src/domain/design/templates/catalogue-ru.json', async (original) => {
  loaded.push('ru');
  return original<object>();
});
vi.mock('../src/domain/design/templates/catalogue-en.json', async (original) => {
  loaded.push('en');
  return original<object>();
});

let screen: DesignerScreen;
async function open(document_: DesignDocument) {
  vi.mocked(eligiblePdf).mockClear();
  screen = await openScreen(document_, 'pdf');
}
/** Chooses a language and waits for the draft to take it: the templates load in between. */
async function switchLanguage(locale: DesignSnapshot['locale']) {
  await screen.page.get('select[aria-label="Catalogue language"]').setValue(locale);
  await vi.waitFor(() => expect(screen.status()).toContain('Unsaved changes'));
  await flushPromises();
}
const texts = () => screen.page.findAll('[data-element-id].is-text').map((item) => item.text());

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  screen?.page.unmount();
});

// The first test runs before anything asked for a template.
describe('the original design on demand (CO-01)', () => {
  it('opens a designer and switches the language of a new catalogue without loading a template', async () => {
    await open(catalogueDocument(['Cover']));
    await switchLanguage('ru');
    expect(loaded).toEqual([]);
  });

  it('knows its pages by their ids, which every template keeps to', async () => {
    const templates = await loadOriginalTemplates();
    expect([...loaded].sort()).toEqual(['en', 'ru', 'uz']);
    for (const locale of OriginalLocales) {
      const next = OriginalLocales.find((item) => item !== locale)!;
      for (const page of templates[locale].pages)
        expect(hasOriginalCopy({ ...templates[locale], locale, pages: [page] }, next)).toBe(true);
      expect(hasOriginalCopy({ ...templates[locale], locale }, locale)).toBe(false);
      expect(hasOriginalCopy({ ...templates[locale], locale }, 'fr')).toBe(false);
    }
  });

  it('switches untouched original copy to the new language and leaves an edited line alone', async () => {
    const { en, ru } = await loadOriginalTemplates();
    const russian = (pageId: string, elementId: string) =>
      ru.pages.find((page) => page.id === pageId)?.elements.find((element) => element.id === elementId)?.text;
    const pages = en.pages.map((page) => ({
      page,
      lines: page.elements.filter(({ id, type, binding, text }) => {
        const next = russian(page.id, id);
        return type === 'text' && !binding && !!next?.trim() && next !== text;
      }),
    }));
    const { page, lines } = pages.find((item) => item.lines.length > 1)!;
    const value = catalogueDocument(['Cover']);
    value.snapshot.pages = [{ ...structuredClone(page), productIds: [] }];
    value.snapshot.pages[0]!.elements.find((item) => item.id === lines[1]!.id)!.text = 'My own line';
    await open(value);
    await switchLanguage('ru');
    expect(texts()).toContain(russian(page.id, lines[0]!.id));
    expect(texts()).toContain('My own line');
  });
});

describe('what an export holds (CO-05)', () => {
  it('is worked out once for a run of edits, after the last one', async () => {
    await open(catalogueDocument(['Cover', 'Looks']));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const opened = vi.mocked(eligiblePdf).mock.calls.length;
    screen.page.get<HTMLElement>('[data-element-id="mark-1"]').element.focus();
    await flushPromises();
    for (let degrees = 1; degrees <= 20; degrees++) {
      await typeText(screen.field('Rotation'), String(degrees));
      vi.advanceTimersByTime(50);
    }
    expect(vi.mocked(eligiblePdf).mock.calls.length).toBe(opened);
    vi.advanceTimersByTime(400);
    await flushPromises();
    expect(vi.mocked(eligiblePdf).mock.calls.length).toBe(opened + 1);
  });
});
