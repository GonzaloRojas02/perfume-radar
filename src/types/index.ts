/**
 * Core data types for the perfume price tracker
 * All interfaces are designed to be serializable (JSON-compatible)
 */

/** Supported currency codes (ISO 4217) */
export type Currency = 'EUR' | 'USD' | 'GBP' | 'MXN' | 'ARS' | 'COP' | 'CLP' | 'PEN';

/** Perfume concentration types */
export type Concentration = 'Parfum' | 'EDP' | 'EDT' | 'EDC' | 'Aftershave' | 'Extrait';

/** Gender classification */
export type Gender = 'Men' | 'Women' | 'Unisex';

/** Availability status of a product at a store */
export type Availability = 'in_stock' | 'out_of_stock' | 'limited' | 'pre_order' | 'discontinued';

/** Store trust level */
export type TrustLevel = 'trusted' | 'verified' | 'unverified' | 'blocked';

/**
 * Represents a perfume store/retailer
 */
export interface Store {
  /** Unique identifier (slug) */
  id: string;
  /** Display name */
  name: string;
  /** Base URL of the store */
  baseUrl: string;
  /** Trust level assigned by the user */
  trustLevel: TrustLevel;
  /** Whether the store is currently active for scraping/monitoring */
  isActive: boolean;
  /** Country/region code (ISO 3166-1 alpha-2) */
  country: string;
  /** Default currency for this store */
  currency: Currency;
  /** Optional: CSS selector or API endpoint for scraping (future use) */
  scraperConfig?: ScraperConfig;
  /** Creation timestamp (ISO 8601) */
  createdAt: string;
  /** Last update timestamp (ISO 8601) */
  updatedAt: string;
}

/** Configuration for future scraper implementation */
export interface ScraperConfig {
  /** Type of scraper: 'html' for DOM scraping, 'api' for JSON API */
  type: 'html' | 'api';
  /** Base search URL with {query} placeholder */
  searchUrl?: string;
  /** Product page URL pattern with {id} placeholder */
  productUrlPattern?: string;
  /** CSS selectors for HTML scraping */
  selectors?: {
    productList: string;
    productName: string;
    productPrice: string;
    productUrl: string;
    productImage?: string;
    availability?: string;
  };
  /** Request headers if needed */
  headers?: Record<string, string>;
  /** Rate limit in ms between requests */
  rateLimitMs?: number;
}

/**
 * Represents a perfume/fragrance product
 */
export interface Perfume {
  /** Unique identifier (slug) */
  id: string;
  /** Brand/manufacturer name */
  brand: string;
  /** Perfume name */
  name: string;
  /** Concentration type (optional - not all sources provide it) */
  concentration?: Concentration;
  /** Size in milliliters */
  sizeMl: number;
  /** Gender classification (optional - not all sources provide it) */
  gender?: Gender;
  /** Fragrance family (optional) */
  family?: string;
  /** Main notes (optional) - top, heart, base */
  notes?: PerfumeNotes;
  /** Year of launch (optional) */
  launchYear?: number;
  /** Perfumer/nose (optional) */
  perfumer?: string;
  /** Image URL (optional) */
  imageUrl?: string;
  /** Creation timestamp (ISO 8601) */
  createdAt: string;
  /** Last update timestamp (ISO 8601) */
  updatedAt: string;
}

/** Fragrance notes structure */
export interface PerfumeNotes {
  top: string[];
  heart: string[];
  base: string[];
}

/**
 * Represents a product variant (different ml/presentation) within a single product listing
 */
export interface ProductVariant {
  /** Unique identifier for this variant */
  id: string;
  /** Size in milliliters */
  ml: number;
  /** Display label (e.g., "100ml", "50ml", "Travel Size 10ml") */
  label: string;
  /** Current price */
  price: number;
  /** Original price if on promotion */
  originalPrice?: number;
  /** Availability status */
  availability: Availability;
  /** Whether this variant is on promotion */
  isPromotion: boolean;
  /** Discount percentage if provided */
  discount?: number;
  /** Direct URL to this specific variant */
  productUrl: string;
  /** Optional transfer/contado price */
  transferPrice?: number;
  /** Price per ml for easy comparison */
  pricePerMl?: number;
}

