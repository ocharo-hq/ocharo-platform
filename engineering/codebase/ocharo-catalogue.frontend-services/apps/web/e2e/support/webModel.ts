import type { Locator } from '@playwright/test';

export interface WebSection {
  title: string;
  layout: string;
  products: { name: string; description: string; images: string[]; prices: string[]; details: string[] }[];
}
export interface WebModel {
  theme: string;
  direction: string;
  language: string;
  kicker: string;
  title: string;
  coverNote: string;
  footer: string;
  sections: WebSection[];
}

/** Reads what a web edition shows, in the designer's preview or the public reader alike. */
export async function readWebModel(root: Locator): Promise<WebModel> {
  return root.evaluate((element) => {
    const text = (node: Element | null | undefined) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const theme = [...element.classList].find((name) => name.startsWith('theme-')) ?? '';
    const container = element.closest('[dir]') ?? element;
    return {
      theme,
      direction: element.getAttribute('dir') ?? container.getAttribute('dir') ?? '',
      language: element.getAttribute('lang') ?? container.getAttribute('lang') ?? '',
      kicker: text(element.querySelector('.collection-kicker')),
      title: text(element.querySelector('.collection-title')),
      coverNote: text(element.querySelector('.cover-note')),
      footer: text(element.querySelector('footer.collection-footer')),
      sections: [...element.querySelectorAll('section.web-page')].map((section) => ({
        title: text(section.querySelector('.page-heading h2')),
        layout: ['spread', 'grid', 'collage'].find((name) => section.classList.contains(name)) ?? '',
        products: [...section.querySelectorAll('.products article.product:not(.product-placeholder)')].map(
          (product) => ({
            name: text(product.querySelector('h3')),
            description: text(product.querySelector('p.description')),
            images: [...product.querySelectorAll('.photographs img')].map(
              (image) => (image.getAttribute('src') ?? '').match(/[a-f0-9]{64}/)?.[0] ?? '',
            ),
            prices: [...product.querySelectorAll('.prices p')].map(text).filter(Boolean),
            details: [...product.querySelectorAll('dl > div')].map(text).filter(Boolean),
          }),
        ),
      })),
    };
  });
}
