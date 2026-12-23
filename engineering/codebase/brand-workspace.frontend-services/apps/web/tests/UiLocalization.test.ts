import { chooseDeskValue, deskSelect } from './helpers/DeskSelect';
import { mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PasswordInput } from '@wod-sdk-beta/fe/presentation/forms';

import { initializeUiLocale, provideUiLocale, useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { sdkUiMessages } from '@/domain/common/SdkUiMessages';
import { ocharoApps } from '@/domain/common/models/OcharoApps';
import { translateUi, uiMessages, type UiLocale } from '@/domain/common/UiMessages';
import { EnglishUiPhrases } from '@/domain/common/UiPhrases';
import { emptyCopy, productCopy, type Product } from '@/domain/common/models/Commerce';
import { commerceImage } from '@/domain/common/StoredImages';
import ProductEditor from '@/presentation/commerce/ProductEditor.vue';

const mounted: VueWrapper[] = [];
const locale = useUiLocale();
beforeEach(() => {
  localStorage.clear();
  locale.uiLocale.value = 'en';
});
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  locale.uiLocale.value = 'en';
  localStorage.clear();
});

/** Turns an interface language on and waits for its tables, which are outside the first script. */
async function switchTo(language: UiLocale): Promise<void> {
  locale.uiLocale.value = language;
  await vi.dynamicImportSettled();
  await nextTick();
}

function productFixture(): Product {
  return {
    revision: 1,
    sourceRevision: null,
    translations: { fr: { ...emptyCopy(), name: 'Gilet', fabric: 'Soie', description: 'Une pièce légère.' } },
    document: {
      id: 'nimcha',
      garmentType: 'vest',
      variantCode: 'v01',
      status: 'draft',
      sortOrder: 0,
      sizes: ['M'],
      fabricCodes: ['silk'],
      decorationCodes: [],
      tags: [],
      locales: { uz: { ...emptyCopy(), name: 'Nimcha' }, ru: emptyCopy(), en: { ...emptyCopy(), name: 'Vest' } },
      pricing: {
        currency: 'UZS',
        status: 'confirmed',
        tiers: [{ minimumQuantity: 1, maximumQuantity: null, unitPrice: 350000 }],
        wording: null,
      },
      media: [],
      issues: [],
      notes: null,
      stock: null,
      madeToOrder: false,
    },
  };
}

describe('operator and catalogue language boundaries', () => {
  it('keeps French product content and prices as authored while the interface language changes', async () => {
    const product = reactive(productFixture());
    const editor = mount(ProductEditor, {
      props: { product, canApprove: true, imageOf: (hash) => commerceImage('org', 'brand', hash) },
    });
    mounted.push(editor);
    await chooseDeskValue(editor, 'Product content language', 'fr');
    const original = JSON.stringify(product);

    expect(editor.text()).toContain('Product translations');
    await switchTo('ru');
    expect(editor.text()).not.toContain('Product translations');
    expect(deskSelect(editor, locale.t('Product content language')).props('modelValue')).toBe('fr');
    expect(editor.findAll('input').map((field) => (field.element as HTMLInputElement).value)).toContain('Gilet');
    expect(productCopy(product, 'fr').fabric).toBe('Soie');
    expect(product.document.pricing?.tiers[0]?.unitPrice).toBe(350000);
    expect(JSON.stringify(product)).toBe(original);
  });

  it('starts in English: a stored or browser language is ignored and left stored', async () => {
    localStorage.setItem('ocharo.operator.locale', 'ru');
    initializeUiLocale();
    await nextTick();
    expect(locale.uiLocale.value).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('ocharo.operator.locale')).toBe('ru');
  });

  it('resolves variables and preserves authored wording absent from the operator dictionary', () => {
    expect(translateUi('{count} drafts ready for review', 'ru', { count: 3 })).toContain('3');
    expect(translateUi('Soie de Boukhara', 'uz')).toBe('Soie de Boukhara');
    expect(translateUi('Product translations', 'en')).toBe('Product translations');
  });
});

