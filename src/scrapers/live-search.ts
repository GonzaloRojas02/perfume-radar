/**
 * Live Search Module for Real-time Store Queries
 *
 * Reusable logic for searching Bagliore (and future stores) in real-time
 * Used by both CLI scraper and Vercel Serverless Function
 */

import type { Currency, Availability, Gender, Concentration } from '../types';

// ============================================
// TYPES
// ============================================

export interface LiveSearchResult {
  /** Product name (clean, without size/concentration) */
  name: string;
  /** Brand name */
  brand: string;
  /** Concentration (EDP, EDT, Parfum, Extrait, etc.) */
  concentration: Concentration | string;
  /** Size in milliliters */
  sizeMl: number;
  /** Gender classification */
  gender: Gender;
  /** Current price in store currency */
  price: number;
  /** Currency code (ARS) */
  currency: Currency;
  /** Availability status */
  availability: Availability;
  /** Stock count if available */
  stockCount?: number;
  /** Product image URL */
  imageUrl?: string;
  /** Direct product URL */
  productUrl: string;
  /** Store ID */
  storeId: string;
  /** Store name */
  storeName: string;
  /** Whether this is a promotion */
  isPromotion: boolean;
  /** Original price if on promotion */
  originalPrice?: number;
  /** Search query that found this result */
  query: string;
  /** Timestamp of search */
  searchedAt: string;
}

export interface LiveSearchResponse {
  success: boolean;
  query: string;
  results: LiveSearchResult[];
  totalFound: number;
  durationMs: number;
  storeId: string;
  errors?: string[];
}

// ============================================
// CONFIGURATION
// ============================================

const BAGLIORE_SEARCH_CONFIG = {
  storeId: 'bagliore',
  storeName: 'Bagliore',
  baseUrl: 'https://bagliore.com.ar',
  searchUrl: 'https://bagliore.com.ar/search?q={query}',
  // Also try the productos page with query param
  alternateSearchUrl: 'https://bagliore.com.ar/productos?q={query}',
  timeoutMs: 8000,  // Short timeout for live search
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
  },
};

// ============================================
// JSON-LD EXTRACTION (Shared with bagliore.ts)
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
// NAME PARSING (Shared with bagliore.ts)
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
  const map: Record<string, Concentration> = {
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

function normalizeGender(input: string): Gender {
  const normalized = input.toLowerCase().trim();
  if (['mujer', 'women', 'femenino', 'dama'].includes(normalized)) return 'Women';
  if (['hombre', 'men', 'masculino', 'caballero'].includes(normalized)) return 'Men';
  if (['unisex', 'mixto', 'unissex'].includes(normalized)) return 'Unisex';
  return 'Unisex';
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

function parseJsonLdProduct(jsonLd: JsonLdProduct, sourceUrl: string): Omit<LiveSearchResult, 'query' | 'searchedAt' | 'storeId' | 'storeName'> | null {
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

    // SKU
    const sku = jsonLd.sku || productUrl?.split('/').filter(Boolean).pop() || undefined;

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
    console.error('[LiveSearch] Error parsing JSON-LD product:', error);
    return null;
  }
}

// ============================================
// FETCH WITH TIMEOUT
// ============================================

async function fetchWithTimeout(url: string, options: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = BAGLIORE_SEARCH_CONFIG.timeoutMs, ...fetchOptions } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

// ============================================
// LIVE SEARCH FUNCTION
// ============================================

/**
 * Search Bagliore in real-time for a query
 * Returns structured results with price, availability, etc.
 */
export async function searchBaglioreLive(query: string): Promise<LiveSearchResponse> {
  const startTime = Date.now();
  const errors: string[] = [];
  const results: LiveSearchResult[] = [];

  if (!query || query.trim().length < 2) {
    return {
      success: false,
      query,
      results: [],
      totalFound: 0,
      durationMs: Date.now() - startTime,
      storeId: BAGLIORE_SEARCH_CONFIG.storeId,
      errors: ['Query too short'],
    };
  }

  const searchQuery = query.trim();
  const encodedQuery = encodeURIComponent(searchQuery);

  // Try primary search URL
  const searchUrls = [
    BAGLIORE_SEARCH_CONFIG.searchUrl.replace('{query}', encodedQuery),
    BAGLIORE_SEARCH_CONFIG.alternateSearchUrl.replace('{query}', encodedQuery),
  ];

  for (const searchUrl of searchUrls) {
    try {
      console.log(`[LiveSearch] Searching: ${searchUrl}`);
      const response = await fetchWithTimeout(searchUrl, {
        headers: BAGLIORE_SEARCH_CONFIG.headers,
      });

      if (!response.ok) {
        errors.push(`HTTP ${response.status} for ${searchUrl}`);
        continue;
      }

      const html = await response.text();
      const jsonLdProducts = extractJsonLdProducts(html);

      if (jsonLdProducts.length === 0) {
        console.log(`[LiveSearch] No JSON-LD products found on ${searchUrl}`);
        continue;
      }

      // Parse each product
      for (const jsonLd of jsonLdProducts) {
        const parsed = parseJsonLdProduct(jsonLd, searchUrl);
        if (parsed) {
          // Filter by query relevance (basic check)
          const fullName = `${parsed.brand} ${parsed.name}`.toLowerCase();
          if (fullName.includes(searchQuery.toLowerCase()) ||
              parsed.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
              parsed.brand.toLowerCase().includes(searchQuery.toLowerCase())) {
            results.push({
              ...parsed,
              query: searchQuery,
              searchedAt: new Date().toISOString(),
              storeId: BAGLIORE_SEARCH_CONFIG.storeId,
              storeName: BAGLIORE_SEARCH_CONFIG.storeName,
            });
          }
        }
      }

      // If we got results, break (don't try alternate URL)
      if (results.length > 0) break;

    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Error searching ${searchUrl}: ${errMsg}`);
      console.error(`[LiveSearch] Error searching ${searchUrl}:`, error);
    }
  }

  // Deduplicate by productUrl
  const uniqueResults = results.filter((result, index, self) =>
    index === self.findIndex(r => r.productUrl === result.productUrl)
  );

  return {
    success: uniqueResults.length > 0 || errors.length === 0,
    query: searchQuery,
    results: uniqueResults,
    totalFound: uniqueResults.length,
    durationMs: Date.now() - startTime,
    storeId: BAGLIORE_SEARCH_CONFIG.storeId,
    errors: errors.length > 0 ? errors : undefined,
  };
}

/**
 * Search multiple stores in parallel (for future expansion)
 */
export async function searchAllStoresLive(query: string): Promise<LiveSearchResponse[]> {
  // Currently only Bagliore, but designed for expansion
  const [baglioreResults] = await Promise.all([
    searchBaglioreLive(query),
  ]);
  return [baglioreResults];
}