/** Defines where a product stands: only an active one reaches the public feed. */
export type ProductStatus = 'draft' | 'active' | 'archived';
/** Defines the core content languages. */
export type LocaleCode = 'uz' | 'ru' | 'en';
/** Defines whether a language's copy may be published. */
export type LocaleStatus = 'draft' | 'approved';
/** Defines whether the owner confirmed a product's prices. */
export type PricingStatus = 'draft' | 'confirmed';
/** Defines whether a product's fact check is settled. */
export type IssueStatus = 'open' | 'resolved';
/** Defines what an image shows. */
export type MediaRole = 'cutout' | 'model' | 'reference' | 'photo' | 'detail' | 'fabric';

/** Represents a product's copy in one language. */
export interface ProductLocale {
  status: LocaleStatus;
  name: string | null;
  fabric: string | null;
  decoration: string | null;
  description: string | null;
}

/** Represents a product's copy in every authored language. */
export interface ProductLocales {
  uz: ProductLocale;
  ru: ProductLocale;
  en: ProductLocale;
  additional?: Record<string, ProductLocale>;
}

/** Represents the unit price of a quantity range; no maximum means any larger quantity. */
export interface PriceTier {
  minimumQuantity: number;
  maximumQuantity: number | null;
  unitPrice: number;
}

/** Represents a product's price sheet. */
export interface ProductPricing {
  currency: string;
  status: PricingStatus;
  tiers: PriceTier[];
  wording: string | null;
}

/** Represents one image of a product. */
export interface ProductMedia {
  id: string;
  role: MediaRole;
  fileName: string;
  contentType: string;
  byteLength: number;
  sha256: string;
  width: number | null;
  height: number | null;
  hasPreview: boolean;
  alt: string | null;
  sourcePath: string | null;
  isActive?: boolean;
  group?: string | null;
}

/** Represents a fact about a product that somebody has to check. */
export interface ReviewIssue {
  id: string;
  field: string;
  status: IssueStatus;
  question: string;
}

/** Represents where an imported product came from. */
export interface ProductSource {
  kind: string;
  path: string | null;
  sha256: string | null;
  importedAt: string | null;
}

/** Represents a product as stored at one revision. */
export interface ProductDocument {
  id: string;
  garmentType: string;
  variantCode: string;
  designId: string | null;
  status: ProductStatus;
  sortOrder: number;
  sizes: string[];
  fabricCodes: string[];
  decorationCodes: string[];
  tags: string[];
  locales: ProductLocales;
  pricing: ProductPricing | null;
  media: ProductMedia[];
  issues: ReviewIssue[];
  sourceVerbatim: string | null;
  source: ProductSource | null;
  notes: string | null;
  stock: Record<string, number> | null;
  madeToOrder: boolean;
  availability: Availability;
  availableSizes: string[];
}

/** Defines what buyers learn about a product's stock. */
export type Availability = 'in-stock' | 'sold-out' | 'made-to-order' | 'unknown';

/** Represents one row of the stock sheet. */
export interface StockRow {
  id: string;
  garmentType: string;
  status: ProductStatus;
  revision: number;
  nameUz: string | null;
  nameRu: string | null;
  nameEn: string | null;
  previewUrl: string | null;
  sizes: string[];
  stock: Record<string, number> | null;
  madeToOrder: boolean;
  availability: Availability;
}

/** Represents an image with the addresses it is served at. */
export interface MediaView {
  media: ProductMedia;
  url: string;
  previewUrl: string | null;
}

/** Represents a product with its revision, images and collections. */
export interface ProductDetail {
  document: ProductDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
  media: MediaView[];
  collectionIds: string[];
}

/** Represents one card of the product grid. */
export interface ProductSummary {
  id: string;
  garmentType: string;
  variantCode: string;
  status: ProductStatus;
  sortOrder: number;
  nameUz: string | null;
  nameRu: string | null;
  nameEn: string | null;
  retailPrice: number | null;
  wholesalePrice: number | null;
  pricingStatus: PricingStatus | null;
  localesApproved: number;
  unconfirmedTranslations?: number;
  languagesTotal?: number;
  collectionIds?: string[];
  openIssues: number;
  mediaCount: number;
  primaryImageUrl: string | null;
  primaryPreviewUrl: string | null;
  tags: string[];
  revision: number;
  updatedAt: string;
  availability: Availability;
  stockTotal: number | null;
}

