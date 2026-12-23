import {
  catalogueLanguages as catalogueLocales,
  type CatalogueLanguage as CatalogueLocale,
} from '../catalogue/CatalogueLanguages';
import {
  DesignLimits,
  ElementBounds,
  isWithinBounds,
  PageSizeBounds,
  type ElementNumber,
  type NumberBounds,
} from './DesignBounds';

/** Defines what a design is. */
export type DesignKind = 'catalogue' | 'business-card';
/** Represents the words a catalogue shares across its pages, in one language. */
export interface CatalogueCopy {
  collection: string;
  coverNote: string;
  header: string;
  footer: string;
  sizes: string;
  pieces: string;
  priceOnRequest: string;
  prices: string;
  materials: string;
  decoration: string;
}
/** Defines which of a product's images a catalogue shows. */
export type CatalogueMediaGroup = 'all' | 'model' | 'product' | 'detail' | 'fabric';
/** Represents what a catalogue's pages share: their words, image group and price display. */
export interface CatalogueSettings {
  copyByLocale: Partial<Record<CatalogueLocale, CatalogueCopy>>;
  mediaGroup: CatalogueMediaGroup;
  priceDisplay: {
    show: boolean;
    showCurrency: boolean;
    showQuantity: boolean;
    showRetail: boolean;
    showWholesale: boolean;
  };
  brandId?: string;
  sourceRevision?: number;
}
/** Represents where a text element's words come from: the shared copy or a product's field. */
export type CatalogueBinding =
  | { kind: 'shared'; field: keyof CatalogueCopy }
  | {
      kind: 'product';
      field:
        | 'name'
        | 'fabric'
        | 'decoration'
        | 'description'
        | 'details'
        | 'notes'
        | 'sizes'
        | 'price'
        | 'price-label'
        | 'currency';
      index?: number;
      productId?: string;
    };
/** Represents a text, image or shape on a PDF page, placed in millimetres. */
export interface DesignElement {
  id: string;
  binding?: CatalogueBinding;
  direction?: 'ltr' | 'rtl';
  type: 'text' | 'image' | 'shape';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  src?: string;
  color?: string;
  background?: string;
  fontFamily?: 'serif' | 'sans';
  fontSize?: number; // millimetres, not CSS pixels
  fontWeight?: 'normal' | 'bold';
  align?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  lineHeight?: number;
  fit?: 'cover' | 'contain';
  cropX?: number;
  cropY?: number; // 0..100 image position
  zoom?: number; // >=1
  opacity?: number;
  rotation?: number;
  locked?: boolean;
  productId?: string;
  groupId?: string;
  tier?: 'single' | 'bulk';
  priceLabel?: string;
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  role?: 'photo' | 'logo' | 'title' | 'price' | 'caption' | 'decoration' | 'page-number';
}
/** Represents one page of the web edition. */
export interface CatalogueWebPage {
  id: string;
  title: string;
  layout: 'spread' | 'grid' | 'collage';
  isActive: boolean;
  productIds: string[];
}
/** Represents a catalogue's address, outputs and web edition. */
export interface CatalogueMetadata {
  slug: string;
  description: string;
  isActive: boolean;
  outputs: { web: boolean; pdf: boolean };
  web: { theme: 'editorial' | 'grid'; pages: CatalogueWebPage[] };
}
/** Represents a catalogue's metadata as the gallery lists it. */
export interface CatalogueSummary {
  slug: string;
  description: string;
  isActive: boolean;
  outputs: { web: boolean; pdf: boolean };
  web: { theme: 'editorial' | 'grid'; pageCount: number };
  pdfPageCount: number;
}
/** Represents one PDF page, sized in millimetres. */
export interface DesignPage {
  isActive?: boolean;
  id: string;
  title: string;
  width: number;
  height: number;
  background: string;
  elements: DesignElement[];
  productIds?: string[];
  catalogueSource?: {
    brandId: string;
    revision: number;
    productRevision: number;
    productId: string;
    layout: 'product' | 'continuation' | 'collage';
    currency: string | null;
    imageHashes: string[];
    mediaGroup?: CatalogueMediaGroup;
  };
}
/** Represents a whole design, portable and versioned; all geometry uses millimetres. */
export interface DesignSnapshot {
  schemaVersion: 1;
  kind: DesignKind;
  templateId: string;
  locale: CatalogueLocale;
  productRevisions?: Record<string, number>;
  catalogueSettings?: CatalogueSettings;
  catalogue?: CatalogueMetadata;
  pages: DesignPage[];
}
/** Represents a saved design as the gallery lists it. */
export interface DesignSummary {
  locale?: CatalogueLocale | null;
  catalogue?: CatalogueSummary | null;
  id: string;
  kind?: DesignKind;
  title: string;
  revision: number;
  archived: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
}
/** Represents a saved design with its content. */
export interface DesignDocument extends DesignSummary {
  snapshot: DesignSnapshot;
}
/** Represents a refused design; its message is interface copy, with the values its placeholders take. */
export class DesignRefusal extends Error {
  readonly variables: Readonly<Record<string, string | number>>;

