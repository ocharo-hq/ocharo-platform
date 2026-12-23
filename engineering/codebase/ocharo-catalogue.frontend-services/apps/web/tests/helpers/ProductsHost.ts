import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createRouter, createWebHistory, RouterView, type Router } from 'vue-router';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import ProductEditorPage from '../../src/presentation/catalogue/ProductEditorPage.vue';
import ProductsPage from '../../src/presentation/catalogue/ProductsPage.vue';
import type { ProductDetail, ProductDocument, ProductSummary } from '../../src/domain/catalogue/CatalogueModels';
import { productFixture } from '../NativeDesignFixture';

/** Replaces only the popup select; the pages and their sections stay real. */
const SelectStub = {
  props: ['id', 'modelValue', 'options', 'label'],
  emits: ['update:modelValue'],
  template:
    '<select :id="id" :value="modelValue" :aria-label="label" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></select>',
};

const Elsewhere = defineComponent({ name: 'ElsewherePage', render: () => h('p', 'Elsewhere') });

/** One page per path, as the operator frame renders them. */
const Host = defineComponent({
  components: { RouterView },
  template: '<RouterView v-slot="{ Component, route }"><component :is="Component" :key="route.path" /></RouterView>',
});

const hosts: { wrapper: VueWrapper; router: Router }[] = [];

/** Opens `path` in the products list and editor, over browser history, so Back works as it does in the app. */
export async function openProducts(path: string): Promise<{ wrapper: VueWrapper; router: Router }> {
  window.history.replaceState(null, '', path);
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/', component: ProductsPage },
      { path: '/products/new', component: ProductEditorPage },
      { path: '/products/:id', component: ProductEditorPage },
      { path: '/elsewhere', component: Elsewhere },
    ],
  });
  await router.push(path);
  const wrapper = mount(Host, {
    global: {
      plugins: [router],
      stubs: {
        CatalogueSelect: SelectStub,
        Modal: { template: '<div><slot /></div>' },
        ModalContent: { template: '<div><slot /></div>' },
      },
    },
  });
  await flushPromises();
  const host = { wrapper, router };
  hosts.push(host);
  return host;
}

/** Unmounts a host without navigating, as a reload or a crash would. */
export function closeProducts(host?: { wrapper: VueWrapper; router: Router }): void {
  for (const { wrapper, router } of host ? [host] : hosts.splice(0)) {
    wrapper.unmount();
    router.options.history.destroy();
    const at = hosts.findIndex((open) => open.router === router);
    if (at >= 0) hosts.splice(at, 1);
  }
}

/** The button reading exactly `text`. */
export function button(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('button').find((candidate) => candidate.text() === text);
}

export function field(wrapper: VueWrapper, selector: string): string {
  return (wrapper.get(selector).element as HTMLInputElement).value;
}

/** The saved product at `revision`, changed by `write`. */
export function savedProduct(revision: number, write: (document: ProductDocument) => void = () => {}): ProductDetail {
  const product = productFixture();
  product.revision = revision;
  write(product.document);
  return product;
}

export function summary(id: string, retailPrice: number | null = 130000): ProductSummary {
  return {
    id,
    garmentType: 'nimcha',
    variantCode: id.slice(-3),
    status: 'draft',
    sortOrder: 0,
    names: { uz: 'Nimcha', en: 'Waistcoat' },
    retailPrice,
    wholesalePrice: retailPrice === null ? null : 100000,
    pricingStatus: null,
    localesApproved: 3,
    openIssues: 0,
    mediaCount: 0,
    primaryImageUrl: null,
    primaryPreviewUrl: null,
    tags: [],
    revision: 1,
    updatedAt: '2026-10-06T00:00:00Z',
    availability: 'unknown',
    stockTotal: null,
  };
}

export const ok = ResultExtensions.ok;

/** A write sent over an older revision than the stored one. */
export const stale = () => refused(409, { status: 409, reason: 'stale_revision' });

/** The API's refusal with `status` and the problem it sends. */
export function refused(status: number, problem: Record<string, unknown> | null = null) {
  return ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status }), problem));
}
