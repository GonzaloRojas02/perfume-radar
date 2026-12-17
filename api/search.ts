/**
 * Vercel Serverless Function - Real-time Perfume Search (Bagliore)
 *
 * GET /api/search?q=perfume+name
 *
 * Searches Bagliore in real-time using their search endpoint and returns
 * structured product data with prices in ARS.
 *
 * Fully self-contained for Vercel serverless environment:
 * - Uses native fetch with AbortSignal.timeout()
 * - No external imports (avoids broken relative paths in serverless)
 * - Comprehensive error handling - never returns raw HTTP 500
 *
 * Response format (HTTP 200 on success, HTTP 200 with error info on failure):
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
 *   "totalFound": 1,
 *   "durationMs": 1234,
 *   "storeId": "bagliore",
 *   "error": undefined
 * }
 *
 * Error response (still HTTP 200, never 500):
 * {
 *   "success": false,
 *   "query": "hawas",
 *   "results": [],
 *   "totalFound": 0,
 *   "durationMs": 1234,
 *   "storeId": "bagliore",
 *   "error": "No se pudo conectar con Bagliore: timeout"
 * }
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';

// ============================================
// TYPES (self-contained, no external imports)
// ============================================

interface LiveSearchResult {
  name: string;
  brand: string;
  concentration: string;
  sizeMl: number;
  gender: 'Men' | 'Women' | 'Unisex';
  price: number;
  currency: 'ARS';
  availability: 'in_stock' | 'out_of_stock' | 'limited' | 'pre_order' | 'discontinued';
  stockCount?: number;
  imageUrl?: string;
  productUrl: string;
  storeId: 'bagliore';
  storeName: 'Bagliore';
  isPromotion: boolean;
  originalPrice?: number;
  query: string;
  searchedAt: string;
}

interface LiveSearchResponse {
  success: boolean;
  query: string;
  results: LiveSearchResult[];
  totalFound: number;
  durationMs: number;
  storeId: 'bagliore';
  error?: string;
}

// ============================================
// CONFIGURATION
// ============================================

const BAGLIORE_CONFIG = {
  storeId: 'bagliore' as const,
  storeName: 'Bagliore' as const,
  baseUrl: 'https://bagliore.com.ar',
  searchUrl: 'https://bagliore.com.ar/search?q={query}',
  alternateSearchUrl: 'https://bagliore.com.ar/productos?q={query}',
  timeoutMs: 5000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
  },
} as const;

// ============================================
// JSON-LD EXTRACTION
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
// NAME PARSING
// ============================================

function parseProductName(fullName: string): {
  sizeMl: number | undefined;
  concentration: string | undefined;
  gender: 'Men' | 'Women' | 'Unisex' | undefined;
  cleanName: string;
} {
  let cleanName = fullName.trim();
  let sizeMl: number | undefined;
  let concentration: string | undefined;
  let gender: 'Men' | 'Women' | 'Unisex' | undefined;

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
    { pattern: /\b(Mujer|Women|Femenino|Para mujer|Dama)\b/i, value: 'Women' as const },
    { pattern: /\b(Hombre|Men|Masculino|Para hombre|Caballero)\b/i, value: 'Men' as const },
    { pattern: /\b(Unisex|Mixto|Unissex)\b/i, value: 'Unisex' as const },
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

const availabilityMap: Record<string, LiveSearchResult['availability']> = {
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
  sourceUrl: string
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
    const currency = (offer.priceCurrency as 'ARS') || 'ARS';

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
    console.error('[API Search] Error parsing JSON-LD product:', error);
    return null;
  }
}

// ============================================
// FETCH WITH TIMEOUT (using AbortSignal.timeout)
// ============================================

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  // Use native AbortSignal.timeout (Node 18+/Vercel compatible)
  const response = await fetch(url, {
    headers: BAGLIORE_CONFIG.headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return response;
}

// ============================================
// LIVE SEARCH FUNCTION
// ============================================

async function searchBaglioreLive(query: string): Promise<LiveSearchResponse> {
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
      storeId: BAGLIORE_CONFIG.storeId,
      error: 'Query too short (minimum 2 characters)',
    };
  }

  const searchQuery = query.trim();
  const encodedQuery = encodeURIComponent(searchQuery);

  // Try primary search URL, then alternate
  const searchUrls = [
    BAGLIORE_CONFIG.searchUrl.replace('{query}', encodedQuery),
    BAGLIORE_CONFIG.alternateSearchUrl.replace('{query}', encodedQuery),
  ];

  for (const searchUrl of searchUrls) {
    try {
      console.log(`[API Search] Searching: ${searchUrl}`);
      const response = await fetchWithTimeout(searchUrl, BAGLIORE_CONFIG.timeoutMs);

      if (!response.ok) {
        errors.push(`HTTP ${response.status} for ${searchUrl}`);
        continue;
      }

      const html = await response.text();
      const jsonLdProducts = extractJsonLdProducts(html);

      if (jsonLdProducts.length === 0) {
        console.log(`[API Search] No JSON-LD products found on ${searchUrl}`);
        continue;
      }

      // Parse each product
      for (const jsonLd of jsonLdProducts) {
        const parsed = parseJsonLdProduct(jsonLd, searchUrl);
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
              storeId: BAGLIORE_CONFIG.storeId,
              storeName: BAGLIORE_CONFIG.storeName,
            });
          }
        }
      }

      // If we got results, break (don't try alternate URL)
      if (results.length > 0) break;

    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      // Provide user-friendly error messages
      let friendlyError = errMsg;
      if (errMsg.includes('timeout') || errMsg.includes('Timeout') || errMsg.includes('aborted')) {
        friendlyError = `Timeout al conectar con ${BAGLIORE_CONFIG.storeName} (${BAGLIORE_CONFIG.timeoutMs}ms)`;
      } else if (errMsg.includes('ENOTFOUND') || errMsg.includes('ECONNREFUSED') || errMsg.includes('network')) {
        friendlyError = `No se pudo conectar con ${BAGLIORE_CONFIG.storeName} (error de red)`;
      } else if (errMsg.includes('403') || errMsg.includes('401')) {
        friendlyError = `${BAGLIORE_CONFIG.storeName} bloqueó la solicitud (posible anti-bot)`;
      }
      errors.push(`Error searching ${searchUrl}: ${friendlyError}`);
      console.error(`[API Search] Error searching ${searchUrl}:`, error);
    }
  }

  // Deduplicate by productUrl
  const uniqueResults = results.filter((result, index, self) =>
    index === self.findIndex(r => r.productUrl === result.productUrl)
  );

  const durationMs = Date.now() - startTime;

  // Return HTTP 200-compatible response even on failure
  // (Never throw - always return structured response)
  if (uniqueResults.length === 0 && errors.length > 0) {
    return {
      success: false,
      query: searchQuery,
      results: [],
      totalFound: 0,
      durationMs,
      storeId: BAGLIORE_CONFIG.storeId,
      error: errors.join('; '),
    };
  }

  return {
    success: uniqueResults.length > 0,
    query: searchQuery,
    results: uniqueResults,
    totalFound: uniqueResults.length,
    durationMs,
    storeId: BAGLIORE_CONFIG.storeId,
    error: errors.length > 0 ? errors.join('; ') : undefined,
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
    // Search Bagliore in real-time
    const result = await searchBaglioreLive(query);

    // Always return HTTP 200 (or 206 for partial success), never 500
    // The response body contains success/error info
    res.status(result.success ? 200 : 206).json(result);

  } catch (error) {
    // This should never happen now, but safety net
    console.error('[API Search] Unexpected error in handler:', error);
    const durationMs = 0;
    res.status(200).json({
      success: false,
      query,
      results: [],
      totalFound: 0,
      durationMs,
      storeId: 'bagliore',
      error: 'Error interno del servidor',
    });
  }
}