/** The interface is English only for now; the uz and ru entries stay in the table for when the choice returns. */
describe('operator translation tables', () => {
  it('keeps nonempty Uzbek and Russian text in every message the table declares; a new phrase needs English only', () => {
    expect(Object.keys(uiMessages).length).toBeGreaterThan(700);
    const missing = Object.entries(uiMessages).filter(([, message]) => !message.uz.trim() || !message.ru.trim());
    expect(missing).toEqual([]);
    expect('A phrase nobody translated' in uiMessages).toBe(false);
    for (const value of ['en', 'uz', 'ru'] as const)
      expect(translateUi('A phrase nobody translated', value)).toBe('A phrase nobody translated');
  });
});

describe('message tables outside the first script', () => {
  it('are imported by no app module, so only a language that is on loads them', () => {
    const sources = import.meta.glob<string>('../src/**/*.{ts,vue}', { eager: true, query: '?raw', import: 'default' });
    const eager = Object.entries(sources).filter(
      ([name, source]) => !name.endsWith('UiMessages.ts') && /^import (?!type )[^;]*UiMessages['"]/m.test(source),
    );
    expect(eager.map(([name]) => name)).toEqual([]);
  });

  it('keep every English override beside the first script’s own copy', () => {
    const declared = Object.entries(uiMessages)
      .filter(([, message]) => message.en)
      .map(([key, message]) => [key, message.en]);
    expect(Object.fromEntries(declared)).toEqual(EnglishUiPhrases);
  });

  it('translate the interface once a language is on', async () => {
    expect(locale.t('{count} drafts ready for review', { count: 3 })).toContain('3');
    await switchTo('ru');
    expect(locale.t('Sign in')).toBe('Войти');
  });
});

describe('Ocharo app names', () => {
  it('names the Editorial app apart from the Editorial designer theme', () => {
    const [editorial] = ocharoApps({ editorial: 'https://example.test/' });
    const locales: UiLocale[] = ['en', 'uz', 'ru'];
    expect(locales.map((value) => translateUi(editorial!.label, value))).toEqual([
      'Editorial',
      'Tahririyat',
      'Редакция',
    ]);
    expect(locales.map((value) => translateUi(editorial!.summary, value))).toEqual([
      'Blog stories',
      'Blog hikoyalari',
      'Истории блога',
    ]);
    expect(locales.map((value) => translateUi('Editorial', value))).toEqual([
      'Editorial',
      'Jurnal uslubi',
      'Журнальный стиль',
    ]);
  });
});

describe('SDK component wording', () => {
  it('names the password visibility toggle in English, and in another language once its tables load', async () => {
    const host = mount(
      defineComponent({
        setup() {
          provideUiLocale();
          return () => h(PasswordInput, { modelValue: 'secret' });
        },
      }),
    );
    mounted.push(host);
    const toggle = () => host.get('button[aria-pressed]');
    expect(toggle().attributes('aria-label')).toBe('Show password');
    await switchTo('ru');
    expect(toggle().attributes('aria-label')).toBe(sdkUiMessages['PasswordInput.revealLabel']!.ru);
    await switchTo('en');
    await toggle().trigger('click');
    expect(toggle().attributes('aria-label')).toBe('Hide password');
  });

  it('keeps Uzbek and Russian text for every SDK message key it overrides', () => {
    const accountMenuKeys = [
      'menuLabel',
      'triggerLabel',
      'anonymousTriggerLabel',
      'appearanceLabel',
      'systemModeLabel',
      'lightModeLabel',
      'darkModeLabel',
      'languageLabel',
      'organizationLabel',
      'versionsLabel',
      'signOutLabel',
    ].map((key) => `AccountMenu.${key}`);
    expect(Object.keys(sdkUiMessages)).toEqual(
      expect.arrayContaining([
        'PasswordInput.revealLabel',
        'PasswordInput.concealLabel',
        'ToastHost.notifications',
        ...accountMenuKeys,
      ]),
    );
    expect(sdkUiMessages['AccountMenu.triggerLabel']).toEqual({
      uz: expect.stringContaining('{name}'),
      ru: expect.stringContaining('{name}'),
    });
    expect(Object.entries(sdkUiMessages).filter(([, message]) => !message.uz.trim() || !message.ru.trim())).toEqual([]);
  });
});