/**
 * Represents a price entry for a perfume at a specific store
 */
export interface PriceEntry {
  /** Unique identifier */
  id: string;
  /** Reference to perfume */
  perfumeId: string;
  /** Reference to store */
  storeId: string;
  /** Price amount in the store's currency (price of the currently selected variant, or lowest) */
  price: number;
  /** Currency code */
  currency: Currency;
  /** Direct URL to the product page (main product URL) */
  productUrl: string;
  /** Availability status (of the selected variant, or overall) */
  availability: Availability;
  /** Whether this price is from a promotion/sale */
  isPromotion: boolean;
  /** Original price if on promotion */
  originalPrice?: number;
  /** Optional transfer/contado price (e.g. Bagliore, Oasis Esencias TiendaNube stores) */
  transferPrice?: number;
  /** Discount percentage (0-100) if provided by the source */
  discount?: number;
  /** Timestamp when this price was recorded (ISO 8601) */
  recordedAt: string;
  /** Optional: price per ml for easy comparison */
  pricePerMl?: number;
  /** All available variants for this product at this store */
  variants?: ProductVariant[];
  /** Currently selected variant ml (for client-side variant switching) */
  selectedVariantMl?: number;
}

/**
 * Aggregated view: perfume with its prices across stores
 */
export interface PerfumeWithPrices extends Perfume {
  /** All price entries for this perfume */
  prices: PriceEntry[];
  /** Best current price (lowest in_stock price) */
  bestPrice?: PriceEntry;
  /** Price statistics */
  stats?: PriceStats;
}

/**
 * Price statistics for a perfume
 */
export interface PriceStats {
  /** Lowest price ever recorded */
  minPrice: number;
  /** Highest price ever recorded */
  maxPrice: number;
  /** Average price */
  avgPrice: number;
  /** Number of stores currently selling */
  storeCount: number;
  /** Number of trusted stores selling */
  trustedStoreCount: number;
  /** Currency used for stats (converted to base) */
  currency: Currency;
}

/**
 * Filter options for the perfume list
 */
export interface PerfumeFilters {
  /** Search query (brand, name) */
  query?: string;
  /** Filter by brand */
  brand?: string;
  /** Filter by concentration */
  concentration?: Concentration[];
  /** Filter by size range */
  sizeRange?: { min: number; max: number };
  /** Filter by specific ml sizes (e.g., [50, 100] to show only 50ml and 100ml variants) */
  mlSizes?: number[];
  /** Filter by gender */
  gender?: Gender[];
  /** Filter by price range (in base currency) */
  priceRange?: { min: number; max: number };
  /** Show only trusted stores */
  trustedOnly?: boolean;
  /** Show only in-stock items */
  inStockOnly?: boolean;
  /** Sort field */
  sortBy?: 'name' | 'brand' | 'price' | 'pricePerMl' | 'updatedAt' | 'favorite_first' | 'trusted_first';
  /** Sort direction */
  sortOrder?: 'asc' | 'desc';
}

/**
 * User preferences stored locally
 */
export interface UserPreferences {
  /** Base currency for display and conversion */
  baseCurrency: Currency;
  /** List of trusted store IDs */
  trustedStoreIds: string[];
  /** Preferred stores (pinned to top) */
  preferredStoreIds: string[];
  /** Stores visible in results (showInResults = true) */
  visibleStoreIds: string[];
  /** Theme preference */
  theme: 'light' | 'dark' | 'system';
  /** Items per page */
  pageSize: number;
  /** Default filters */
  defaultFilters: Partial<PerfumeFilters>;
}

/**
 * Exchange rate entry for currency conversion
 */
export interface ExchangeRate {
  from: Currency;
  to: Currency;
  rate: number;
  source: string;
  fetchedAt: string;
}