  constructor(message: string, variables: Readonly<Record<string, string | number>> = {}) {
    super(message);
    this.name = 'DesignRefusal';
    this.variables = variables;
  }
}

const reservedCatalogueSlugs = new Set([
  'api',
  'admin',
  'edit',
  'new',
  'pages',
  'editions',
  'collections',
  'products',
  'catalogue',
  'catalogues',
  'assets',
  'media',
  'download',
  'downloads',
  'settings',
  'login',
  'logout',
]);
const SlugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WebPageIdRegex = /^[a-zA-Z0-9_-]+$/;
const ColorRegex = /^#[\da-f]{6}$/i;
const CurrencyRegex = /^[A-Z]{3}$/;
const Sha256Regex = /^[a-f0-9]{64}$/;
const BrandIdRegex = /^[a-f0-9-]{36}$/i;
const MediaSourceRegex = /^\/api\/catalogue\/media\/[a-f0-9]{64}(?:\/preview)?$/;
const TemplateSourceRegex = /^\/templates\/catalogue-original\/assets\/[a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp|svg)$/;

const DesignKinds = ['catalogue', 'business-card'];
const WebThemes = ['editorial', 'grid'];
const WebPageLayouts = ['spread', 'grid', 'collage'];
const SourceLayouts = ['product', 'continuation', 'collage'];
const MediaGroups = ['all', 'model', 'product', 'detail', 'fabric'];
const PriceFlags = ['show', 'showCurrency', 'showQuantity', 'showRetail', 'showWholesale'] as const;
const CopyFields: ReadonlyArray<keyof CatalogueCopy> = [
  'collection',
  'coverNote',
  'header',
  'footer',
  'sizes',
  'pieces',
  'priceOnRequest',
  'prices',
  'materials',
  'decoration',
];
const ProductFields = [
  'name',
  'fabric',
  'decoration',
  'description',
  'details',
  'notes',
  'sizes',
  'price',
  'price-label',
  'currency',
];
const TieredFields = ['price', 'price-label'];
const ElementTypes = ['text', 'image', 'shape'];
const RequiredNumbers: ReadonlyArray<ElementNumber> = ['x', 'y', 'width', 'height'];
/** The choices an element's optional fields take. */
const ElementChoices = {
  direction: ['ltr', 'rtl'],
  fontFamily: ['serif', 'sans'],
  fontWeight: ['normal', 'bold'],
  align: ['left', 'center', 'right'],
  fit: ['cover', 'contain'],
  tier: ['single', 'bulk'],
  role: ['photo', 'logo', 'title', 'price', 'caption', 'decoration', 'page-number'],
} as const;
const elementNumbers = Object.keys(ElementBounds) as ReadonlyArray<ElementNumber>;

/** Copies a design, so an edit never reaches the one it came from. */
export function cloneSnapshot(snapshot: DesignSnapshot): DesignSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as DesignSnapshot;
}
/** Whether two design values hold the same content; a key set to undefined counts as absent, as JSON drops it. */
export function isSameContent(first: unknown, second: unknown): boolean {
  if (Object.is(first, second)) return true;
  if (typeof first !== 'object' || typeof second !== 'object' || !first || !second) return false;
  if (Array.isArray(first) !== Array.isArray(second)) return false;
  const left = first as Record<string, unknown>,
    right = second as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) =>
    isSameContent(left[key], right[key]),
  );
}
/** Whether a text can be a catalogue's public address: a slug that no site path reserves. */
export const validCatalogueSlug = (value: string): boolean =>
  value.length > 0 &&
  value.length <= DesignLimits.SlugLength &&
  SlugRegex.test(value) &&
  !reservedCatalogueSlugs.has(value);
