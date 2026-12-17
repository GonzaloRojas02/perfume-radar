/**
 * Integration Example: Using Bagliore Scraper with Perfume Price Tracker
 *
 * This shows how to:
 * 1. Run the scraper
 * 2. Convert results to the app's data format (Store, Perfume, PriceEntry)
 * 3. Merge with existing data
 * 4. Save to localStorage or file
 *
 * Run with: npx tsx src/scrapers/integration.ts
 */

import { createBaglioreScraper } from './bagliore';
import type { NormalizedProduct, ScraperResult } from './types';
import type { Store, Perfume, PriceEntry, Currency, Availability, Concentration, Gender } from '../types';

// ============================================
// BAGLIORE STORE DEFINITION
// ============================================

export const baglioreStore: Store = {
  id: 'bagliore-ar',
  name: 'Bagliore',
  baseUrl: 'https://bagliore.com.ar',
  trustLevel: 'trusted',
  isActive: true,
  country: 'AR',
  currency: 'ARS',
  scraperConfig: {
    type: 'html',
    searchUrl: 'https://bagliore.com.ar/search?q={query}',
    productUrlPattern: 'https://bagliore.com.ar/productos/{id}',
    selectors: {
      productList: 'article.product, .product-item, [data-product]',
      productName: 'h3 a, .product-name a, .product-title a',
      productPrice: '.price, .product-price, [data-price]',
      productUrl: 'h3 a, .product-name a, .product-title a',
      productImage: 'img.product-image, .product-img img',
      availability: '.stock, .availability, [data-stock]',
    },
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
    },
    rateLimitMs: 1000,
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

/**
 * Convert scraper's NormalizedProduct to app's Perfume and PriceEntry
 */
export function convertToAppFormat(
  normalized: NormalizedProduct,
  storeId: string
): { perfume: Perfume; priceEntry: PriceEntry } {
  const now = new Date().toISOString();

  const perfume: Perfume = {
    id: normalized.perfume.id,
    brand: normalized.perfume.brand,
    name: normalized.perfume.name,
    concentration: normalized.perfume.concentration,
    sizeMl: normalized.perfume.sizeMl,
    gender: normalized.perfume.gender,
    imageUrl: normalized.perfume.imageUrl,
    createdAt: now,
    updatedAt: now,
  };

  const priceEntry: PriceEntry = {
    id: normalized.priceEntry.id,
    perfumeId: normalized.priceEntry.perfumeId,
    storeId: normalized.priceEntry.storeId,
    price: normalized.priceEntry.price,
    currency: normalized.priceEntry.currency,
    productUrl: normalized.priceEntry.productUrl,
    availability: normalized.priceEntry.availability,
    isPromotion: normalized.priceEntry.isPromotion,
    originalPrice: normalized.priceEntry.originalPrice,
    recordedAt: normalized.priceEntry.recordedAt || now,
    pricePerMl: normalized.priceEntry.pricePerMl,
  };

  return { perfume, priceEntry };
}

/**
 * Merge scraped data with existing app data
 * - Upserts perfumes (by id)
 * - Adds new price entries
 * - Updates existing price entries for the same store/perfume (keeps latest)
 */
export function mergeScrapedData(
  scrapedResult: ScraperResult<NormalizedProduct[]>,
  existingPerfumes: Perfume[],
  existingPrices: PriceEntry[]
): { perfumes: Perfume[]; prices: PriceEntry[] } {
  const perfumesMap = new Map(existingPerfumes.map(p => [p.id, p]));
  const pricesMap = new Map(existingPrices.map(p => [`${p.perfumeId}-${p.storeId}`, p]));

  let newPerfumes = 0;
  let updatedPerfumes = 0;
  let newPrices = 0;
  let updatedPrices = 0;

  for (const normalized of scrapedResult.data) {
    const { perfume, priceEntry } = convertToAppFormat(normalized, baglioreStore.id);

    // Upsert perfume
    if (perfumesMap.has(perfume.id)) {
      const existing = perfumesMap.get(perfume.id)!;
      // Update if we have more info (image, etc.)
      if (perfume.imageUrl && !existing.imageUrl) {
        existing.imageUrl = perfume.imageUrl;
      }
      existing.updatedAt = now();
      updatedPerfumes++;
    } else {
      perfumesMap.set(perfume.id, perfume);
      newPerfumes++;
    }

    // Upsert price entry (keyed by perfumeId + storeId)
    const priceKey = `${priceEntry.perfumeId}-${priceEntry.storeId}`;
    if (pricesMap.has(priceKey)) {
      const existing = pricesMap.get(priceKey)!;
      // Only update if newer
      if (new Date(priceEntry.recordedAt) > new Date(existing.recordedAt)) {
        pricesMap.set(priceKey, priceEntry);
        updatedPrices++;
      }
    } else {
      pricesMap.set(priceKey, priceEntry);
      newPrices++;
    }
  }

  console.log(`📊 Merge summary:`);
  console.log(`   Perfumes: ${newPerfumes} new, ${updatedPerfumes} updated`);
  console.log(`   Prices:   ${newPrices} new, ${updatedPrices} updated`);

  return {
    perfumes: Array.from(perfumesMap.values()),
    prices: Array.from(pricesMap.values()),
  };
}

function now(): string {
  return new Date().toISOString();
}

/**
 * Save merged data to localStorage (for browser app)
 */
export function saveToLocalStorage(perfumes: Perfume[], prices: PriceEntry[]): void {
  try {
    localStorage.setItem('perfume-tracker-perfumes', JSON.stringify(perfumes));
    localStorage.setItem('perfume-tracker-prices', JSON.stringify(prices));
    localStorage.setItem('perfume-tracker-last-scrape', new Date().toISOString());
    console.log('💾 Data saved to localStorage');
  } catch (error) {
    console.error('❌ Failed to save to localStorage:', error);
  }
}

/**
 * Load data from localStorage
 */
export function loadFromLocalStorage(): { perfumes: Perfume[]; prices: PriceEntry[] } | null {
  try {
    const perfumes = JSON.parse(localStorage.getItem('perfume-tracker-perfumes') || '[]');
    const prices = JSON.parse(localStorage.getItem('perfume-tracker-prices') || '[]');
    return { perfumes, prices };
  } catch {
    return null;
  }
}

/**
 * Save to JSON file (for Node.js/CLI)
 */
export function saveToFile(perfumes: Perfume[], prices: PriceEntry[], filepath: string): void {
  const fs = require('fs');
  const path = require('path');

  const dir = path.dirname(filepath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const data = {
    store: baglioreStore,
    perfumes,
    prices,
    scrapedAt: new Date().toISOString(),
  };

  fs.writeFileSync(filepath, JSON.stringify(data, null, 2));
  console.log(`💾 Data saved to ${filepath}`);
}

/**
 * Main integration function - run scraper and merge with existing data
 */
export async function runScraperIntegration(
  options: {
    maxPages?: number;
    saveToFile?: string;
    useLocalStorage?: boolean;
  } = {}
): Promise<{ perfumes: Perfume[]; prices: PriceEntry[] }> {
  const scraper = createBaglioreScraper();

  if (options.maxPages) {
    scraper.config.maxPages = options.maxPages;
  }

  console.log('🚀 Starting Bagliore scraper integration...');
  console.log(`   Store: ${baglioreStore.name} (${baglioreStore.id})`);
  console.log(`   Max pages: ${scraper.config.maxPages || 'unlimited'}`);

  // Health check first
  const healthy = await scraper.healthCheck();
  if (!healthy) {
    throw new Error('Store health check failed - cannot reach Bagliore');
  }
  console.log('✅ Health check passed');

  // Scrape all products
  const result = await scraper.scrapeAll();

  if (!result.success && result.data.length === 0) {
    throw new Error(`Scraping failed: ${result.errors.map(e => e.message).join(', ')}`);
  }

  console.log(`📦 Scraped ${result.data.length} products`);

  // Load existing data
  let existingPerfumes: Perfume[] = [];
  let existingPrices: PriceEntry[] = [];

  if (options.useLocalStorage) {
    const loaded = loadFromLocalStorage();
    if (loaded) {
      existingPerfumes = loaded.perfumes;
      existingPrices = loaded.prices;
      console.log(`📂 Loaded ${existingPerfumes.length} existing perfumes, ${existingPrices.length} prices from localStorage`);
    }
  }

  // Merge
  const { perfumes, prices } = mergeScrapedData(result, existingPerfumes, existingPrices);

  // Save
  if (options.saveToFile) {
    saveToFile(perfumes, prices, options.saveToFile);
  }

  if (options.useLocalStorage) {
    saveToLocalStorage(perfumes, prices);
  }

  return { perfumes, prices };
}

// ============================================
// CLI ENTRY POINT
// ============================================

if (import.meta.url === `file://${process.argv[1]}` || require.main === module) {
  const args = process.argv.slice(2);
  const maxPages = args.includes('--max-pages') ? parseInt(args[args.indexOf('--max-pages') + 1], 10) : 3;
  const outputFile = args.includes('--output') ? args[args.indexOf('--output') + 1] : './data/bagliore-scraped.json';
  const useLocalStorage = args.includes('--localstorage');

  runScraperIntegration({ maxPages, saveToFile: outputFile, useLocalStorage })
    .then(({ perfumes, prices }) => {
      console.log('\n✅ Integration complete!');
      console.log(`   Total perfumes: ${perfumes.length}`);
      console.log(`   Total prices: ${prices.length}`);

      // Show sample
      const bagliorePrices = prices.filter(p => p.storeId === 'bagliore-ar');
      console.log(`\n📋 Bagliore prices (${bagliorePrices.length}):`);
      for (const price of bagliorePrices.slice(0, 5)) {
        const perfume = perfumes.find(p => p.id === price.perfumeId);
        if (perfume) {
          console.log(`   • ${perfume.brand} ${perfume.name} ${perfume.concentration} ${perfume.sizeMl}ml - ${price.price} ${price.currency} (${price.availability})`);
        }
      }
    })
    .catch(error => {
      console.error('\n💥 Integration failed:', error.message);
      process.exit(1);
    });
}