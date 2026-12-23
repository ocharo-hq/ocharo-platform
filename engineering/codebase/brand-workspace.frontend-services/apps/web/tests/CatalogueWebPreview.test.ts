import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import CatalogueWebPreview from '@/presentation/design/catalogue/CatalogueWebPreview.vue';
import { createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';
import { initialCommerce, type CommerceDraft, type Product } from '@/domain/common/models/Commerce';
const copy = {
  status: 'approved' as const,
  name: 'Approved robe',
  fabric: 'Silk',
  description: 'A silk robe',
  decoration: null,
};
const image = (id: string) => ({
  id,
  role: 'model',
  fileName: id + '.png',
  contentType: 'image/png',
  byteLength: 10,
  sha256: id.repeat(64),
  width: 100,
  height: 200,
  hasPreview: true,
  alt: id,
  sourcePath: null,
});
const product = (id: string, approved = true): Product => ({
  document: {
    id,
    garmentType: 'robe',
    variantCode: 'v1',
    status: 'active',
    sortOrder: 0,
    sizes: ['M'],
    fabricCodes: [],
    decorationCodes: [],
    tags: [],
    locales: { en: { ...copy, status: approved ? 'approved' : 'draft' }, ru: copy, uz: copy },
    pricing: {
      currency: 'USD',
      status: 'confirmed',
      wording: null,
      tiers: [
        { minimumQuantity: 1, maximumQuantity: 9, unitPrice: 140 },
        { minimumQuantity: 10, maximumQuantity: null, unitPrice: 100 },
      ],
    },
    media: [image('a'), image('b')],
    issues: [],
    notes: null,
    stock: null,
    madeToOrder: false,
  },
  revision: 1,
  sourceRevision: null,
});
function fixture() {
  const snapshot = createCatalogue(
    'Spring',
    'en',
    {
      slug: 'spring',
      description: 'Collection note',
      isActive: true,
      outputs: { web: true, pdf: false },
      web: {
        theme: 'editorial',
        pages: [
          { id: 'mixed', title: 'Mixed section', layout: 'spread', isActive: true, productIds: ['ready', 'draft'] },
          { id: 'empty', title: 'Draft only', layout: 'grid', isActive: true, productIds: ['draft'] },
          { id: 'hidden', title: 'Hidden section', layout: 'grid', isActive: false, productIds: ['ready'] },
        ],
      },
    },
    'brand',
  );
  const draft: CommerceDraft = {
    brandId: 'brand',
    revision: 1,
    updatedAt: '2026-10-01',
    snapshot: {
      ...initialCommerce('Ocharo', 'ocharo'),
      products: [product('ready'), product('draft', false)],
      mediaApprovals: {
        ['a'.repeat(64)]: {
          kind: 'photo',
          approvedForPublication: true,
          sourceUrl: null,
          credit: 'Photographer',
          rights: null,
        },
      },
    },
  };
  return { snapshot, draft };
}
describe('responsive web content preview', () => {
  it('keeps approved siblings while omitting draft-only and inactive sections', () => {
    const data = fixture(),
      wrapper = mount(CatalogueWebPreview, { props: { ...data, organizationId: 'org', title: 'Spring' } });
    expect(wrapper.findAll('article')).toHaveLength(1);
    expect(wrapper.text()).toContain('Mixed section');
    expect(wrapper.text()).not.toContain('Draft only');
    expect(wrapper.text()).not.toContain('Hidden section');
    expect(wrapper.findAll('img')).toHaveLength(1);
    expect(wrapper.get('img').attributes('src')).toContain('a'.repeat(64));
    expect(wrapper.text()).toContain('Photographer');
    wrapper.unmount();
  });
  it('honors shared price visibility and never shows unconfirmed amounts', () => {
    const data = fixture();
    data.snapshot.catalogueSettings!.priceDisplay.showWholesale = false;
    const wrapper = mount(CatalogueWebPreview, { props: { ...data, organizationId: 'org' } });
    expect(wrapper.text()).toContain('140 USD');
    expect(wrapper.text()).not.toContain('100 USD');
    wrapper.unmount();
    data.draft.snapshot.products[0]!.document.pricing!.status = 'draft';
    const unpublished = mount(CatalogueWebPreview, { props: { ...data, organizationId: 'org' } });
    expect(unpublished.text()).not.toContain('140 USD');
    unpublished.unmount();
  });
  it('uses exact selected content language and retains metadata without a translation fallback', () => {
    const data = fixture();
    data.snapshot.locale = 'ar';
    data.draft.snapshot.products[0]!.translations = { ar: { ...copy, name: 'رداء حريري' } };
    const wrapper = mount(CatalogueWebPreview, { props: { ...data, organizationId: 'org' } });
    expect(wrapper.get('.web-catalogue').attributes()).toMatchObject({ lang: 'ar', dir: 'rtl' });
    expect(wrapper.text()).toContain('رداء حريري');
    expect(wrapper.text()).not.toContain('Approved robe');
    wrapper.unmount();
  });
});