/** Whether an image address is one the app itself serves. */
export function isSafeDesignSource(src: unknown): src is string {
  return typeof src === 'string' && (MediaSourceRegex.test(src) || TemplateSourceRegex.test(src));
}

/** Whether a value is one line of text that is not blank. */
function isLine(value: unknown, max: number = DesignLimits.IdLength): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  );
}
function isColor(value: unknown): value is string {
  return typeof value === 'string' && ColorRegex.test(value);
}
function isRevision(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1;
}
function isUnique(values: ReadonlyArray<string>): boolean {
  return new Set(values).size === values.length;
}

function assertCatalogue(catalogue: CatalogueMetadata, kind: DesignKind): void {
  if (
    kind !== 'catalogue' ||
    !catalogue ||
    typeof catalogue.slug !== 'string' ||
    !validCatalogueSlug(catalogue.slug) ||
    typeof catalogue.description !== 'string' ||
    catalogue.description.length > DesignLimits.DescriptionLength ||
    typeof catalogue.isActive !== 'boolean' ||
    !catalogue.outputs ||
    typeof catalogue.outputs.web !== 'boolean' ||
    typeof catalogue.outputs.pdf !== 'boolean' ||
    (!catalogue.outputs.web && !catalogue.outputs.pdf) ||
    !catalogue.web ||
    !WebThemes.includes(catalogue.web.theme) ||
    !Array.isArray(catalogue.web.pages) ||
    catalogue.web.pages.length > DesignLimits.Pages
  )
    throw new DesignRefusal('Invalid catalogue metadata.');
  const ids = new Set<string>();
  for (const [index, page] of catalogue.web.pages.entries()) {
    if (
      !page ||
      !isLine(page.id, DesignLimits.WebPageIdLength) ||
      !WebPageIdRegex.test(page.id) ||
      ids.has(page.id) ||
      !isLine(page.title, DesignLimits.TitleLength) ||
      !WebPageLayouts.includes(page.layout) ||
      typeof page.isActive !== 'boolean' ||
      !Array.isArray(page.productIds) ||
      page.productIds.length > DesignLimits.WebPageProducts ||
      !page.productIds.every((id) => isLine(id, DesignLimits.ProductIdLength) && SlugRegex.test(id)) ||
      !isUnique(page.productIds)
    )
      throw new DesignRefusal('Web page {page} needs a title of up to {limit} characters and each product once.', {
        page: index + 1,
        limit: DesignLimits.TitleLength,
      });
    ids.add(page.id);
  }
}

function assertProductRevisions(revisions: Record<string, number>): void {
  if (
    !revisions ||
    typeof revisions !== 'object' ||
    Array.isArray(revisions) ||
    Object.keys(revisions).length > DesignLimits.ProductRevisions ||
    Object.entries(revisions).some(
      ([id, revision]) => !SlugRegex.test(id) || id.length > DesignLimits.ProductIdLength || !isRevision(revision),
    )
  )
    throw new DesignRefusal('Invalid product revisions.');
}

function assertSettings(settings: CatalogueSettings, kind: DesignKind): void {
  if (
    kind !== 'catalogue' ||
    !settings ||
    !MediaGroups.includes(settings.mediaGroup) ||
    !settings.priceDisplay ||
    !PriceFlags.every((flag) => typeof settings.priceDisplay[flag] === 'boolean') ||
    !settings.copyByLocale ||
    typeof settings.copyByLocale !== 'object' ||
    Array.isArray(settings.copyByLocale) ||
    Object.keys(settings.copyByLocale).length > catalogueLocales.length ||
    (settings.brandId !== undefined && !BrandIdRegex.test(settings.brandId)) ||
    (settings.sourceRevision !== undefined && !isRevision(settings.sourceRevision))
  )
    throw new DesignRefusal('Invalid catalogue settings.');
  for (const [locale, copy] of Object.entries(settings.copyByLocale)) {
    if (
      !catalogueLocales.some((item) => item.code === locale) ||
      !copy ||
      !CopyFields.every((field) => typeof copy[field] === 'string' && copy[field].length <= DesignLimits.CopyLength)
    )
      throw new DesignRefusal('Invalid catalogue copy.');
  }
}

