/**
 * Vercel Serverless Function - Real-time Multi-Store Perfume Search
 *
 * GET /api/search?q=perfume+name
 *
 * Searches multiple Argentine perfume stores in parallel and returns
 * structured product data with prices in ARS.
 *
 * Fully self-contained for Vercel serverless environment:
 * - Zero external imports (no broken relative paths in serverless)
 * - Native fetch with AbortSignal.timeout()
 * - Parallel queries via Promise.allSettled
 * - Comprehensive error handling - never returns raw HTTP 500
 *
 * Response format (HTTP 200 always):
 * {
 *   "success": true,
 *   "query": "Hawas Ice",
 *   "results": [
 *     {
 *       "name": "Hawas Ice",
 *       "brand": "Rasasi",
 *       "concentration": "EDP",
 *       "sizeMl": 100,
 *       "gender": "Men",
 *       "price": 85000,
 *       "currency": "ARS",
 *       "availability": "in_stock",
 *       "stockCount": 5,
 *       "imageUrl": "https://...",
 *       "productUrl": "https://bagliore.com.ar/productos/...",
 *       "storeId": "bagliore",
 *       "storeName": "Bagliore",
 *       "isPromotion": false,
 *       "query": "Hawas Ice",
 *       "searchedAt": "2024-12-17T..."
 *     }
 *   ],
 *   "totalFound": 3,
 *   "durationMs": 1234,
 *   "storesQueried": ["bagliore", "parfumerie", "juleriaque"],
 *   "storesSucceeded": ["bagliore", "parfumerie"],
 *   "storesFailed": ["juleriaque"],
 *   "errors": { "juleriaque": "Timeout al conectar (3500ms)" }
 * }
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';

// ============================================
// TYPES (self-contained, no external imports)
// ============================================

type Currency = 'ARS';
type Availability = 'in_stock' | 'out_of_stock' | 'limited' | 'pre_order' | 'discontinued';
type Gender = 'Men' | 'Women' | 'Unisex';
type Concentration = 'Parfum' | 'EDP' | 'EDT' | 'EDC' | 'Aftershave' | 'Extrait';
type StoreId = 'bagliore' | 'parfumerie' | 'juleriaque' | 'rouge' | 'pigmento' | 'oasis-esencias' | 'lumia-concept';

interface LiveSearchResult {
  name: string;
  brand: string;
  concentration: Concentration | string;
  sizeMl: number;
  gender: Gender;
  price: number;
  currency: Currency;
  availability: Availability;
  stockCount?: number;
  imageUrl?: string;
  productUrl: string;
  storeId: StoreId;
  storeName: string;
  isPromotion: boolean;
  originalPrice?: number;
  query: string;
  searchedAt: string;
}

interface StoreError {
  storeId: StoreId;
  message: string;
}

interface LiveSearchResponse {
  success: boolean;
  query: string;
  results: LiveSearchResult[];
  totalFound: number;
  durationMs: number;
  storesQueried: StoreId[];
  storesSucceeded: StoreId[];
  storesFailed: StoreId[];
  errors: Record<StoreId, string>;
}

// ============================================
// STORE CONFIGURATIONS
// ============================================

interface StoreConfig {
  id: StoreId;
  name: string;
  baseUrl: string;
  searchUrls: string[]; // Multiple URL patterns to try
  timeoutMs: number;
  headers: Record<string, string>;
  // Parser hints for non-standard JSON-LD
  parserHints?: {
    productUrlSelector?: string; // CSS selector if JSON-LD fails
    priceSelector?: string;
    nameSelector?: string;
  };
}

const STORE_CONFIGS: StoreConfig[] = [
  {
    id: 'bagliore',
    name: 'Bagliore',
    baseUrl: 'https://www.bagliore.com.ar',
    searchUrls: [
      'https://www.bagliore.com.ar/search?q={query}',
      'https://www.bagliore.com.ar/productos?q={query}',
    ],
    timeoutMs: 3500,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
  {
    id: 'parfumerie',
    name: 'Parfumerie',
    baseUrl: 'https://www.parfumerie.com.ar',
    searchUrls: [
      'https://www.parfumerie.com.ar/search?q={query}',
      'https://www.parfumerie.com.ar/productos?q={query}',
      'https://www.parfumerie.com.ar/collections/todos?q={query}',
    ],
    timeoutMs: 3500,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
  {
    id: 'juleriaque',
    name: 'Juleriaque',
    baseUrl: 'https://www.juleriaque.com.ar',
    searchUrls: [
      'https://www.juleriaque.com.ar/search?q={query}',
      'https://www.juleriaque.com.ar/productos?q={query}',
      'https://www.juleriaque.com.ar/collections/todos?q={query}',
    ],
    timeoutMs: 3500,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
  // Ready for future activation - just add to activeStores array below
  {
    id: 'rouge',
    name: 'Rouge',
    baseUrl: 'https://www.rouge.com.ar',
    searchUrls: [
      'https://www.rouge.com.ar/search?q={query}',
      'https://www.rouge.com.ar/productos?q={query}',
      'https://www.rouge.com.ar/collections/todos?q={query}',
    ],
    timeoutMs: 3500,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
  {
    id: 'pigmento',
    name: 'Pigmento',
    baseUrl: 'https://www.pigmento.com.ar',
    searchUrls: [
      'https://www.pigmento.com.ar/search?q={query}',
      'https://www.pigmento.com.ar/productos?q={query}',
      'https://www.pigmento.com.ar/collections/todos?q={query}',
    ],
    timeoutMs: 3500,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
];

// Active stores to query (add more as they're verified)
const ACTIVE_STORES: StoreId[] = ['bagliore', 'parfumerie', 'juleriaque'];

// ============================================
// JSON-LD EXTRACTION (shared logic)
// ============================================

interface JsonLdProduct {
  '@context': string;
  '@type': 'Product';
  '@id'?: string;
  sku?: string;
  name: string;
  brand?: { '@type': 'Brand'; name: string } | string;
  description?: string;
  image?: string | string[];
  weight?: string;
  offers?: {
    '@type': 'Offer';
    priceCurrency: string;
    price: number | string;
    availability: string;
    inventoryLevel?: { value: number };
    seller?: { '@type': 'Organization'; name: string };
  };
  mainEntityOfPage?: { '@type': 'WebPage'; '@id': string };
}

function extractJsonLdProducts(html: string): JsonLdProduct[] {
  const products: JsonLdProduct[] = [];
  const jsonLdRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = jsonLdRegex.exec(html)) !== null) {
    try {
      const jsonText = match[1].trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonText);
      } catch {
        const objects = jsonText.split('\n').filter(line => line.trim().startsWith('{'));
        for (const objText of objects) {
          try {
            parsed = JSON.parse(objText);
            if (parsed && typeof parsed === 'object' && '@type' in parsed && parsed['@type'] === 'Product') {
              products.push(parsed as JsonLdProduct);
            } else if (Array.isArray(parsed)) {
              for (const p of parsed) {
                if (p && typeof p === 'object' && '@type' in p && p['@type'] === 'Product') {
                  products.push(p as JsonLdProduct);
                }
              }
            }
          } catch {
            // Ignore
          }
        }
        continue;
      }

      if (parsed && typeof parsed === 'object') {
        if ('@type' in parsed && parsed['@type'] === 'Product') {
          products.push(parsed as JsonLdProduct);
        } else if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (p && typeof p === 'object' && '@type' in p && p['@type'] === 'Product') {
              products.push(p as JsonLdProduct);
            }
          }
        } else if ('@graph' in parsed && Array.isArray(parsed['@graph'])) {
          for (const p of parsed['@graph']) {
            if (p && typeof p === 'object' && '@type' in p && p['@type'] === 'Product') {
              products.push(p as JsonLdProduct);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  return products;
}

// ============================================
// NAME PARSING (shared logic)
// ============================================

function parseProductName(fullName: string): {
  sizeMl: number | undefined;
  concentration: string | undefined;
  gender: Gender | undefined;
  cleanName: string;
} {
  let cleanName = fullName.trim();
  let sizeMl: number | undefined;
  let concentration: string | undefined;
  let gender: Gender | undefined;

  // Extract size (ml)
  const sizeMatch = fullName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
  if (sizeMatch) {
    sizeMl = parseFloat(sizeMatch[1].replace(',', '.'));
    cleanName = cleanName.replace(sizeMatch[0], '').trim();
  }

  // Extract concentration
  const concentrationPatterns = [
    /\b(Extrait|Parfum|EDP|EDT|EDC|Eau de Parfum|Eau de Toilette|Eau de Cologne|Aftershave)\b/i,
  ];
  for (const pattern of concentrationPatterns) {
    const match = fullName.match(pattern);
    if (match) {
      concentration = normalizeConcentration(match[1]);
      cleanName = cleanName.replace(match[0], '').trim();
      break;
    }
  }

  // Extract gender
  const genderPatterns = [
    { pattern: /\b(Mujer|Women|Femenino|Para mujer|Dama)\b/i, value: 'Women' as Gender },
    { pattern: /\b(Hombre|Men|Masculino|Para hombre|Caballero)\b/i, value: 'Men' as Gender },
    { pattern: /\b(Unisex|Mixto|Unissex)\b/i, value: 'Unisex' as Gender },
  ];
  for (const { pattern, value } of genderPatterns) {
    if (pattern.test(fullName)) {
      gender = value;
      cleanName = cleanName.replace(pattern, '').trim();
      break;
    }
  }

  // Clean up
  cleanName = cleanName
    .replace(/\s+/g, ' ')
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\b(decant|muestra|sample|tester)\b/gi, '')
    .trim();

  if (!cleanName) cleanName = fullName;

  return { sizeMl, concentration, gender, cleanName };
}

function normalizeConcentration(input: string): string {
  const normalized = input.toLowerCase().trim();
  const map: Record<string, string> = {
    'extrait': 'Extrait',
    'parfum': 'Parfum',
    'edp': 'EDP',
    'eau de parfum': 'EDP',
    'edt': 'EDT',
    'eau de toilette': 'EDT',
    'edc': 'EDC',
    'eau de cologne': 'EDC',
    'aftershave': 'Aftershave',
  };
  return map[normalized] || input.toUpperCase();
}

const availabilityMap: Record<string, Availability> = {
  'http://schema.org/InStock': 'in_stock',
  'https://schema.org/InStock': 'in_stock',
  'InStock': 'in_stock',
  'http://schema.org/OutOfStock': 'out_of_stock',
  'https://schema.org/OutOfStock': 'out_of_stock',
  'OutOfStock': 'out_of_stock',
  'http://schema.org/LimitedAvailability': 'limited',
  'https://schema.org/LimitedAvailability': 'limited',
  'LimitedAvailability': 'limited',
  'http://schema.org/PreOrder': 'pre_order',
  'https://schema.org/PreOrder': 'pre_order',
  'PreOrder': 'pre_order',
  'http://schema.org/Discontinued': 'discontinued',
  'https://schema.org/Discontinued': 'discontinued',
  'Discontinued': 'discontinued',
};

// ============================================
// PARSE JSON-LD PRODUCT
// ============================================

function parseJsonLdProduct(
  jsonLd: JsonLdProduct,
  sourceUrl: string,
  storeId: StoreId,
  storeName: string
): Omit<LiveSearchResult, 'query' | 'searchedAt' | 'storeId' | 'storeName'> | null {
  try {
    // Brand extraction
    let brand = '';
    if (typeof jsonLd.brand === 'string') {
      brand = jsonLd.brand;
    } else if (jsonLd.brand && typeof jsonLd.brand === 'object' && jsonLd.brand.name) {
      brand = jsonLd.brand.name;
    }

    // Offer data
    const offer = jsonLd.offers;
    if (!offer) return null;

    const price = typeof offer.price === 'string' ? parseFloat(offer.price) : offer.price;
    const currency = (offer.priceCurrency as Currency) || 'ARS';

    const availability = availabilityMap[offer.availability] || 'in_stock';
    const stockCount = offer.inventoryLevel?.value;

    // URL - from mainEntityOfPage.@id or @id
    let productUrl = jsonLd.mainEntityOfPage?.['@id'] || jsonLd['@id'] || sourceUrl;

    // Image
    let imageUrl: string | undefined;
    if (jsonLd.image) {
      imageUrl = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
    }

    // Name - parse for size, concentration, gender
    const name = jsonLd.name || '';
    const { sizeMl, concentration, gender, cleanName } = parseProductName(name);

    return {
      name: cleanName,
      brand: brand || 'Unknown',
      price,
      currency,
      availability,
      stockCount,
      imageUrl,
      productUrl,
      concentration: concentration || 'EDP',
      gender: gender || 'Unisex',
      sizeMl: sizeMl || 0,
      isPromotion: false,
      originalPrice: undefined,
    };
  } catch (error) {
    console.error(`[API Search] Error parsing JSON-LD product for ${storeId}:`, error);
    return null;
  }
}

// ============================================
// FETCH WITH TIMEOUT (native AbortSignal.timeout)
// ============================================

async function fetchWithTimeout(url: string, timeoutMs: number, headers: Record<string, string>): Promise<Response> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return response;
}

// ============================================
// SINGLE STORE SEARCH
// ============================================

async function searchStore(
  store: StoreConfig,
  query: string
): Promise<{ results: LiveSearchResult[]; error?: string }> {
  const startTime = Date.now();
  const errors: string[] = [];
  const results: LiveSearchResult[] = [];

  const searchQuery = query.trim();
  const encodedQuery = encodeURIComponent(searchQuery);

  for (const searchUrlTemplate of store.searchUrls) {
    const searchUrl = searchUrlTemplate.replace('{query}', encodedQuery);

    try {
      console.log(`[API Search] ${store.name} searching: ${searchUrl}`);
      const response = await fetchWithTimeout(searchUrl, store.timeoutMs, store.headers);

      if (!response.ok) {
        errors.push(`HTTP ${response.status} for ${searchUrl}`);
        continue;
      }

      const html = await response.text();
      const jsonLdProducts = extractJsonLdProducts(html);

      if (jsonLdProducts.length === 0) {
        console.log(`[API Search] ${store.name}: No JSON-LD products found on ${searchUrl}`);
        continue;
      }

      // Parse each product
      for (const jsonLd of jsonLdProducts) {
        const parsed = parseJsonLdProduct(jsonLd, searchUrl, store.id, store.name);
        if (parsed) {
          // Filter by query relevance (basic check)
          const fullName = `${parsed.brand} ${parsed.name}`.toLowerCase();
          if (
            fullName.includes(searchQuery.toLowerCase()) ||
            parsed.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            parsed.brand.toLowerCase().includes(searchQuery.toLowerCase())
          ) {
            results.push({
              ...parsed,
              query: searchQuery,
              searchedAt: new Date().toISOString(),
              storeId: store.id,
              storeName: store.name,
            });
          }
        }
      }

      // If we got results, break (don't try alternate URLs)
      if (results.length > 0) break;

    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      // Provide user-friendly error messages
      let friendlyError = errMsg;
      if (errMsg.includes('timeout') || errMsg.includes('Timeout') || errMsg.includes('aborted')) {
        friendlyError = `Timeout al conectar con ${store.name} (${store.timeoutMs}ms)`;
      } else if (errMsg.includes('ENOTFOUND') || errMsg.includes('ECONNREFUSED') || errMsg.includes('network')) {
        friendlyError = `No se pudo conectar con ${store.name} (error de red)`;
      } else if (errMsg.includes('403') || errMsg.includes('401')) {
        friendlyError = `${store.name} bloqueó la solicitud (posible anti-bot)`;
      }
      errors.push(`Error searching ${searchUrl}: ${friendlyError}`);
      console.error(`[API Search] ${store.name} error searching ${searchUrl}:`, error);
    }
  }

  // Deduplicate by productUrl
  const uniqueResults = results.filter((result, index, self) =>
    index === self.findIndex(r => r.productUrl === result.productUrl)
  );

  const durationMs = Date.now() - startTime;
  console.log(`[API Search] ${store.name} completed in ${durationMs}ms: ${uniqueResults.length} results${errors.length > 0 ? `, errors: ${errors.join('; ')}` : ''}`);

  return {
    results: uniqueResults,
    error: errors.length > 0 ? errors.join('; ') : undefined,
  };
}

// ============================================
// MULTI-STORE PARALLEL SEARCH
// ============================================

async function searchAllStores(query: string): Promise<LiveSearchResponse> {
  const startTime = Date.now();

  // Get active store configs
  const activeConfigs = STORE_CONFIGS.filter(c => ACTIVE_STORES.includes(c.id));

  if (activeConfigs.length === 0) {
    return {
      success: false,
      query,
      results: [],
      totalFound: 0,
      durationMs: Date.now() - startTime,
      storesQueried: [],
      storesSucceeded: [],
      storesFailed: [],
      errors: {},
    };
  }

  // Query all stores in parallel with Promise.allSettled
  const storePromises = activeConfigs.map(config =>
    searchStore(config, query).then(
      ({ results, error }) => ({ storeId: config.id, results, error }),
      (err) => ({ storeId: config.id, results: [] as LiveSearchResult[], error: String(err) })
    )
  );

  const settled = await Promise.allSettled(storePromises);

  // Aggregate results
  const allResults: LiveSearchResult[] = [];
  const storesSucceeded: StoreId[] = [];
  const storesFailed: StoreId[] = [];
  const errors: Record<StoreId, string> = {};

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      const { storeId, results, error } = outcome.value;
      if (results.length > 0) {
        allResults.push(...results);
        storesSucceeded.push(storeId);
      }
      if (error) {
        errors[storeId] = error;
        if (results.length === 0) {
          storesFailed.push(storeId);
        }
      }
    } else {
      // This shouldn't happen with allSettled, but safety net
      const storeId = activeConfigs[settled.indexOf(outcome)]?.id;
      if (storeId) {
        storesFailed.push(storeId);
        errors[storeId] = outcome.reason instanceof Error ? outcome.reason.message : 'Unknown error';
      }
    }
  }

  // Global deduplication by productUrl (across stores)
  const uniqueResults = allResults.filter((result, index, self) =>
    index === self.findIndex(r => r.productUrl === result.productUrl)
  );

  const durationMs = Date.now() - startTime;
  const storesQueried = activeConfigs.map(c => c.id);

  return {
    success: uniqueResults.length > 0,
    query,
    results: uniqueResults,
    totalFound: uniqueResults.length,
    durationMs,
    storesQueried,
    storesSucceeded,
    storesFailed,
    errors,
  };
}

// ============================================
// VERCEL HANDLER
// ============================================

function setCorsHeaders(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  setCorsHeaders(res);

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // Only allow GET
  if (req.method !== 'GET') {
    res.status(405).json({
      success: false,
      error: 'Method not allowed. Use GET.',
    });
    return;
  }

  // Get query parameter
  const query = (req.query.q as string)?.trim();

  if (!query) {
    res.status(400).json({
      success: false,
      error: 'Missing required query parameter: q',
      example: '/api/search?q=Hawas+Ice',
    });
    return;
  }

  if (query.length < 2) {
    res.status(400).json({
      success: false,
      error: 'Query too short (minimum 2 characters)',
    });
    return;
  }

  try {
    // Search all active stores in parallel
    const result = await searchAllStores(query);

    // Always return HTTP 200 (never 500) - response body contains success/error info
    res.status(200).json(result);

  } catch (error) {
    // Safety net - should never happen with allSettled
    console.error('[API Search] Unexpected error in handler:', error);
    res.status(200).json({
      success: false,
      query,
      results: [],
      totalFound: 0,
      durationMs: 0,
      storesQueried: ACTIVE_STORES,
      storesSucceeded: [],
      storesFailed: ACTIVE_STORES,
      errors: Object.fromEntries(ACTIVE_STORES.map(s => [s, 'Error interno del servidor'])),
    });
  }
}