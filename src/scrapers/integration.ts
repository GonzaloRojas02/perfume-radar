/**
 * Scraper Integration Module
 *
 * Runs all store scrapers locally and merges results into a single JSON file
 * that the web app reads at build time or runtime.
 *
 * Usage:
 *   npx tsx src/scrapers/integration.ts           # Full scrape all stores
 *   npx tsx src/scrapers/integration.ts bagliore-ar  # Single store
 *   npx tsx src/scrapers/integration.ts --list     # List available stores
 */

import { getScraper, listScrapers, registerScraper } from './index';
import type { IStoreScraper, ScraperResult, NormalizedProduct, ScraperConfig } from './types';
import type { Store, Perfume, PriceEntry, PerfumeWithPrices, Currency, Availability } from '../types';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';

// ============================================
// OUTPUT FILE CONFIGURATION
// ============================================

const OUTPUT_DIR = join(process.cwd(), 'public', 'data');
const OUTPUT_FILE = join(OUTPUT_DIR, 'prices.json');
const STORES_FILE = join(OUTPUT_DIR, 'stores.json');

// ============================================
// ARGENTINE STORES CONFIGURATION
// ============================================

/**
 * All Argentine stores with their scraper configs
 * Each must be registered in scrapers/index.ts
 */
export const ARGENTINE_STORES: ScraperConfig[] = [
  {
    storeId: 'bagliore',
    baseUrl: 'https://bagliore.com.ar',
    listingUrls: [
      'https://bagliore.com.ar/collections/all',
      'https://bagliore.com.ar/collections/todos',
      'https://bagliore.com.ar/collections/perfumes',
      'https://bagliore.com.ar/collections/fragancias',
      'https://bagliore.com.ar/perfumes',
      'https://bagliore.com.ar/productos',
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
  },
  // TODO: Add configs for other stores as scrapers are implemented
  // {
  //   storeId: 'oasis-esencias',
  //   baseUrl: 'https://www.oasisesencias.com.ar',
  //   listingUrls: [...],
  //   ...
  // },
];

/**
 * Store metadata for the web app
 */
export const STORE_METADATA: Record<string, Omit<Store, 'id'>> = {
  bagliore: {
    name: 'Bagliore',
    baseUrl: 'https://bagliore.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  'oasis-esencias': {
    name: 'Oasis Esencias',
    baseUrl: 'https://www.oasisesencias.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-01-20T10:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  rouge: {
    name: 'Rouge',
    baseUrl: 'https://www.rouge.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-02-01T10:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  juleriaque: {
    name: 'Juleriaque',
    baseUrl: 'https://www.juleriaque.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-03-01T10:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  pigmento: {
    name: 'Pigmento',
    baseUrl: 'https://www.pigmento.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-03-15T10:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  'lumia-concept': {
    name: 'Lumia Concept',
    baseUrl: 'https://www.lumiaconcept.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-04-01T10:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  qpoint: {
    name: 'Qpoint',
    baseUrl: 'https://qpoint.com.ar/',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  magnetic: {
    name: 'Magnetic Perfumes',
    baseUrl: 'https://www.magneticperfumes.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: new Date().toISOString(),
  },
};

// ============================================
// DATA MERGING LOGIC
// ============================================

/**
 * Merge scraped products into the web app's data format
 */
export function mergeScrapedData(
  results: Map<string, ScraperResult<NormalizedProduct[]>>
): {
  stores: Store[];
  perfumes: Perfume[];
  priceEntries: PriceEntry[];
  perfumesWithPrices: PerfumeWithPrices[];
  lastUpdated: string;
} {
  const allNormalized: NormalizedProduct[] = [];
  const storeErrors: string[] = [];

  // Collect all normalized products from all stores
  for (const [storeId, result] of results) {
    if (result.success && result.data.length > 0) {
      allNormalized.push(...result.data);
    } else if (!result.success) {
      storeErrors.push(`${storeId}: ${result.errors.map(e => e.message).join('; ')}`);
    }
  }

  // Group by perfume ID to merge duplicates across stores
  const perfumeMap = new Map<string, Perfume>();
  const priceEntries: PriceEntry[] = [];
  const now = new Date().toISOString();

  for (const normalized of allNormalized) {
    const { perfume, priceEntry } = normalized;

    // Create/update perfume entry
    const existingPerfume = perfumeMap.get(perfume.id);
    if (!existingPerfume || (perfume.updatedAt && new Date(perfume.updatedAt) > new Date(existingPerfume.updatedAt))) {
      perfumeMap.set(perfume.id, {
        ...perfume,
        id: perfume.id,
        createdAt: existingPerfume?.createdAt || now,
        updatedAt: now,
      } as Perfume);
    }

    // Add price entry
    priceEntries.push({
      ...priceEntry,
      id: priceEntry.id || `${priceEntry.storeId}-${priceEntry.perfumeId}-${Date.now()}`,
      recordedAt: priceEntry.recordedAt || now,
    } as PriceEntry);
  }

  // Convert to arrays
  const perfumes = Array.from(perfumeMap.values());
  const stores = Object.entries(STORE_METADATA)
    .filter(([id]) => ARGENTINE_STORES.some(s => s.storeId === id))
    .map(([id, meta]) => ({ id, ...meta }));

  // Build PerfumeWithPrices (aggregate prices per perfume)
  const perfumesWithPrices = buildPerfumesWithPrices(perfumes, priceEntries, stores);

  console.log(`\n📊 Merged ${perfumes.length} unique perfumes with ${priceEntries.length} price entries`);
  console.log(`   Stores: ${stores.length}`);
  if (storeErrors.length > 0) {
    console.log(`   Errors: ${storeErrors.join(', ')}`);
  }

  return {
    stores,
    perfumes,
    priceEntries,
    perfumesWithPrices,
    lastUpdated: now,
  };
}

/**
 * Build PerfumeWithPrices by aggregating price entries per perfume
 */
function buildPerfumesWithPrices(
  perfumes: Perfume[],
  priceEntries: PriceEntry[],
  stores: Store[]
): PerfumeWithPrices[] {
  // Group prices by perfume ID
  const pricesByPerfume = new Map<string, PriceEntry[]>();
  for (const entry of priceEntries) {
    if (!pricesByPerfume.has(entry.perfumeId)) {
      pricesByPerfume.set(entry.perfumeId, []);
    }
    pricesByPerfume.get(entry.perfumeId)!.push(entry);
  }

  // Get trusted store IDs
  const trustedStoreIds = stores
    .filter(s => s.trustLevel === 'trusted' || s.trustLevel === 'verified')
    .map(s => s.id);

  return perfumes.map(perfume => {
    const prices = pricesByPerfume.get(perfume.id) || [];

    // Current prices (most recent per store)
    const currentPrices = new Map<string, PriceEntry>();
    for (const price of prices.sort((a, b) =>
      new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
    )) {
      if (!currentPrices.has(price.storeId)) {
        currentPrices.set(price.storeId, price);
      }
    }

    const currentPriceList = Array.from(currentPrices.values());
    const inStockPrices = currentPriceList.filter(p =>
      p.availability === 'in_stock' || p.availability === 'limited'
    );

    // Best price from trusted stores
    const trustedPrices = inStockPrices.filter(p => trustedStoreIds.includes(p.storeId));
    const bestPrice = trustedPrices.length > 0
      ? trustedPrices.reduce((min, p) => p.price < min.price ? p : min)
      : inStockPrices.reduce((min, p) => p.price < min.price ? p : inStockPrices[0]);

    // Stats
    const allPrices = currentPriceList.map(p => p.price);
    const stats = allPrices.length > 0 ? {
      minPrice: Math.min(...allPrices),
      maxPrice: Math.max(...allPrices),
      avgPrice: allPrices.reduce((a, b) => a + b, 0) / allPrices.length,
      storeCount: inStockPrices.length,
      trustedStoreCount: trustedPrices.length,
      currency: 'ARS' as Currency,
    } : undefined;

    return {
      ...perfume,
      prices: currentPriceList,
      bestPrice,
      stats,
    };
  });
}

// ============================================
// SCRAPER EXECUTION
// ============================================

/**
 * Run scraper for a specific store
 */
export async function scrapeStore(storeId: string, maxPages?: number): Promise<ScraperResult<NormalizedProduct[]>> {
  const scraper = getScraper(storeId);
  if (!scraper) {
    throw new Error(`Scraper not found: ${storeId}. Available: ${listScrapers().join(', ')}`);
  }

  // Override maxPages if provided
  if (maxPages && maxPages > 0) {
    scraper.config.maxPages = maxPages;
  }

  console.log(`🚀 Scraping ${storeId}...`);
  const result = await scraper.scrapeAll();

  console.log(`   Found: ${result.meta.productsFound}, Normalized: ${result.meta.productsNormalized}`);
  if (result.errors.length > 0) {
    console.log(`   Errors: ${result.errors.length}`);
    for (const err of result.errors.slice(0, 3)) {
      console.log(`     [${err.code}] ${err.message}`);
    }
    if (result.errors.length > 3) console.log(`     ... and ${result.errors.length - 3} more`);
  }

  return result;
}

/**
 * Run scrapers for all registered stores
 */
export async function scrapeAllStores(maxPages?: number): Promise<Map<string, ScraperResult<NormalizedProduct[]>>> {
  const results = new Map<string, ScraperResult<NormalizedProduct[]>>();

  for (const config of ARGENTINE_STORES) {
    const storeId = config.storeId;
    const scraper = getScraper(storeId);

    if (!scraper) {
      console.log(`⏭️  Skipping ${storeId} - scraper not implemented yet`);
      continue;
    }

    if (maxPages && maxPages > 0) {
      scraper.config.maxPages = maxPages;
    }

    try {
      const result = await scrapeStore(storeId);
      results.set(storeId, result);

      // Rate limit between stores
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      console.error(`❌ Failed to scrape ${storeId}:`, error);
      results.set(storeId, {
        success: false,
        data: [],
        errors: [{
          code: 'UNKNOWN',
          message: error instanceof Error ? error.message : 'Unknown error',
        }],
        meta: {
          storeId,
          scrapedAt: new Date().toISOString(),
          productsFound: 0,
          productsNormalized: 0,
          durationMs: 0,
          sourceUrls: [],
        },
      });
    }
  }

  return results;
}

// ============================================
// FILE OUTPUT
// ============================================

/**
 * Save merged data to JSON files
 */
export function saveDataFiles(data: ReturnType<typeof mergeScrapedData>): void {
  // Ensure output directory exists
  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  // Save prices.json (main data file for web app)
  const pricesData = {
    version: 1,
    lastUpdated: data.lastUpdated,
    stores: data.stores,
    perfumes: data.perfumes,
    priceEntries: data.priceEntries,
    perfumesWithPrices: data.perfumesWithPrices,
  };

  writeFileSync(OUTPUT_FILE, JSON.stringify(pricesData, null, 2));
  console.log(`\n💾 Saved prices data to: ${OUTPUT_FILE}`);

  // Save stores.json (lightweight store list)
  const storesData = {
    version: 1,
    lastUpdated: data.lastUpdated,
    stores: data.stores,
  };

  writeFileSync(STORES_FILE, JSON.stringify(storesData, null, 2));
  console.log(`💾 Saved stores data to: ${STORES_FILE}`);
}

/**
 * Load existing data from JSON files (for incremental updates)
 */
export function loadExistingData(): ReturnType<typeof mergeScrapedData> | null {
  try {
    if (!existsSync(OUTPUT_FILE)) return null;
    const data = JSON.parse(readFileSync(OUTPUT_FILE, 'utf-8'));
    return data;
  } catch {
    return null;
  }
}

// ============================================
// CLI ENTRY POINT
// ============================================

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.includes('--list') || args.includes('-l')) {
    console.log('📋 Available Argentine stores:');
    for (const store of ARGENTINE_STORES) {
      const meta = STORE_METADATA[store.storeId];
      const hasScraper = !!getScraper(store.storeId);
      console.log(`  ${hasScraper ? '✅' : '⏳'} ${store.storeId} - ${meta?.name || 'Unknown'}`);
    }
    console.log('\nUsage: npx tsx src/scrapers/integration.ts [store-id] [options]');
    console.log('       npx tsx src/scrapers/integration.ts --list');
    console.log('Options:');
    console.log('  --max-pages N    Limit pages per store');
    console.log('  --verbose        Show detailed output');
    return;
  }

  const targetStore = args.find(a => !a.startsWith('-'));
  const maxPagesArg = args.find(a => a.startsWith('--max-pages'));
  const maxPages = maxPagesArg ? parseInt(maxPagesArg.split('=')[1], 10) : undefined;
  const verbose = args.includes('--verbose') || args.includes('-v');

  console.log('='.repeat(60));
  console.log('🛒 PERFUME PRICE TRACKER - LOCAL SCRAPER');
  console.log('='.repeat(60));

  let results: Map<string, ScraperResult<NormalizedProduct[]>>;

  if (targetStore) {
    // Single store scrape
    const result = await scrapeStore(targetStore, maxPages);
    results = new Map([[targetStore, result]]);
  } else {
    // Full scrape all stores
    console.log(`\n🔍 Scraping ${ARGENTINE_STORES.length} Argentine stores...\n`);
    results = await scrapeAllStores(maxPages);
  }

  // Merge all results
  console.log('\n🔀 Merging data...');
  const mergedData = mergeScrapedData(results);

  // Save to files
  saveDataFiles(mergedData);

  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('✅ SCRAPE COMPLETE');
  console.log('='.repeat(60));
  console.log(`Stores: ${mergedData.stores.length}`);
  console.log(`Unique perfumes: ${mergedData.perfumes.length}`);
  console.log(`Price entries: ${mergedData.priceEntries.length}`);
  console.log(`Perfumes with prices: ${mergedData.perfumesWithPrices.length}`);
  console.log(`Last updated: ${mergedData.lastUpdated}`);
  console.log(`\n📁 Data saved to: public/data/prices.json`);
  console.log(`\n💡 Next steps:`);
  console.log(`   1. Run 'npm run build' to rebuild the web app`);
  console.log(`   2. Run 'npm run dev' to preview locally`);
  console.log(`   3. Deploy to Vercel - it will use the JSON data`);

  // Check for stores with no data
  const emptyStores = mergedData.stores.filter(s =>
    !mergedData.priceEntries.some(pe => pe.storeId === s.id)
  );
  if (emptyStores.length > 0) {
    console.log(`\n⚠️  Stores with no scraped data: ${emptyStores.map(s => s.name).join(', ')}`);
    console.log(`   Implement scrapers for these stores in src/scrapers/`);
  }
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1].endsWith('integration.ts')) {
  main().catch(console.error);
}

export { main as runIntegration };