function assertPageSource(source: NonNullable<DesignPage['catalogueSource']>): void {
  if (
    !source ||
    !isLine(source.brandId) ||
    !isLine(source.productId) ||
    !isRevision(source.revision) ||
    !isRevision(source.productRevision) ||
    !SourceLayouts.includes(source.layout) ||
    (source.mediaGroup !== undefined && !MediaGroups.includes(source.mediaGroup)) ||
    (source.currency !== null && !CurrencyRegex.test(source.currency)) ||
    !Array.isArray(source.imageHashes) ||
    source.imageHashes.length > DesignLimits.PageSourceImages ||
    !source.imageHashes.every((hash) => Sha256Regex.test(hash))
  )
    throw new DesignRefusal('Invalid catalogue source.');
}

function assertBinding(element: DesignElement, binding: CatalogueBinding, kind: DesignKind): void {
  const isShared = binding?.kind === 'shared' && CopyFields.includes(binding.field);
  const isProduct =
    binding?.kind === 'product' &&
    ProductFields.includes(binding.field) &&
    isLine(binding.productId ?? element.productId) &&
    (binding.index === undefined
      ? !TieredFields.includes(binding.field)
      : Number.isSafeInteger(binding.index) && binding.index >= 0 && binding.index <= DesignLimits.PriceTierIndex);
  if (kind !== 'catalogue' || element.type !== 'text' || (!isShared && !isProduct))
    throw new DesignRefusal('Invalid catalogue binding.');
}

