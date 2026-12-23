import { cloneSnapshot, type DesignSnapshot } from '@/domain/common/models/EditorModels';
import type { CatalogueLocale } from '@/domain/common/models/Commerce';
import type { TemplateLocale } from '@/domain/design/Templates';
import en from '@/domain/design/templates/catalogue-en.json';
import ru from '@/domain/design/templates/catalogue-ru.json';
import uz from '@/domain/design/templates/catalogue-uz.json';

const templates = { uz, ru, en } as unknown as Record<TemplateLocale, DesignSnapshot>;

/** A fresh copy of a shipped catalogue, at once. */
export const createCatalogueTemplate = (locale: TemplateLocale = 'uz'): DesignSnapshot =>
  cloneSnapshot(templates[locale]);

/** Answers as the editor's template reader does, without a request. */
export const readTemplates = (locales: readonly CatalogueLocale[]) =>
  Promise.resolve(
    Object.fromEntries(
      locales.filter((locale) => locale in templates).map((locale) => [locale, templates[locale as TemplateLocale]]),
    ),
  );

/** The language whose shipped catalogue a request asks for; `null` for any other request. */
export const templateAsked = (path: string): TemplateLocale | null =>
  (/catalogue-(uz|ru|en)[^/]*\.json$/.exec(path)?.[1] as TemplateLocale | undefined) ?? null;
