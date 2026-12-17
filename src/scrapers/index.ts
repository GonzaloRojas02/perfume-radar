/**
 * Scrapers barrel export
 * Central registry of all store scrapers
 */

export * from './types';
export * from './bagliore';

import type { IStoreScraper, ScraperConfig } from './types';
import { createBaglioreScraper } from './bagliore';

/**
 * Registry of available scrapers
 */
export const scrapersRegistry: Map<string, () => IStoreScraper> = new Map([
  ['bagliore-ar', createBaglioreScraper],
]);

/**
 * Get scraper by store ID
 */
export function getScraper(storeId: string): IStoreScraper | null {
  const factory = scrapersRegistry.get(storeId);
  return factory ? factory() : null;
}

/**
 * Register a new scraper
 */
export function registerScraper(storeId: string, factory: () => IStoreScraper): void {
  scrapersRegistry.set(storeId, factory);
}

/**
 * List all registered scrapers
 */
export function listScrapers(): string[] {
  return Array.from(scrapersRegistry.keys());
}

/**
 * Scraper configuration for Bagliore (exported for reference)
 */
export const BAGLIORE_SCRAPER_CONFIG: ScraperConfig = {
  storeId: 'bagliore-ar',
  baseUrl: 'https://bagliore.com.ar',
  listingUrls: [
    'https://bagliore.com.ar',
    'https://bagliore.com.ar/collections/todos',
    'https://bagliore.com.ar/collections/perfumes',
  ],
  timeoutMs: 15000,
  rateLimitMs: 1000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
  },
  followPagination: true,
  maxPages: 50,
};