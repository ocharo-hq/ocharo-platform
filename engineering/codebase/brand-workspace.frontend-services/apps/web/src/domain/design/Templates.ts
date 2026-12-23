import { cloneSnapshot, type DesignSnapshot } from '../common/models/EditorModels';
import cardUz from './templates/card-uz.json';
import cardRu from './templates/card-ru.json';
import cardEn from './templates/card-en.json';
import products from './templates/products.json';
import assets from './templates/brand-assets.json';

export type TemplateLocale = 'uz' | 'ru' | 'en';
export type CardVariant = 'labelled' | 'logo-only';
export const catalogueProducts = products;
export const brandAssets = assets;

/** Whether the shipped designs exist in a language. */
export const isTemplateLocale = (locale: string): locale is TemplateLocale => ['uz', 'ru', 'en'].includes(locale);

export function createCardTemplate(variant: CardVariant = 'labelled', locale: TemplateLocale = 'uz'): DesignSnapshot {
  const seeds = { uz: cardUz, ru: cardRu, en: cardEn };
  const snapshot = cloneSnapshot(seeds[locale] as DesignSnapshot);
  if (variant === 'logo-only') {
    const descriptor = snapshot.pages[0]?.elements.find((element) => element.id === 'front-descriptor');
    if (descriptor) descriptor.opacity = 0;
  }
  return snapshot;
}