/** Represents one entry of a product's history. */
export interface RevisionSummary {
  revision: number;
  savedAt: string;
  summary: string;
}

/** Represents a collection's name in each core language. */
export interface CollectionNames {
  uz: string;
  ru: string | null;
  en: string | null;
}

/** Represents an ordered selection of products as stored. */
export interface CollectionDocument {
  id: string;
  names: CollectionNames;
  description: string | null;
  productIds: string[];
  isPublished: boolean;
  sortOrder: number;
}

/** Represents a collection with its revision. */
export interface CollectionDetail {
  document: CollectionDocument;
  revision: number;
  updatedAt: string;
}

/** Represents a kind of garment and its name in each core language. */
export interface GarmentType {
  key: string;
  uz: string;
  ru: string;
  en: string;
}

/** Represents the catalogue's defaults: brand name, price note, sizes, contact lines and garment types. */
export interface CatalogueSettings {
  brandName: string;
  currency: string;
  garmentTypes: GarmentType[];
  sizePreset: string[];
  contactLines: string[];
  priceNote: string | null;
}

/** Represents the settings with their revision and the import folder. */
export interface SettingsEnvelope {
  settings: CatalogueSettings;
  revision: number;
  sourceRoot: string | null;
}

/** Represents a bulk command's outcome: how many products changed, and why the rest did not. */
export interface BulkResult {
  changed: number;
  skipped: string[];
}

/** Represents what a workspace import did. */
export interface ImportReport {
  sourceRoot: string;
  scanned: number;
  created: number;
  updated: number;
  unchanged: number;
  imagesStored: number;
  warnings: string[];
}

/** Represents a product image in the public feed. */
export interface PublicImage {
  role: MediaRole;
  url: string;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
  alt: string | null;
  sha256: string;
}

/** Represents a product's price sheet in the public feed. */
export interface PublicPricing {
  currency: string;
  status: PricingStatus;
  retail: number | null;
  wholesale: number | null;
  tiers: PriceTier[];
  wording: string | null;
}

/** Represents a product in the public feed. */
export interface PublicProduct {
  id: string;
  garmentType: string;
  garmentName: string;
  variantCode: string;
  name: string | null;
  fabric: string | null;
  decoration: string | null;
  description: string | null;
  localeStatus: LocaleStatus;
  sizes: string[];
  pricing: PublicPricing | null;
  images: PublicImage[];
  tags: string[];
  availability: Availability;
  availableSizes: string[] | null;
}

/** Represents a published collection in the public feed. */
export interface PublicCollection {
  id: string;
  name: string;
  description: string | null;
  productIds: string[];
}

/** Represents the public feed in one language. */
export interface PublicCatalogue {
  brand: string;
  currency: string;
  locale: LocaleCode;
  generatedAt: string;
  priceNote: string | null;
  garmentTypes: GarmentType[];
  collections: PublicCollection[];
  products: PublicProduct[];
}

/** Defines the product fields a create or an update sends. */
export interface ProductInput {
  expectedRevision?: number;
  id?: string;
  garmentType: string;
  variantCode?: string;
  designId?: string | null;
  status: ProductStatus;
  sortOrder: number;
  sizes: string[];
  fabricCodes: string[];
  decorationCodes: string[];
  tags: string[];
  locales: ProductLocales;
  pricing: ProductPricing | null;
  media?: { id: string; role: MediaRole; alt: string | null; isActive?: boolean; group?: string | null }[];
  issues: ReviewIssue[];
  notes: string | null;
  stock?: Record<string, number> | null;
  madeToOrder?: boolean;
  changeSummary?: string;
}

/** Defines the filters of the product grid. */
export interface ProductFilter {
  q?: string;
  garmentType?: string;
  status?: string;
  collection?: string;
  tag?: string;
}

/** Represents one row of the copy grid. */
export interface ProductCopyRow {
  id: string;
  garmentType: string;
  status: ProductStatus;
  revision: number;
  previewUrl: string | null;
  locales: ProductLocales;
}
