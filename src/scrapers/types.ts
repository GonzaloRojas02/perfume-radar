/**
 * Scraper types and interfaces for the perfume price tracker
 * Defines the contract for store-specific scrapers
 */

import type { Perfume, PriceEntry, Store, Currency, Availability, Concentration, Gender } from '../types';

/**
 * Raw product data as extracted from the source (before normalization)
 */
export interface RawProduct {
  /** Source URL of the product page */
  url: string;
  /** Product name as displayed */
  name: string;
  /** Brand name */
  brand: string;
  /** Price in store currency (as number) */
  price: number;
  /** Currency code */
  currency: Currency;
  /** Availability status */
  availability: Availability;
  /** Original price if on promotion */
  originalPrice?: number;
  /** Size in ml (extracted from name or variants) */
  sizeMl?: number;
  /** Concentration (extracted from name) */
  concentration?: string;
  /** Gender (extracted from name/category) */
  gender?: Gender;
  /** Product image URL */
  imageUrl?: string;
  /** SKU or product ID from store */
  sku?: string;
  /** Stock count if available */
  stockCount?: number;
  /** Whether this is a promotion/sale */
  isPromotion: boolean;
  /** Raw data for debugging */
  rawData?: Record<string, unknown>;
}

/**
 * Normalized product ready for storage
 */
export interface NormalizedProduct {
  /** Perfume data (for upserting into perfume catalog) */
  perfume: Omit<Perfume, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
  /** Price entry for this store */
  priceEntry: Omit<PriceEntry, 'id' | 'recordedAt'> & { recordedAt?: string };
}

/**
 * Scraper result with metadata
 */
export interface ScraperResult<T = NormalizedProduct[]> {
  /** Whether scraping succeeded */
  success: boolean;
  /** Normalized products */
  data: T;
  /** Errors encountered during scraping */
  errors: ScraperError[];
  /** Metadata about the scrape */
  meta: ScraperMeta;
}

/**
 * Individual scraper error
 */
export interface ScraperError {
  /** Error code for programmatic handling */
  code: 'NETWORK_ERROR' | 'PARSE_ERROR' | 'SELECTOR_CHANGED' | 'NO_PRODUCTS' | 'RATE_LIMITED' | 'UNKNOWN';
  /** Human-readable message */
  message: string;
  /** URL or context where error occurred */
  context?: string;
  /** Original error if available */
  originalError?: Error;
}

/**
 * Scraper execution metadata
 */
export interface ScraperMeta {
  /** Store ID that was scraped */
  storeId: string;
  /** Timestamp of scrape */
  scrapedAt: string;
  /** Number of products found */
  productsFound: number;
  /** Number of products successfully normalized */
  productsNormalized: number;
  /** Duration in milliseconds */
  durationMs: number;
  /** Source URLs scraped */
  sourceUrls: string[];
}

/**
 * Configuration for a store scraper
 */
export interface ScraperConfig {
  /** Store ID (must match Store.id) */
  storeId: string;
  /** Base URL of the store */
  baseUrl: string;
  /** Category/listing URLs to scrape */
  listingUrls: string[];
  /** Request timeout in ms */
  timeoutMs: number;
  /** Rate limit between requests in ms */
  rateLimitMs: number;
  /** Custom headers */
  headers?: Record<string, string>;
  /** Whether to follow pagination */
  followPagination: boolean;
  /** Maximum pages to scrape (0 = unlimited) */
  maxPages: number;
}

/**
 * Interface that all store scrapers must implement
 */
export interface IStoreScraper {
  /** Store identifier */
  readonly storeId: string;
  /** Store configuration */
  readonly config: ScraperConfig;
  /** Scrape all products from the store */
  scrapeAll(): Promise<ScraperResult>;
  /** Scrape a single product by URL */
  scrapeProduct(url: string): Promise<ScraperResult<NormalizedProduct>>;
  /** Test if scraper can connect to store */
  healthCheck(): Promise<boolean>;
}