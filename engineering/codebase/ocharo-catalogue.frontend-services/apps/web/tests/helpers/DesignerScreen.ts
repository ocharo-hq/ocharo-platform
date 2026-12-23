import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils';
import type { Component } from 'vue';
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router';

import { useUiLocale } from '../../src/application/shared/UseUiLocale';
import type { ProductDetail } from '../../src/domain/catalogue/CatalogueModels';
import type { DesignDocument } from '../../src/domain/design/EditorModels';
import CataloguePdfDesignerPage from '../../src/presentation/design/CataloguePdfDesignerPage.vue';
import CatalogueWebDesignerPage from '../../src/presentation/design/CatalogueWebDesignerPage.vue';
import { SelectStub } from './CatalogueApp';
import { serveCatalogue } from './DesignerHost';

/** An element a page was sure to hold: `get` answers no `exists`. */
export type FoundElement<T extends Element> = Omit<DOMWrapper<T>, 'exists'>;

/** Represents a designer page a test works like a person: by its visible fields, buttons and keys. */
export interface DesignerScreen {
  readonly page: VueWrapper;
  readonly router: Router;
  /** Finds a field by its label. */
  readonly field: (label: string) => FoundElement<HTMLInputElement>;
  /** Finds a button by its text or spoken name. */
  readonly button: (name: string) => DOMWrapper<HTMLButtonElement>;
  /** Types a value and leaves the field. */
  readonly enter: (label: string, value: string) => Promise<void>;
  /** Presses a key with the platform's command key. */
  readonly command: (key: string, options?: KeyboardEventInit) => Promise<KeyboardEvent>;
  readonly status: () => string;
}

/** Types into a field and stays in it: `setValue` would also send the change event a browser sends on leaving. */
export async function typeText(field: FoundElement<HTMLInputElement>, value: string): Promise<void> {
  field.element.value = value;
  await field.trigger('input');
}

/** Reads what a button shows, without the hidden sentence that says why it is unavailable. */
function visibleText(button: Element): string {
  const copy = button.cloneNode(true) as Element;
  copy.querySelectorAll('[hidden]').forEach((item) => item.remove());
  return copy.textContent?.trim() ?? '';
}

/** Opens a served catalogue in the real designer page of the address. */
export async function openScreen(
  document_: DesignDocument,
  mode: 'web' | 'pdf',
  query = '',
  products?: ProductDetail[],
): Promise<DesignerScreen> {
  useUiLocale().setUiLocale('en');
  serveCatalogue(document_, products);
  const blank: Component = { template: '<p>Elsewhere</p>' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/catalogues/:id/pdf', component: CataloguePdfDesignerPage },
      { path: '/catalogues/:id/web', component: CatalogueWebDesignerPage },
      { path: '/:rest(.*)*', component: blank },
    ],
  });
  await router.push(`/catalogues/${document_.id}/${mode}${query}`);
  const page = mount(RouterView, {
    global: { plugins: [router], stubs: { CatalogueSelect: SelectStub } },
    attachTo: document.body,
  });
  await flushPromises();
  const field = (label: string) => {
    const target = page.findAll('label').find((item) => item.text() === label);
    if (!target) throw new Error(`No field “${label}”.`);
    return page.get<HTMLInputElement>(`#${CSS.escape(target.attributes('for') ?? '')}`);
  };
  return {
    page,
    router,
    field,
    button: (name) => {
      const target = page
        .findAll<HTMLButtonElement>('button')
        .find((item) => visibleText(item.element) === name || item.attributes('aria-label') === name);
      if (!target) throw new Error(`No button “${name}”.`);
      return target;
    },
    enter: async (label, value) => {
      const target = field(label);
      target.element.focus();
      await typeText(target, value);
      await target.trigger('change');
      target.element.blur();
      await flushPromises();
    },
    command: async (key, options = {}) => {
      const isApple = /mac/i.test(navigator.platform);
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        metaKey: isApple,
        ctrlKey: !isApple,
        ...options,
      });
      (document.activeElement ?? document.body).dispatchEvent(event);
      await flushPromises();
      return event;
    },
    status: () => page.get('.designer-bar .status').text(),
  };
}