function assertElement(element: DesignElement, kind: DesignKind, page: number): void {
  const label = isLine(element?.label, DesignLimits.LabelLength) ? element.label : (element?.type ?? '');
  if (
    !element ||
    !isLine(element.id) ||
    !isLine(element.label, DesignLimits.LabelLength) ||
    !ElementTypes.includes(element.type) ||
    (element.src !== undefined && !isSafeDesignSource(element.src)) ||
    (element.locked !== undefined && typeof element.locked !== 'boolean') ||
    [element.productId, element.groupId, element.priceLabel].some((text) => text !== undefined && !isLine(text)) ||
    [element.color, element.background, element.borderColor].some((color) => color !== undefined && !isColor(color)) ||
    (element.text !== undefined &&
      (typeof element.text !== 'string' || element.text.length > DesignLimits.TextLength)) ||
    Object.entries(ElementChoices).some(([field, choices]) => {
      const choice = element[field as keyof typeof ElementChoices];
      return choice !== undefined && !(choices as ReadonlyArray<string>).includes(choice);
    })
  )
    throw new DesignRefusal('Element “{element}” on page {page} needs a label, a known type and valid content.', {
      element: label,
      page,
    });
  if (element.binding !== undefined) assertBinding(element, element.binding, kind);
  for (const field of elementNumbers) {
    if (element[field] === undefined && !RequiredNumbers.includes(field)) continue;
    if (!isWithinBounds(element[field], ElementBounds[field]))
      throw new DesignRefusal('Element “{element}” on page {page}: the {field} is out of range.', {
        element: label,
        page,
        field: field.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`),
      });
  }
}

function assertPage(page: DesignPage, kind: DesignKind, number: number): void {
  if (
    !page ||
    (page.isActive !== undefined && typeof page.isActive !== 'boolean') ||
    !isLine(page.id) ||
    !isLine(page.title, DesignLimits.TitleLength) ||
    !isWithinBounds(page.width, PageSizeBounds) ||
    !isWithinBounds(page.height, PageSizeBounds) ||
    !isColor(page.background) ||
    (page.productIds !== undefined &&
      (!Array.isArray(page.productIds) ||
        page.productIds.length > DesignLimits.PageProducts ||
        !page.productIds.every((id) => isLine(id)) ||
        !isUnique(page.productIds))) ||
    !Array.isArray(page.elements) ||
    page.elements.length > DesignLimits.PageElements
  )
    throw new DesignRefusal(
      'Page {page} needs a title of up to {limit} characters, sides of {min}–{max} mm and a background colour.',
      { page: number, limit: DesignLimits.TitleLength, ...PageSizeBounds },
    );
  if (page.catalogueSource !== undefined) assertPageSource(page.catalogueSource);
  for (const element of page.elements) assertElement(element, kind, number);
  if (!isUnique(page.elements.map((element) => element.id)))
    throw new DesignRefusal('Page {page} holds the same element twice.', { page: number });
}

/** Bounds a design before it becomes CSS or canvas instructions; a refused one throws a {@link DesignRefusal}. */
export function assertSnapshot(value: unknown): asserts value is DesignSnapshot {
  const design = value as DesignSnapshot;
  if (
    !design ||
    design.schemaVersion !== 1 ||
    !DesignKinds.includes(design.kind) ||
    !catalogueLocales.some((item) => item.code === design.locale) ||
    !isLine(design.templateId) ||
    !Array.isArray(design.pages) ||
    design.pages.length > DesignLimits.Pages ||
    (design.pages.length < 1 && !(design.kind === 'catalogue' && design.catalogue))
  )
    throw new DesignRefusal('Unsupported design file.');
  if (design.catalogue !== undefined) assertCatalogue(design.catalogue, design.kind);
  if (design.productRevisions !== undefined) assertProductRevisions(design.productRevisions);
  if (design.catalogueSettings !== undefined) assertSettings(design.catalogueSettings, design.kind);
  design.pages.forEach((page, index) => assertPage(page, design.kind, index + 1));
  if (!isUnique(design.pages.map((page) => page.id))) throw new DesignRefusal('The design holds the same page twice.');
}

/** Checks a design as {@link assertSnapshot} does and answers its own copy of it. */
export function validateSnapshot(value: unknown): DesignSnapshot {
  assertSnapshot(value);
  return cloneSnapshot(value);
}

/** The size a repaired page takes when its own is gone: A4, in millimetres. */
const RepairedPageSize = { width: 210, height: 297 } as const;
/** The side a repaired element takes when its own is gone, in millimetres. */
const RepairedElementSide = 10;

function repairNumber(value: unknown, bounds: NumberBounds, fallback: number): number {
  if (isWithinBounds(value, bounds)) return value;
  return typeof value === 'number' && value > bounds.max ? bounds.max : fallback;
}
function repairLine(value: unknown, fallback: string, max: number): string {
  const line = typeof value === 'string' ? value.trim().slice(0, max) : '';
  return isLine(line, max) ? line : fallback;
}
function repairElement(element: DesignElement): void {
  element.label = repairLine(element.label, element.type, DesignLimits.LabelLength);
  for (const field of elementNumbers) {
    if (element[field] === undefined && !RequiredNumbers.includes(field)) continue;
    if (isWithinBounds(element[field], ElementBounds[field])) continue;
    if (field === 'x' || field === 'y') element[field] = repairNumber(element[field], ElementBounds[field], 0);
    else if (field === 'width' || field === 'height')
      element[field] = repairNumber(element[field], ElementBounds[field], RepairedElementSide);
    else delete element[field];
  }
}
/** Brings a design's sizes, titles and labels back into range; undefined when the rest cannot be used. */
export function repairSnapshot(value: unknown): DesignSnapshot | undefined {
  try {
    const design = cloneSnapshot(value as DesignSnapshot);
    design.pages.forEach((page, index) => {
      page.title = repairLine(page.title, `Page ${index + 1}`, DesignLimits.TitleLength);
      page.width = repairNumber(page.width, PageSizeBounds, RepairedPageSize.width);
      page.height = repairNumber(page.height, PageSizeBounds, RepairedPageSize.height);
      page.elements.forEach(repairElement);
    });
    design.catalogue?.web.pages.forEach((page, index) => {
      page.title = repairLine(page.title, `Page ${index + 1}`, DesignLimits.TitleLength);
    });
    assertSnapshot(design);
    return design;
  } catch {
    // A value too broken to walk is refused the same way as one that stays invalid.
    return undefined;
  }
}
