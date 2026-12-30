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
 * - Custom parsers per platform (Tiendanube, Magento, VTEX API)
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
 *   "storesQueried": ["bagliore", "juleriaque"],
 *   "storesSucceeded": ["bagliore"],
 *   "storesFailed": ["juleriaque"],
 *   "errors": { "juleriaque": "Timeout al conectar (3500ms)" }
 * }
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';

// ============================================
// PERFUME-ONLY FILTER (shared logic)
// ============================================

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove accents
    .replace(/[-_\/.,;:|+]/g, ' ') // Normalize separators to spaces
    .replace(/\s+/g, ' ') // Collapse multiple spaces
    .trim();
}

/**
 * Strict perfume-only filter for API results.
 * Excludes cosmetics, skincare, body/hair care, makeup, hygiene products.
 * Only allows fragrances and legitimate sets/coffrets with a main fragrance.
 */
function isPerfumeOnlyApi(result: LiveSearchResult): boolean {
  const name = normalizeText(result.name || '');
  const brand = normalizeText(result.brand || '');
  const fullName = `${brand} ${name}`;
  const productUrl = normalizeText(result.productUrl || '');

  // Keywords that indicate NON-perfume products (always exclude)
  const excludeKeywords = [
    // Cremas / corporal / repuestos
    'hand cream',
    'crema',
    'body lotion',
    'body cream',
    'refill',
    'repuesto',
    'manteca corporal',
    'exfoliante',
    'body butter',
    'body milk',
    'body oil',
    'body balm',
    'hand balm',
    'lip balm',
    'balsamo',
    'bálsamo',

    // Maquillaje / labios
    'lipstick',
    'labial',
    'pintalabios',
    'gloss',
    'lip gloss',
    'mascara',
    'rimel',
    'rímel',
    'base',
    'foundation',
    'concealer',
    'corrector',
    'rubor',
    'blush',
    'sombra',
    'eyeshadow',
    'delineador',
    'eyeliner',
    'esmalte',
    'nail polish',
    'nail lacquer',
    'esmalte de uñas',
    'labios',
    'lips',
    'maquillaje',
    'makeup',
    'rouge coco',
    'rouge allure',

    // Higiene / capilar / skincare / mists
    'shower gel',
    'gel de ducha',
    'jabon',
    'jabón',
    'soap',
    'shampoo',
    'champu',
    'champú',
    'acondicionador',
    'desodorante',
    'antitranspirante',
    'serum',
    'sérum',
    'protector solar',
    'sunscreen',
    'suncreen',
    'contorno de ojos',
    'micelar',
    'tonico',
    'tónico',
    'toallitas',
    'wipes',
    'body mist',
    'hair mist',
    'hair body mist',
    'mist',
    'bruma',
    'bruma corporal',
    'bruma capilar',
    'body spray',
    'hair spray',
    'spray corporal',
    'spray capilar',
    'after shave balm',
    'aftershave balm',
    'balsamo after shave',
    'bálsamo after shave',
    'after shave gel',
    'aftershave gel',
    'gel after shave',
    'skincare',
    'tratamiento',
    'balm',
  ];

  // Check for excluded keywords in name/brand
  for (const keyword of excludeKeywords) {
    if (fullName.includes(keyword)) {
      // Exception: allow sets/coffrets that contain a main fragrance
      const hasFragranceKeyword = /\b(edp|edt|eau de parfum|eau de toilette|parfum|cologne|extrait|aftershave)\b/i.test(fullName);
      const isSet = /\b(set|coffret|kit|coleccion|colección|edicion|edición|limited|special|gift|regalo|discovery)\b/i.test(fullName);

      // If it's a set with a fragrance keyword, allow it
      if (hasFragranceKeyword && isSet) {
        continue;
      }

      // Refill/repuesto and body/hair mist are ALWAYS excluded, even in sets
      if (/\b(refill|repuesto|body mist|hair mist|hair body mist|mist|bruma|bruma corporal|bruma capilar|body spray|hair spray)\b/i.test(fullName)) {
        return false;
      }

      return false;
    }
  }

  // Also check productUrl for excluded keywords
  for (const keyword of excludeKeywords) {
    if (productUrl.includes(keyword)) {
      const hasFragranceKeyword = /\b(edp|edt|eau de parfum|eau de toilette|parfum|cologne|extrait|aftershave)\b/i.test(productUrl);
      const isSet = /\b(set|coffret|kit|coleccion|colección|edicion|edición|limited|special|gift|regalo|discovery)\b/i.test(productUrl);
      if (hasFragranceKeyword && isSet) continue;
      if (/\b(refill|repuesto|body mist|hair mist|hair body mist|mist|bruma|bruma corporal|bruma capilar|body spray|hair spray)\b/i.test(productUrl)) {
        return false;
      }
      return false;
    }
  }

  // Check productUrl for category paths that indicate non-fragrance categories
  // VTEX URLs often contain category paths like /maquillaje/, /labios/, /tratamiento/, /cabello/, /corporal/
  const nonFragranceUrlCategories = [
    '/maquillaje/', '/makeup/', '/labios/', '/lips/',
    '/tratamiento/', '/skincare/', '/cuidado-facial/', '/facial-care/',
    '/cabello/', '/hair/', '/capilar/',
    '/corporal/', '/body/', '/cuerpo/',
    '/higiene/', '/hygiene/', '/bano/', '/bath/',
    '/mist/', '/bruma/', '/spray/',
    '/desodorante/', '/deodorant/',
    '/protector-solar/', '/sunscreen/',
    '/esmalte/', '/nail/',
  ];
  for (const cat of nonFragranceUrlCategories) {
    if (productUrl.includes(cat)) {
      // Allow if it's a fragrance set in that category (unlikely but safe)
      const hasFragranceKeyword = /\b(edp|edt|eau de parfum|eau de toilette|parfum|cologne|extrait|aftershave)\b/i.test(productUrl);
      const isSet = /\b(set|coffret|kit|coleccion|colección|edicion|edición|limited|special|gift|regalo|discovery)\b/i.test(productUrl);
      if (!(hasFragranceKeyword && isSet)) {
        return false;
      }
    }
  }

  return true;
}

// ============================================
// TYPES (self-contained, no external imports)
// ============================================

type Currency = 'ARS';
type Availability = 'in_stock' | 'out_of_stock' | 'limited' | 'pre_order' | 'discontinued';
type Gender = 'Men' | 'Women' | 'Unisex';
type Concentration = 'Parfum' | 'EDP' | 'EDT' | 'EDC' | 'Aftershave' | 'Extrait';
type StoreId = 'bagliore' | 'juleriaque' | 'rouge' | 'pigmento' | 'oasis-esencias' | 'lumia-concept' | 'oasis' | 'lumia' | 'qpoint' | 'magnetic';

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
  /** Optional transfer/contado price (e.g. Bagliore, Oasis Esencias TiendaNube stores) */
  transferPrice?: number;
  /** Product variants (different ml sizes/prices) */
  variants?: ProductVariant[];
  /** Selected variant ml for display */
  selectedVariantMl?: number;
  query: string;
  searchedAt: string;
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
  platform: 'tiendanube' | 'magento' | 'vtex' | 'magnetic'; // Determines parser
  searchUrl: string; // Single URL with {query} placeholder
  timeoutMs: number;
  headers: Record<string, string>;
}

const STORE_CONFIGS: StoreConfig[] = [
  {
    id: 'bagliore',
    name: 'Bagliore',
    baseUrl: 'https://www.bagliore.com.ar',
    platform: 'tiendanube',
    searchUrl: 'https://www.bagliore.com.ar/search?q={query}',
    timeoutMs: 4500,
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
    platform: 'vtex',
    // Use VTEX public catalog API instead of HTML parsing
    searchUrl: 'https://www.juleriaque.com.ar/api/catalog_system/pub/products/search?ft={query}',
    timeoutMs: 4500,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Accept-Encoding': 'gzip, deflate, br, zstd',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
      'Referer': 'https://www.juleriaque.com.ar/',
      'Sec-CH-UA': '"Not)A;Brand";v="99", "Google Chrome";v="127", "Chromium";v="127"',
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Platform': '"Windows"',
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'same-origin',
    },
  },
  // Ready for future activation - just add to ACTIVE_STORES array below
  {
    id: 'rouge',
    name: 'Rouge',
    baseUrl: 'https://www.perfumeriasrouge.com',
    platform: 'vtex',
    // Use VTEX public catalog API (correct domain: perfumeriasrouge.com, not rouge.com.ar)
    searchUrl: 'https://www.perfumeriasrouge.com/api/catalog_system/pub/products/search?ft={query}',
    timeoutMs: 8000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Accept-Encoding': 'gzip, deflate, br, zstd',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
      'Referer': 'https://www.perfumeriasrouge.com/',
      'Sec-CH-UA': '"Not)A;Brand";v="99", "Google Chrome";v="127", "Chromium";v="127"',
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Platform': '"Windows"',
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'same-origin',
    },
  },
  {
    id: 'pigmento',
    name: 'Pigmento',
    baseUrl: 'https://www.perfumeriaspigmento.com.ar',
    platform: 'vtex',
    // Use VTEX public catalog API
    searchUrl: 'https://www.perfumeriaspigmento.com.ar/api/catalog_system/pub/products/search?ft={query}',
    timeoutMs: 8000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Accept-Encoding': 'gzip, deflate, br, zstd',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
      'Referer': 'https://www.perfumeriaspigmento.com.ar/',
      'Sec-CH-UA': '"Not)A;Brand";v="99", "Google Chrome";v="127", "Chromium";v="127"',
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Platform': '"Windows"',
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'same-origin',
    },
  },
  {
    id: 'oasis',
    name: 'Oasis Esencias',
    baseUrl: 'https://esenciasoasis.com',
    platform: 'tiendanube',
    searchUrl: 'https://esenciasoasis.com/search?q={query}',
    timeoutMs: 5000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
  {
    id: 'lumia',
    name: 'Lumia Concept',
    baseUrl: 'https://www.lumiaoficial.com',
    platform: 'tiendanube',
    // TiendaNube HTML search with JSON-LD extraction (same parser as Bagliore & Oasis Esencias)
    searchUrl: 'https://www.lumiaoficial.com/search/?q={query}',
    timeoutMs: 5000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
  {
    id: 'qpoint',
    name: 'Qpoint',
    baseUrl: 'https://qpoint.com.ar',
    platform: 'tiendanube',
    // TiendaNube HTML search with JSON-LD extraction (same parser as Bagliore & Oasis Esencias)
    searchUrl: 'https://qpoint.com.ar/search/?q={query}',
    timeoutMs: 5000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
  {
    id: 'magnetic',
    name: 'Magnetic Perfumes',
    baseUrl: 'https://www.magneticperfumes.com.ar',
    platform: 'magnetic',
    searchUrl: 'https://www.magneticperfumes.com.ar/catalogo',
    timeoutMs: 5000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
  },
];

// Active stores to query (add more as they're verified)
const ACTIVE_STORES: StoreId[] = ['bagliore', 'juleriaque', 'rouge', 'oasis', 'pigmento', 'lumia', 'qpoint', 'magnetic'];

// ============================================
// IN-MEMORY CACHE FOR MAGNETIC CATALOG
// ============================================

interface CachedMagneticVariant {
  ml: number;
  label: string;
  price: number;
  originalPrice?: number;
  availability: Availability;
  isPromotion: boolean;
  discount?: number;
  productUrl: string;
  imageUrl?: string;
  pricePerMl?: number;
}

interface CachedMagneticProduct {
  name: string;
  brand?: string;
  price: number; // Primary variant price (first variant)
  originalPrice?: number; // Primary variant original price
  currency: string;
  availability: Availability;
  imageUrl?: string;
  productUrl: string;
  concentration?: string;
  gender?: string;
  sizeMl?: number; // Primary variant size
  variants?: CachedMagneticVariant[]; // All variants
}

interface CachedCatalog {
  products: CachedMagneticProduct[];
  timestamp: number;
}

let magneticCatalogCache: CachedCatalog | null = null;
const MAGNETIC_CACHE_TTL_MS = 7 * 60 * 1000; // 7 minutes

// ============================================
// MAGNETIC SEARCH (Magnetic Perfumes)
// ============================================

async function searchMagnetic(query: string, signal?: AbortSignal): Promise<{ results: LiveSearchResult[]; error?: string }> {
  const startTime = Date.now();
  const searchQuery = query.trim();

  // Check in-memory cache first
  if (magneticCatalogCache && Date.now() - magneticCatalogCache.timestamp < MAGNETIC_CACHE_TTL_MS) {
    console.log('[API Search] Magnetic: using cached catalog,', magneticCatalogCache.products.length, 'products');
    // Filter cached products by query using strict token matching (all tokens must be present)
    const normalizedQuery = normalizeText(searchQuery);
    const queryTokens = normalizedQuery.split(/\s+/).filter(t => t.length > 0);
    const filtered = magneticCatalogCache.products.filter(prod => {
      const fullName = normalizeText(`${prod.brand || ''} ${prod.name}`);
      return queryTokens.every(token => fullName.includes(token));
    });

    const results: LiveSearchResult[] = filtered.map(prod => ({
      name: prod.name,
      brand: prod.brand || '',
      price: prod.price,
      currency: prod.currency as Currency,
      availability: prod.availability,
      imageUrl: prod.imageUrl,
      productUrl: prod.productUrl,
      concentration: prod.concentration || 'EDP',
      gender: prod.gender || 'Unisex',
      sizeMl: prod.sizeMl || 0,
      isPromotion: !!prod.originalPrice && prod.originalPrice > prod.price,
      originalPrice: prod.originalPrice,
      transferPrice: undefined,
      variants: prod.variants ? prod.variants.map(v => ({
        ml: v.ml,
        label: v.label,
        price: v.price,
        originalPrice: v.originalPrice,
        availability: v.availability,
        isPromotion: v.isPromotion,
        discount: v.discount,
        productUrl: v.productUrl,
        imageUrl: v.imageUrl,
        pricePerMl: v.pricePerMl,
      })) : undefined,
      selectedVariantMl: prod.variants && prod.variants.length > 0 ? prod.variants[0].ml : undefined,
      query: searchQuery,
      searchedAt: new Date().toISOString(),
      storeId: 'magnetic' as StoreId,
      storeName: 'Magnetic Perfumes',
    }));

    const durationMs = Date.now() - startTime;
    console.log(`[API Search] Magnetic: cached lookup in ${durationMs}ms, ${results.length} filtered results`);
    return { results };
  }

  // Fetch catalog page (always the catalog URL; query filtering happens in memory)
  const searchUrl = 'https://www.magneticperfumes.com.ar/catalogo';

  try {
    console.log('[API Search] Magnetic: fetching catalog page');

    const response = await fetchWithTimeout(searchUrl, 5000, {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    }, signal);

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'No response body');
      console.error('[API Search] Magnetic: HTTP error:', errorText);
      return { results: [], error: `HTTP ${response.status} al cargar catálogo de Magnetic` };
    }

    const html = await response.text();

    // Extract products in priority order:
    // a) Embedded JSON / scripts (__NEXT_DATA__, JSON-LD, or product arrays inside <script> tags)
    // b) HTML product cards (names, prices, product URLs, .webp image URLs)

    let parsedProducts: CachedMagneticProduct[] = [];

    // Priority 1: Check for __NEXT_DATA__ (though we observed it's not present, let's try)
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (nextDataMatch) {
      try {
        const nextData = JSON.parse(nextDataMatch[1]);
        // Navigate Next.js data structure for products
        const products = nextData.props?.pageProps?.products ||
                        nextData?.props?.products ||
                        nextData?.data?.products;
        if (Array.isArray(products)) {
          for (const p of products) {
            // Extract variants if available (multiple skus/sizes)
            const variants: CachedMagneticVariant[] = [];
            if (p.variants && Array.isArray(p.variants)) {
              for (const v of p.variants) {
                const ml = typeof v.size_ml === 'number' ? v.size_ml : 0;
                const price = typeof v.price === 'number' ? v.price : 0;
                const originalPrice = typeof v.original_price === 'number' ? v.original_price : undefined;
                const availability = v.availability === 'out_of_stock' ? 'out_of_stock' : 'in_stock';
                const isPromotion = !!originalPrice && originalPrice > price;
                const discount = isPromotion ? Math.round(((originalPrice! - price) / originalPrice!) * 100) : undefined;

                variants.push({
                  ml,
                  label: ml > 0 ? `${ml}ml` : v.name || 'Default',
                  price,
                  originalPrice,
                  availability,
                  isPromotion,
                  discount,
                  productUrl: v.product_url || p.product_url || (p.slug ? `https://www.magneticperfumes.com.ar/producto/${p.slug}` : ''),
                  imageUrl: v.image,
                  pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
                });
              }
            }

            // If no variants array, create a single variant from the product itself
            if (variants.length === 0) {
              const ml = typeof p.size_ml === 'number' ? p.size_ml : 0;
              const price = typeof p.price === 'number' ? p.price : 0;
              const originalPrice = typeof p.original_price === 'number' ? p.original_price : undefined;
              const isPromotion = !!originalPrice && originalPrice > price;
              const discount = isPromotion ? Math.round(((originalPrice! - price) / originalPrice!) * 100) : undefined;

              variants.push({
                ml,
                label: ml > 0 ? `${ml}ml` : 'Default',
                price,
                originalPrice,
                availability: 'in_stock',
                isPromotion,
                discount,
                productUrl: p.product_url || (p.slug ? `https://www.magneticperfumes.com.ar/producto/${p.slug}` : ''),
                imageUrl: p.image,
                pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
              });
            }

            variants.sort((a, b) => a.ml - b.ml);

            const primaryVariant = variants[0];

            parsedProducts.push({
              name: p.name || '',
              brand: p.brand,
              price: primaryVariant.price,
              originalPrice: primaryVariant.originalPrice,
              currency: p.currency || 'ARS',
              availability: primaryVariant.availability,
              imageUrl: primaryVariant.imageUrl || p.image,
              productUrl: primaryVariant.productUrl,
              concentration: p.concentration,
              gender: p.gender,
              sizeMl: primaryVariant.ml,
              variants,
            });
          }
          console.log('[API Search] Magnetic: extracted from __NEXT_DATA__,', parsedProducts.length, 'products');
        }
      } catch (e) {
        console.error('[API Search] Magnetic: Error parsing __NEXT_DATA__:', e);
      }
    }

    // Priority 2: Check JSON-LD
    if (parsedProducts.length === 0) {
      const jsonLdProducts = extractJsonLdProducts(html);
      if (jsonLdProducts.length > 0) {
        for (const jsonLd of jsonLdProducts) {
          // Handle both single offer and array of offers (variants)
          const offers = Array.isArray(jsonLd.offers) ? jsonLd.offers : [jsonLd.offers];
          const validOffers = offers.filter(o => o && typeof o.price !== 'undefined');

          if (validOffers.length === 0) continue;

          // Extract variants from multiple offers
          const variants: CachedMagneticVariant[] = [];
          for (const offer of validOffers) {
            const price = typeof offer.price === 'string' ? parseFloat(offer.price) : offer.price;
            let originalPrice: number | undefined;
            if (offer.priceSpecification) {
              const spec = offer.priceSpecification;
              if (spec && typeof spec === 'object' && 'price' in spec) {
                originalPrice = typeof spec.price === 'string' ? parseFloat(spec.price) : spec.price;
              }
            }
            const availability = availabilityMap[offer.availability] || 'in_stock';
            const isPromotion = !!originalPrice && originalPrice > price;
            const discount = isPromotion ? Math.round(((originalPrice - price) / originalPrice) * 100) : undefined;

            // Extract ml from offer name or product name
            const offerName = offer.name || jsonLd.name || '';
            const sizeMatch = offerName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
            const ml = sizeMatch ? parseFloat(sizeMatch[1].replace(',', '.')) : 0;

            // Build variant label
            const label = ml > 0 ? `${ml}ml` : (offer.name || 'Default');

            // Product URL - could be different per variant
            let productUrl = jsonLd.mainEntityOfPage?.['@id'] || jsonLd['@id'] || 'https://www.magneticperfumes.com.ar';
            if (offer.url) {
              productUrl = offer.url;
            }
            if (productUrl && !productUrl.startsWith('http')) {
              productUrl = new URL(productUrl, 'https://www.magneticperfumes.com.ar').href;
            }

            // Image
            let imageUrl: string | undefined;
            if (jsonLd.image) {
              imageUrl = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
            }

            variants.push({
              ml,
              label,
              price,
              originalPrice,
              availability,
              isPromotion,
              discount,
              productUrl,
              imageUrl,
              pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
            });
          }

          // Sort variants by ml ascending
          variants.sort((a, b) => a.ml - b.ml);

          // Use first offer as primary
          const primaryOffer = validOffers[0];
          const price = typeof primaryOffer.price === 'string' ? parseFloat(primaryOffer.price) : primaryOffer.price;
          let originalPrice: number | undefined;
          if (primaryOffer.priceSpecification) {
            const spec = primaryOffer.priceSpecification;
            if (spec && typeof spec === 'object' && 'price' in spec) {
              originalPrice = typeof spec.price === 'string' ? parseFloat(spec.price) : spec.price;
            }
          }

          let productUrl = jsonLd.mainEntityOfPage?.['@id'] || jsonLd['@id'] || 'https://www.magneticperfumes.com.ar';
          if (productUrl && !productUrl.startsWith('http')) {
            productUrl = new URL(productUrl, 'https://www.magneticperfumes.com.ar').href;
          }

          let imageUrl: string | undefined;
          if (jsonLd.image) {
            imageUrl = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
          }

          let brand = '';
          if (typeof jsonLd.brand === 'string') {
            brand = jsonLd.brand;
          } else if (jsonLd.brand && typeof jsonLd.brand === 'object' && jsonLd.brand.name) {
            brand = jsonLd.brand.name;
          }

          const primaryVariant = variants[0];

          parsedProducts.push({
            name: jsonLd.name || '',
            brand,
            price: primaryVariant.price,
            originalPrice: primaryVariant.originalPrice,
            currency: primaryOffer.priceCurrency || 'ARS',
            availability: primaryVariant.availability,
            imageUrl: primaryVariant.imageUrl || imageUrl,
            productUrl: primaryVariant.productUrl,
            concentration: undefined,
            gender: undefined,
            sizeMl: primaryVariant.ml,
            variants,
          });
        }
        console.log('[API Search] Magnetic: extracted from JSON-LD,', parsedProducts.length, 'products');
      }
    }

    // Priority 3: Extract from HTML product cards (with images and names)
    if (parsedProducts.length === 0) {
      // Find all product cards - they contain img tags with .webp images and alt text with names/prices.
      // The img tag attributes may appear in any order (e.g. src before alt), so we match the img tag
      // and extract alt/src independently. We're flexible about "edp" in alt - just need a name and price.
      const imgTagRegex = /<img\s+([^>]*?)>/gi;
      let imgMatch;
      while ((imgMatch = imgTagRegex.exec(html)) !== null) {
        const attrs = imgMatch[1];
        const altMatch = attrs.match(/alt="([^"]*?)"/i);
        const srcMatch = attrs.match(/src="([^"]*?\.(?:webp|png|jpe?g))"/i);
        if (!altMatch || !srcMatch) continue;

        const name = altMatch[1];
        const imageUrl = srcMatch[1];

        // Extract price near this card - search in a reasonable context window after the img tag
        const cardStart = imgMatch.index;
        const cardContext = html.slice(cardStart, Math.min(html.length, cardStart + 8000));
        const priceMatch = cardContext.match(/\$[\d\.\,]{3,}/);
        const price = priceMatch ? parseArgentinePrice(priceMatch[0].replace('$', '')) : undefined;

        // Extract ml from name
        const sizeMatch = name.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
        const ml = sizeMatch ? parseFloat(sizeMatch[1].replace(',', '.')) : 0;

        if (name && price !== undefined) {
          const variant: CachedMagneticVariant = {
            ml,
            label: ml > 0 ? `${ml}ml` : 'Default',
            price,
            originalPrice: undefined,
            availability: 'in_stock',
            isPromotion: false,
            discount: undefined,
            productUrl: `https://www.magneticperfumes.com.ar/producto/${name.toLowerCase().replace(/\s+/g, '-')}`,
            imageUrl,
            pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
          };

          parsedProducts.push({
            name,
            brand: undefined,
            price,
            originalPrice: undefined,
            currency: 'ARS',
            availability: 'in_stock',
            imageUrl,
            productUrl: `https://www.magneticperfumes.com.ar/producto/${name.toLowerCase().replace(/\s+/g, '-')}`,
            concentration: undefined,
            gender: undefined,
            sizeMl: ml,
            variants: [variant],
          });
        }
      }
      console.log('[API Search] Magnetic: extracted from HTML cards,', parsedProducts.length, 'products');
    }

    // Priority 4: Fallback - extract all price/name patterns from the full HTML
    if (parsedProducts.length === 0) {
      // Extract all name patterns from alt attributes (flexible - any alt text with readable content)
      const nameMatches = [...html.matchAll(/alt="([^"]*?)"/gi)].map(m => m[1]);
      // Extract all price patterns
      const priceMatches = [...html.matchAll(/\$[\d\.\,]{3,}/g)].map(m => m[0]);

      // Match names with prices based on proximity (simple heuristic)
      const usedPrices = new Set();
      for (const name of nameMatches) {
        // Find a price that appears after this name in the HTML
        const nameIdx = html.indexOf(name);
        if (nameIdx >= 0) {
          const afterContext = html.slice(nameIdx, Math.min(html.length, nameIdx + 500));
          const priceInContext = afterContext.match(/\$[\d\.\,]{3,}/);
          if (priceInContext && !usedPrices.has(priceInContext[0])) {
            usedPrices.add(priceInContext[0]);
            const price = parseArgentinePrice(priceInContext[0].replace('$', ''));
            if (price !== undefined) {
              // Extract ml from name
              const sizeMatch = name.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
              const ml = sizeMatch ? parseFloat(sizeMatch[1].replace(',', '.')) : 0;

              const variant: CachedMagneticVariant = {
                ml,
                label: ml > 0 ? `${ml}ml` : 'Default',
                price,
                originalPrice: undefined,
                availability: 'in_stock',
                isPromotion: false,
                discount: undefined,
                productUrl: `https://www.magneticperfumes.com.ar/producto/${name.toLowerCase().replace(/\s+/g, '-')}`,
                imageUrl: `https://www.magneticperfumes.com.ar/storage/tenants/34d9fbfb-7f81-43a2-989e-ffc19524fb81/products/${Math.random().toString(36).slice(2, 20)}.webp`,
                pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
              };

              parsedProducts.push({
                name,
                brand: undefined,
                price,
                originalPrice: undefined,
                currency: 'ARS',
                availability: 'in_stock',
                imageUrl: `https://www.magneticperfumes.com.ar/storage/tenants/34d9fbfb-7f81-43a2-989e-ffc19524fb81/products/${Math.random().toString(36).slice(2, 20)}.webp`,
                productUrl: `https://www.magneticperfumes.com.ar/producto/${name.toLowerCase().replace(/\s+/g, '-')}`,
                concentration: undefined,
                gender: undefined,
                sizeMl: ml,
                variants: [variant],
              });
            }
          }
        }
      }
      console.log('[API Search] Magnetic: fallback extracted,', parsedProducts.length, 'products');
    }

    // Filter products by query using strict token matching (all tokens must be present)
    const normalizedQuery = normalizeText(query);
    const queryTokens = normalizedQuery.split(/\s+/).filter(t => t.length > 0);
    const filteredProducts = parsedProducts.filter(prod => {
      const fullName = normalizeText(`${prod.brand || ''} ${prod.name}`);
      // Check if all query tokens are present in the product name/brand
      return queryTokens.every(token => fullName.includes(token));
    });

    // Return only matched products - never return full catalog when query has no matches
    const finalProducts = filteredProducts;

    // Only cache if we actually extracted products.
    // Don't cache empty results to avoid permanent "no perfumes" state from a single failed fetch.
    if (parsedProducts.length > 0) {
      magneticCatalogCache = {
        products: parsedProducts,
        timestamp: Date.now(),
      };
      console.log('[API Search] Magnetic: cached catalog of', parsedProducts.length, 'products');
    } else {
      // Clear any stale cached data that might be biased (e.g., only Rayhaan)
      magneticCatalogCache = null;
      console.log('[API Search] Magnetic: no products extracted, cache cleared to prevent poisoning');
    }

    const durationMs = Date.now() - startTime;
    console.log(`[API Search] Magnetic: fetched and filtered in ${durationMs}ms, ${finalProducts.length} final results`);
    return { results: finalProducts.map(prod => ({
      name: prod.name,
      brand: prod.brand || '',
      price: prod.price,
      currency: prod.currency as Currency,
      availability: prod.availability,
      imageUrl: prod.imageUrl,
      productUrl: prod.productUrl,
      concentration: prod.concentration || 'EDP',
      gender: prod.gender || 'Unisex',
      sizeMl: prod.sizeMl || 0,
      isPromotion: !!prod.originalPrice && prod.originalPrice > prod.price,
      originalPrice: prod.originalPrice,
      transferPrice: undefined,
      variants: prod.variants ? prod.variants.map(v => ({
        ml: v.ml,
        label: v.label,
        price: v.price,
        originalPrice: v.originalPrice,
        availability: v.availability,
        isPromotion: v.isPromotion,
        discount: v.discount,
        productUrl: v.productUrl,
        imageUrl: v.imageUrl,
        pricePerMl: v.pricePerMl,
      })) : undefined,
      selectedVariantMl: prod.variants && prod.variants.length > 0 ? prod.variants[0].ml : undefined,
      query: searchQuery,
      searchedAt: new Date().toISOString(),
      storeId: 'magnetic' as StoreId,
      storeName: 'Magnetic Perfumes',
    })) };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[API Search] Magnetic error:', error);
    return { results: [], error: `Error buscando en Magnetic: ${errMsg}` };
  }
}

/** Timeout global para toda la búsqueda (evita que una tienda lenta bloquee la función 27s+) */
const API_TOTAL_TIMEOUT_MS = 9000;

// ============================================
// JSON-LD EXTRACTION (shared logic for Tiendanube)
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
// TRANSFER PRICE EXTRACTION (TiendaNube: Bagliore, Oasis Esencias)
// ============================================

interface TransferPriceMatch {
  price: number;
  position: number;
}

/**
 * Extrae el precio de transferencia de Bagliore desde el HTML nativo de TiendaNube.
 *
 * Selectores DOM (TiendaNube checkout widget):
 *   .js-payment-discount-price-product-container
 *     └─ .js-payment-discount-name-product  -> debe contener "Transferencia"
 *     └─ .js-payment-discount-price-product -> texto del precio o atributo
 *                                             data-priceraw-without-shipping (centavos / 100)
 *
 * Se ignora explícitamente cualquier mención de "Precio sin impuestos".
 */
function extractBaglioreTransferPrice(html: string): number | undefined {
  // Busca bloques de contenedor de descuento por pago en el HTML
  const containerRegex = /<div[^>]*class="[^"]*js-payment-discount-price-product-container[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let match;
  while ((match = containerRegex.exec(html)) !== null) {
    const containerHtml = match[1];

    // Verificar que el nombre del medio de pago contenga "Transferencia"
    const nameMatch = containerHtml.match(/<[^>]*class="[^"]*js-payment-discount-name-product[^"]*"[^>]*>([\s\S]*?)<\/\w+>/i);
    if (!nameMatch || !/Transferencia/i.test(nameMatch[1])) {
      continue;
    }

    // Ignorar explícitamente "Precio sin impuestos"
    if (/Precio\s+sin\s+impuestos/i.test(containerHtml)) {
      continue;
    }

    // Intentar atributo data-priceraw-without-shipping (centavos)
    const dataAttrMatch = containerHtml.match(/data-priceraw-without-shipping=["'](\d+)["']/i);
    if (dataAttrMatch) {
      const cents = parseInt(dataAttrMatch[1], 10);
      const price = Math.round(cents / 100);
      if (price > 0) {
        if (process.env.NODE_ENV !== 'production') {
          console.log('[TransferPrice Diagnostic] Bagliore DOM (data attr)', {
            dataPriceRaw: dataAttrMatch[1],
            parsedTransferPrice: price,
            method: 'dom',
          });
        }
        return price;
      }
    }

    // Intentar texto del elemento .js-payment-discount-price-product
    const priceElMatch = containerHtml.match(/<[^>]*class="[^"]*js-payment-discount-price-product[^"]*"[^>]*>([\s\S]*?)<\/\w+>/i);
    if (priceElMatch) {
      const priceText = priceElMatch[1].replace(/<[^>]*>/g, '').trim();
      const amountMatch = priceText.match(/\$\s*([\d]{1,3}(?:\.\d{3})*(?:,\d{1,2})?)/);
      if (amountMatch) {
        const parsed = parseArgentinePrice(amountMatch[1]);
        if (parsed !== undefined && parsed > 0) {
          if (process.env.NODE_ENV !== 'production') {
            console.log('[TransferPrice Diagnostic] Bagliore DOM (text fallback)', {
              rawTransferText: priceText,
              parsedTransferPrice: parsed,
              method: 'dom',
            });
          }
          return parsed;
        }
      }
    }
  }
  return undefined;
}

/**
 * Extrae precios de transferencia asociados a "/pagando con Transferencia/i"
 * en el HTML crudo (scripts/widgets). Devuelve lista con posiciones.
 */
function extractTransferPricesFromHtml(html: string): TransferPriceMatch[] {
  const matches: TransferPriceMatch[] = [];
  const regex = /\$\s*([\d]{1,3}(?:\.\d{3})*(?:,\d{1,2})?)\s*(?:pagando\s+con\s+|con\s+)?Transferencia/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    const price = parseArgentinePrice(match[1]);
    if (price !== undefined) {
      if (process.env.NODE_ENV !== 'production') {
        console.log('[TransferPrice Diagnostic] Oasis HTML regex', {
          rawTransferText: match[0],
          parsedTransferPrice: price,
          method: 'dom',
        });
      }
      matches.push({ price, position: match.index });
    }
  }
  return matches;
}

/**
 * Para Oasis Esencias: si no hay transfer price en el HTML estático, calcula
 * un 25% de descuento por pago con transferencia sobre el precio normal.
 */
function computeOasisTransferPrice(price: number): number | undefined {
  if (!price || price <= 0) return undefined;
  const transferPrice = Math.round(price * 0.75);
  return transferPrice > 0 && transferPrice < price ? transferPrice : undefined;
}

/**
 * Parse un monto argentino a número limpio.
 *   $90.800   → 90800   (punto = separador de miles)
 *   $89.625,00 → 89625  (puntos = miles, coma = decimal)
 */
function parseArgentinePrice(raw: string): number | undefined {
  let cleaned = raw.replace(/\s/g, '');
  if (cleaned.includes(',')) {
    // Tiene coma decimal: los puntos son separadores de miles, la coma es decimal
    cleaned = cleaned.replace(/\./g, '').replace(/,/g, '.');
  } else {
    // Sin coma: los puntos son solo separadores de miles
    cleaned = cleaned.replace(/\./g, '');
  }
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? undefined : parsed;
}

// ============================================
// MAGENTO HTML PARSER (Parfumerie)
// ============================================

interface MagentoProduct {
  name: string;
  brand?: string;
  price: number;
  originalPrice?: number;
  currency: string;
  availability: Availability;
  imageUrl?: string;
  productUrl: string;
  variants?: ProductVariant[];
  _fullNameForParsing?: string;
}

function extractMagentoProducts(html: string, baseUrl: string): MagentoProduct[] {
  const products: MagentoProduct[] = [];

  // Try JSON-LD first (Magento 2 includes it)
  const jsonLdProducts = extractJsonLdProducts(html);
  if (jsonLdProducts.length > 0) {
    for (const jsonLd of jsonLdProducts) {
      // Handle both single offer and array of offers (variants)
      const offers = Array.isArray(jsonLd.offers) ? jsonLd.offers : [jsonLd.offers];
      const validOffers = offers.filter(o => o && typeof o.price !== 'undefined');

      if (validOffers.length === 0) continue;

      // Extract variants from multiple offers
      const variants: ProductVariant[] = [];
      for (const offer of validOffers) {
        const price = typeof offer.price === 'string' ? parseFloat(offer.price) : offer.price;
        let originalPrice: number | undefined;
        if (offer.priceSpecification) {
          const spec = offer.priceSpecification;
          if (spec && typeof spec === 'object' && 'price' in spec) {
            originalPrice = typeof spec.price === 'string' ? parseFloat(spec.price) : spec.price;
          }
        }
        const availability = availabilityMap[offer.availability] || 'in_stock';
        const isPromotion = !!originalPrice && originalPrice > price;
        const discount = isPromotion ? Math.round(((originalPrice - price) / originalPrice) * 100) : undefined;

        // Extract ml from offer name or product name
        const offerName = offer.name || jsonLd.name || '';
        const sizeMatch = offerName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
        const ml = sizeMatch ? parseFloat(sizeMatch[1].replace(',', '.')) : 0;

        // Build variant label
        const label = ml > 0 ? `${ml}ml` : (offer.name || 'Default');

        // Product URL - could be different per variant
        let productUrl = jsonLd.mainEntityOfPage?.['@id'] || jsonLd['@id'] || baseUrl;
        if (offer.url) {
          productUrl = offer.url;
        }
        if (productUrl && !productUrl.startsWith('http')) {
          productUrl = new URL(productUrl, baseUrl).href;
        }

        // Image
        let imageUrl: string | undefined;
        if (jsonLd.image) {
          imageUrl = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
        }

        variants.push({
          ml,
          label,
          price,
          originalPrice,
          availability,
          isPromotion,
          discount,
          productUrl,
          imageUrl,
          pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
        });
      }

      // Sort variants by ml ascending
      variants.sort((a, b) => a.ml - b.ml);

      // Use first offer as primary
      const primaryOffer = validOffers[0];
      const price = typeof primaryOffer.price === 'string' ? parseFloat(primaryOffer.price) : primaryOffer.price;
      let originalPrice: number | undefined;
      if (primaryOffer.priceSpecification) {
        const spec = primaryOffer.priceSpecification;
        if (spec && typeof spec === 'object' && 'price' in spec) {
          originalPrice = typeof spec.price === 'string' ? parseFloat(spec.price) : spec.price;
        }
      }

      let productUrl = jsonLd.mainEntityOfPage?.['@id'] || jsonLd['@id'] || baseUrl;
      if (productUrl && !productUrl.startsWith('http')) {
        productUrl = new URL(productUrl, baseUrl).href;
      }

      let imageUrl: string | undefined;
      if (jsonLd.image) {
        imageUrl = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
      }

      let brand = '';
      if (typeof jsonLd.brand === 'string') {
        brand = jsonLd.brand;
      } else if (jsonLd.brand && typeof jsonLd.brand === 'object' && jsonLd.brand.name) {
        brand = jsonLd.brand.name;
      }

      const primaryVariant = variants[0];

      products.push({
        name: jsonLd.name || '',
        brand,
        price: primaryVariant.price,
        originalPrice: primaryVariant.originalPrice,
        currency: primaryOffer.priceCurrency || 'ARS',
        availability: primaryVariant.availability,
        imageUrl: primaryVariant.imageUrl || imageUrl,
        productUrl: primaryVariant.productUrl,
        variants,
        _fullNameForParsing: jsonLd.name || '',
      });
    }
    return products;
  }

  // Fallback: Parse HTML product grid (Magento 2 default structure)
  // Pattern: <li class="item product product-item"> or <div class="product-item-info">
  const productItemRegex = /<li[^>]*class="[^"]*product[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let itemMatch;

  while ((itemMatch = productItemRegex.exec(html)) !== null) {
    const itemHtml = itemMatch[1];

    // Extract product name and URL
    const nameLinkRegex = /<a[^>]*class="[^"]*product-item-link[^"]*"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i;
    const nameMatch = nameLinkRegex.exec(itemHtml);
    if (!nameMatch) continue;

    let productUrl = nameMatch[1];
    if (productUrl && !productUrl.startsWith('http')) {
      productUrl = new URL(productUrl, baseUrl).href;
    }
    const rawName = nameMatch[2].replace(/<[^>]+>/g, '').trim();

    // Extract price
    const priceRegex = /<span[^>]*class="[^"]*price[^"]*"[^>]*data-price-amount="([\d.]+)"[^>]*>/i;
    const priceMatch = priceRegex.exec(itemHtml);
    const price = priceMatch ? parseFloat(priceMatch[1]) : 0;

    // Extract original price (if on sale)
    const oldPriceRegex = /<span[^>]*class="[^"]*old-price[^"]*"[^>]*data-price-amount="([\d.]+)"[^>]*>/i;
    const oldPriceMatch = oldPriceRegex.exec(itemHtml);
    const originalPrice = oldPriceMatch ? parseFloat(oldPriceMatch[1]) : undefined;

    // Extract image
    const imageRegex = /<img[^>]*class="[^"]*product-image-photo[^"]*"[^>]*src="([^"]*)"[^>]*>/i;
    const imageMatch = imageRegex.exec(itemHtml);
    const imageUrl = imageMatch ? imageMatch[1] : undefined;

    // Extract availability (check for out-of-stock class)
    const availability = itemHtml.includes('out-of-stock') || itemHtml.includes('unavailable') ? 'out_of_stock' : 'in_stock';

    // Extract ml from name
    const sizeMatch = rawName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
    const ml = sizeMatch ? parseFloat(sizeMatch[1].replace(',', '.')) : 0;

    const isPromotion = !!originalPrice && originalPrice > price;
    const discount = isPromotion ? Math.round(((originalPrice - price) / originalPrice) * 100) : undefined;

    const variant: ProductVariant = {
      ml,
      label: ml > 0 ? `${ml}ml` : 'Default',
      price,
      originalPrice,
      availability,
      isPromotion,
      discount,
      productUrl,
      imageUrl,
      pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
    };

    products.push({
      name: rawName,
      brand: undefined, // Will be parsed from name
      price,
      originalPrice,
      currency: 'ARS',
      availability,
      imageUrl,
      productUrl,
      variants: [variant],
      _fullNameForParsing: rawName,
    });
  }

  return products;
}

// ============================================
// VTEX API PARSER (Juleriaque) - Uses public catalog API
// ============================================

interface VtexApiProduct {
  productId: number;
  productName: string;
  brand: string;
  link: string;
  linkText: string;
  items: Array<{
    itemId: string;
    name: string;
    nameComplete: string;
    complementName: string;
    ean: string;
    referenceId: string;
    images: Array<{
      imageId: string;
      imageLabel: string;
      imageUrl: string;
      imageText: string;
    }>;
    sellers: Array<{
      sellerId: string;
      sellerName: string;
      addToCartLink: string;
      commertialOffer: {
        Price: number;
        ListPrice: number;
        PriceWithoutDiscount: number;
        AvailableQuantity: number;
        IsAvailable: boolean;
      };
    }>;
  }>;
}

interface ProductVariant {
  ml: number;
  label: string;
  price: number;
  originalPrice?: number;
  availability: Availability;
  isPromotion: boolean;
  discount?: number;
  productUrl: string;
  transferPrice?: number;
  pricePerMl?: number;
}

function parseVtexApiProducts(data: VtexApiProduct[], baseUrl: string): Array<{
  name: string;
  brand?: string;
  price: number;
  originalPrice?: number;
  currency: string;
  availability: Availability;
  imageUrl?: string;
  productUrl: string;
  variants?: ProductVariant[];
  _fullNameForParsing?: string;
}> {
  const products: Array<{
    name: string;
    brand?: string;
    price: number;
    originalPrice?: number;
    currency: string;
    availability: Availability;
    imageUrl?: string;
    productUrl: string;
    variants?: ProductVariant[];
    _fullNameForParsing?: string;
  }> = [];

  // Map to group products by normalized name (VTEX may return same product multiple times with different items)
  const productMap = new Map<string, {
    name: string;
    brand?: string;
    variants: ProductVariant[];
    primaryPrice: number;
    primaryOriginalPrice?: number;
    primaryAvailability: Availability;
    primaryImageUrl?: string;
    primaryProductUrl: string;
    fullNameForParsing: string;
  }>();

  for (const product of data) {
    // Skip if no items
    if (!product.items || product.items.length === 0) continue;

    // Normalize product name for grouping (lowercase, trim)
    const normalizedName = (product.productName || '').toLowerCase().trim();
    if (!normalizedName) continue;

    // Build or get existing product group
    let group = productMap.get(normalizedName);
    if (!group) {
      // First time seeing this product - initialize group
      let productUrl = product.link;
      if (productUrl && !productUrl.startsWith('http')) {
        productUrl = new URL(productUrl, baseUrl).href;
      }

      // Use the first item's nameComplete for fullNameForParsing (contains ml, concentration)
      const firstItem = product.items[0];
      const fullNameForParsing = `${product.productName || ''} ${firstItem.nameComplete || ''} ${firstItem.name || ''}`.trim();

      group = {
        name: product.productName || firstItem.nameComplete || '',
        brand: product.brand || undefined,
        variants: [],
        primaryPrice: 0,
        primaryOriginalPrice: undefined,
        primaryAvailability: 'out_of_stock',
        primaryImageUrl: undefined,
        primaryProductUrl: productUrl,
        fullNameForParsing,
      };
      productMap.set(normalizedName, group);
    }

    // Add all items from this product entry as variants
    for (const item of product.items) {
      const seller = item.sellers?.[0];
      const offer = seller?.commertialOffer;
      if (!offer) continue;

      const price = offer.Price || 0;
      const originalPrice = offer.ListPrice && offer.ListPrice > price ? offer.ListPrice : undefined;
      const availability = offer.IsAvailable && offer.AvailableQuantity > 0 ? 'in_stock' : 'out_of_stock';
      const isPromotion = !!originalPrice && originalPrice > price;
      const discount = originalPrice && originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : undefined;

      // Extract ml from multiple sources (VTEX may store size in different fields)
      // Priority: name fields -> specifications -> seller offer fields
      let ml = 0;

      // 1. Try name fields (nameComplete, name, complementName)
      const itemName = `${item.nameComplete || ''} ${item.name || ''} ${item.complementName || ''}`.trim();
      let sizeMatch = itemName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
      if (sizeMatch) {
        ml = parseFloat(sizeMatch[1].replace(',', '.'));
      }

      // 2. If not found, try item.specifications or specificationGroups (VTEX extended fields)
      if (ml === 0 && item.specifications && Array.isArray(item.specifications)) {
        for (const spec of item.specifications) {
          const specName = (spec.name || '').toLowerCase();
          const specValue = spec.value || '';
          if (specName.includes('tama') || specName.includes('size') || specName.includes('ml') || specName.includes('volumen') || specName.includes('capacidad')) {
            const specMatch = specValue.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
            if (specMatch) {
              ml = parseFloat(specMatch[1].replace(',', '.'));
              break;
            }
          }
        }
      }

      // 3. Try specificationGroups (another VTEX format)
      if (ml === 0 && item.specificationGroups && Array.isArray(item.specificationGroups)) {
        for (const group of item.specificationGroups) {
          if (group.specifications && Array.isArray(group.specifications)) {
            for (const spec of group.specifications) {
              const specName = (spec.name || '').toLowerCase();
              const specValue = spec.value || '';
              if (specName.includes('tama') || specName.includes('size') || specName.includes('ml') || specName.includes('volumen') || specName.includes('capacidad')) {
                const specMatch = specValue.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
                if (specMatch) {
                  ml = parseFloat(specMatch[1].replace(',', '.'));
                  break;
            }
          }
            }
          }
          if (ml > 0) break;
        }
      }

      // 4. Try seller/offer custom fields (sometimes size is in commercial offer)
      if (ml === 0 && offer) {
        const offerStr = JSON.stringify(offer);
        const offerMatch = offerStr.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
        if (offerMatch) {
          ml = parseFloat(offerMatch[1].replace(',', '.'));
        }
      }

      // 5. Try referenceId/ean (sometimes encodes size like "3942-100")
      if (ml === 0 && item.referenceId && typeof item.referenceId === 'string') {
        const refMatch = item.referenceId.match(/[-_](\d{2,3})(?:ml)?$/i);
        if (refMatch) {
          const candidate = parseInt(refMatch[1], 10);
          if (candidate >= 10 && candidate <= 500) { // reasonable perfume sizes
            ml = candidate;
          }
        }
      }

      // 6. Try itemId (skuId) as last resort
      if (ml === 0 && item.itemId && typeof item.itemId === 'string') {
        const skuMatch = item.itemId.match(/[-_](\d{2,3})(?:ml)?$/i);
        if (skuMatch) {
          const candidate = parseInt(skuMatch[1], 10);
          if (candidate >= 10 && candidate <= 500) {
            ml = candidate;
          }
        }
      }

      let imageUrl: string | undefined;
      if (item.images && item.images.length > 0) {
        imageUrl = item.images[0].imageUrl;
      }

      let productUrl = product.link;
      if (productUrl && !productUrl.startsWith('http')) {
        productUrl = new URL(productUrl, baseUrl).href;
      }
      // Add skuId parameter for this specific variant (e.g., ?skuId=7624)
      if (productUrl && item.itemId) {
        const urlObj = new URL(productUrl);
        urlObj.searchParams.set('skuId', item.itemId);
        productUrl = urlObj.href;
      }

      // Build variant label (e.g., "100ml", "50ml", "30ml")
      const label = ml > 0 ? `${ml}ml` : item.name || item.nameComplete || 'Default';

      group.variants.push({
        ml,
        label,
        price,
        originalPrice,
        availability,
        isPromotion,
        discount,
        productUrl,
        imageUrl,
        pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
      });

      // Track first valid variant as primary (for backward compatibility fields)
      if (group.primaryPrice === 0 && price > 0) {
        group.primaryPrice = price;
        group.primaryOriginalPrice = originalPrice;
        group.primaryAvailability = availability;
        if (imageUrl) group.primaryImageUrl = imageUrl;
        if (!group.primaryProductUrl.includes('skuId=') && item.itemId) {
          const urlObj = new URL(group.primaryProductUrl);
          urlObj.searchParams.set('skuId', item.itemId);
          group.primaryProductUrl = urlObj.href;
        }
      }
    }
  }

  // Convert grouped products to output array
  for (const [, group] of productMap) {
    // Sort variants by ml ascending
    group.variants.sort((a, b) => a.ml - b.ml);

    // Deduplicate variants by ml (keep first occurrence if multiple items have same ml)
    const seenMl = new Set<number>();
    const uniqueVariants: ProductVariant[] = [];
    for (const v of group.variants) {
      if (v.ml > 0 && seenMl.has(v.ml)) continue;
      if (v.ml > 0) seenMl.add(v.ml);
      uniqueVariants.push(v);
    }
    group.variants = uniqueVariants;

    if (group.variants.length === 0) continue;

    // Use first variant as primary if no primary was set
    const primaryVariant = group.variants[0];
    const price = group.primaryPrice || primaryVariant.price;
    const originalPrice = group.primaryOriginalPrice ?? primaryVariant.originalPrice;
    const availability = group.primaryAvailability;
    const imageUrl = group.primaryImageUrl || primaryVariant.imageUrl;
    const productUrl = group.primaryProductUrl;

    products.push({
      name: group.name,
      brand: group.brand,
      price,
      originalPrice,
      currency: 'ARS',
      availability,
      imageUrl,
      productUrl,
      variants: group.variants,
      _fullNameForParsing: group.fullNameForParsing,
    } as any);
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
// PARSE JSON-LD PRODUCT (Tiendanube)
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

    // Offer data - handle both single offer and array of offers (variants)
    const offers = Array.isArray(jsonLd.offers) ? jsonLd.offers : [jsonLd.offers];
    const validOffers = offers.filter(o => o && typeof o.price !== 'undefined');

    if (validOffers.length === 0) return null;

    // Extract variants from multiple offers
    const variants: ProductVariant[] = [];
    let primaryOffer = validOffers[0];

    for (const offer of validOffers) {
      const price = typeof offer.price === 'string' ? parseFloat(offer.price) : offer.price;
      const originalPrice = offer.priceSpecification
        ? (typeof offer.priceSpecification.price === 'string' ? parseFloat(offer.priceSpecification.price) : offer.priceSpecification.price)
        : undefined;
      const availability = availabilityMap[offer.availability] || 'in_stock';
      const isPromotion = !!originalPrice && originalPrice > price;
      const discount = originalPrice && originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : undefined;

      // Extract ml from offer name or product name
      const offerName = offer.name || jsonLd.name || '';
      const sizeMatch = offerName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
      const ml = sizeMatch ? parseFloat(sizeMatch[1].replace(',', '.')) : 0;

      // Build variant label
      const label = ml > 0 ? `${ml}ml` : (offer.name || 'Default');

      // Product URL - could be different per variant
      let productUrl = jsonLd.mainEntityOfPage?.['@id'] || jsonLd['@id'] || sourceUrl;
      if (offer.url) {
        productUrl = offer.url;
      }
      if (productUrl && !productUrl.startsWith('http')) {
        productUrl = new URL(productUrl, sourceUrl).href;
      }

      // Image
      let imageUrl: string | undefined;
      if (jsonLd.image) {
        imageUrl = Array.isArray(jsonLd.image) ? jsonLd.image[0] : jsonLd.image;
      }

      variants.push({
        ml,
        label,
        price,
        originalPrice,
        availability,
        isPromotion,
        discount,
        productUrl,
        imageUrl,
        pricePerMl: ml > 0 ? Math.round(price / ml) : undefined,
      });
    }

    // Sort variants by ml ascending
    variants.sort((a, b) => a.ml - b.ml);

    // Use first offer as primary for backward compatibility
    const price = typeof primaryOffer.price === 'string' ? parseFloat(primaryOffer.price) : primaryOffer.price;
    const originalPrice = primaryOffer.priceSpecification
      ? (typeof primaryOffer.priceSpecification.price === 'string' ? parseFloat(primaryOffer.priceSpecification.price) : primaryOffer.priceSpecification.price)
      : undefined;
    const currency = (primaryOffer.priceCurrency as Currency) || 'ARS';
    const availability = availabilityMap[primaryOffer.availability] || 'in_stock';
    const stockCount = primaryOffer.inventoryLevel?.value;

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
      isPromotion: !!originalPrice && originalPrice > price,
      originalPrice,
      variants: variants.length > 1 ? variants : undefined,
    };
  } catch (error) {
    console.error(`[API Search] Error parsing JSON-LD product for ${storeId}:`, error);
    return null;
  }
}

// ============================================
// FETCH WITH TIMEOUT (native AbortSignal.timeout)
// ============================================

async function fetchWithTimeout(url: string, timeoutMs: number, headers: Record<string, string>, signal?: AbortSignal): Promise<Response> {
  // Combinar el signal externo (timeout global de la función) con el timeout por tienda
  const signals: AbortSignal[] = [AbortSignal.timeout(timeoutMs)];
  if (signal) signals.push(signal);
  const combined = AbortSignal.any(signals);
  const response = await fetch(url, {
    headers,
    signal: combined,
  });
  return response;
}

// ============================================
// SINGLE STORE SEARCH (with platform-specific parsing)
// ============================================

async function searchStore(
  store: StoreConfig,
  query: string,
  signal?: AbortSignal
): Promise<{ results: LiveSearchResult[]; error?: string }> {
  const startTime = Date.now();
  const errors: string[] = [];
  const results: LiveSearchResult[] = [];

  const searchQuery = query.trim();
  const encodedQuery = encodeURIComponent(searchQuery);
  const searchUrl = store.searchUrl.replace('{query}', encodedQuery);

  try {
    console.log(`[API Search] ${store.name} searching: ${searchUrl}`);

    // Parse based on platform
    let parsedProducts: Array<{
      name: string;
      brand?: string;
      price: number;
      originalPrice?: number;
      currency: string;
      availability: Availability;
      imageUrl?: string;
      productUrl: string;
      transferPrice?: number;
      variants?: ProductVariant[];
      _fullNameForParsing?: string;
    }> = [];

    if (store.platform === 'tiendanube') {
      // Bagliore, Rouge, Pigmento, Oasis Esencias - use JSON-LD from HTML
      const response = await fetchWithTimeout(searchUrl, store.timeoutMs, store.headers, signal);
      console.log(`[API Search] ${store.name} response status: ${response.status} ${response.statusText}`);
      if (!response.ok) {
        const errorText = await response.text().catch(() => 'No response body');
        console.error(`[API Search] ${store.name} HTTP error body:`, errorText);
        errors.push(`HTTP ${response.status} for ${searchUrl}: ${errorText}`);
        return { results: [], error: errors.join('; ') };
      }
      const html = await response.text();
      const jsonLdProducts = extractJsonLdProducts(html);

      // transferPrice desactivado temporalmente para Bagliore y Oasis Esencias.
      // No se asigna valor global ni porcentaje fijo (20%/25%). No hay requests extra por producto.

      if (jsonLdProducts.length === 0) {
        console.log(`[API Search] ${store.name}: No JSON-LD products found`);
      } else {
        for (const jsonLd of jsonLdProducts) {
          const parsed = parseJsonLdProduct(jsonLd, searchUrl, store.id, store.name);
          if (parsed) {
            parsedProducts.push({
              name: parsed.name,
              brand: parsed.brand,
              price: parsed.price,
              originalPrice: parsed.originalPrice,
              currency: parsed.currency,
              availability: parsed.availability,
              imageUrl: parsed.imageUrl,
              productUrl: parsed.productUrl,
              transferPrice: undefined,
              variants: parsed.variants,
              _fullNameForParsing: (parsed as any)._fullNameForParsing,
            });
          }
        }
      }
    } else if (store.platform === 'magento') {
      // Magento HTML parser (legacy)
      const response = await fetchWithTimeout(searchUrl, store.timeoutMs, store.headers, signal);
      console.log(`[API Search] ${store.name} response status: ${response.status} ${response.statusText}`);
      if (!response.ok) {
        const errorText = await response.text().catch(() => 'No response body');
        console.error(`[API Search] ${store.name} HTTP error body:`, errorText);
        errors.push(`HTTP ${response.status} for ${searchUrl}: ${errorText}`);
        return { results: [], error: errors.join('; ') };
      }
      const html = await response.text();
      parsedProducts = extractMagentoProducts(html, store.baseUrl);
    } else if (store.platform === 'vtex') {
      // Juleriaque & Rouge - use VTEX public catalog API (JSON response)
      const response = await fetchWithTimeout(searchUrl, store.timeoutMs, store.headers, signal);
      console.log(`[API Search] ${store.name} response status: ${response.status} ${response.statusText}`);
      if (!response.ok) {
        const errorText = await response.text().catch(() => 'No response body');
        console.error(`[API Search] ${store.name} HTTP error body:`, errorText);
        errors.push(`HTTP ${response.status} for ${searchUrl}: ${errorText}`);
        return { results: [], error: errors.join('; ') };
      }
      const jsonData = await response.json() as VtexApiProduct[];
      console.log(`[API Search] ${store.name} VTEX raw products: ${jsonData.length}`);
      if (jsonData.length > 0) {
        console.log(`[API Search] ${store.name} first product sample:`, JSON.stringify(jsonData[0]).slice(0, 500));
      }
      parsedProducts = parseVtexApiProducts(jsonData, store.baseUrl);
    } else if (store.platform === 'magnetic') {
      // Magnetic Perfumes - custom scraper with in-memory cache
      const magneticResult = await searchMagnetic(query, signal);
      if (magneticResult.error) {
        errors.push(magneticResult.error);
      }
      // Trace empty results cleanly: a successful fetch with 0 products is still a failure,
      // so magnetic appears in storesFailed with a clear error instead of being a "ghost store".
      if (!magneticResult.error && magneticResult.results.length === 0) {
        errors.push(`Magnetic no devolvió productos para "${query}"`);
      }
      return { results: magneticResult.results, error: errors.join('; ') || undefined };
    }

    // Filter and convert to LiveSearchResult
    for (const prod of parsedProducts) {
      // Filter by query relevance
      const fullName = `${prod.brand || ''} ${prod.name}`.toLowerCase();
      if (
        fullName.includes(searchQuery.toLowerCase()) ||
        prod.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (prod.brand && prod.brand.toLowerCase().includes(searchQuery.toLowerCase()))
      ) {
        // Use _fullNameForParsing for VTEX to extract size/concentration/gender
        const nameForParsing = (prod as any)._fullNameForParsing || prod.name;
        const { sizeMl, concentration, gender } = parseProductName(nameForParsing);

        // Clean the display name (prod.name) using the extracted info
        // to remove ml/concentration/gender from it without duplicating text
        let displayName = prod.name;
        if (sizeMl) {
          displayName = displayName.replace(new RegExp(`\\b${sizeMl}\\s*ml\\b`, 'i'), '').trim();
        }
        if (concentration) {
          displayName = displayName.replace(new RegExp(`\\b${concentration}\\b`, 'i'), '').trim();
        }
        if (gender) {
          displayName = displayName.replace(new RegExp(`\\b${gender}\\b`, 'i'), '').trim();
        }
        // Clean up extra spaces and parentheses
        displayName = displayName
          .replace(/\s+/g, ' ')
          .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
          .replace(/\b(decant|muestra|sample|tester)\b/gi, '')
          .trim();

        const result: LiveSearchResult = {
          name: displayName || prod.name, // fallback to original if cleaning removes everything
          brand: prod.brand || 'Unknown',
          price: prod.price,
          currency: prod.currency as Currency,
          availability: prod.availability,
          imageUrl: prod.imageUrl,
          productUrl: prod.productUrl,
          concentration: concentration || 'EDP',
          gender: gender || 'Unisex',
          sizeMl: sizeMl || 0,
          isPromotion: !!prod.originalPrice && prod.originalPrice > prod.price,
          originalPrice: prod.originalPrice,
          transferPrice: prod.transferPrice,
          variants: prod.variants,
          selectedVariantMl: prod.variants && prod.variants.length > 0 ? prod.variants[0].ml : undefined,
          query: searchQuery,
          searchedAt: new Date().toISOString(),
          storeId: store.id,
          storeName: store.name,
        };

        // Apply perfume-only filter (exclude cosmetics, skincare, body/hair care, etc.)
        if (isPerfumeOnlyApi(result)) {
          results.push(result);
        }
      }
    }

    console.log(`[API Search] ${store.name} parsed & filtered: ${results.length} results`);

  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unknown error';
    let friendlyError = errMsg;
    if (errMsg.includes('timeout') || errMsg.includes('Timeout') || errMsg.includes('aborted')) {
      friendlyError = `Timeout al conectar con ${store.name} (${store.timeoutMs}ms)`;
    } else if (errMsg.includes('ENOTFOUND') || errMsg.includes('ECONNREFUSED') || errMsg.includes('network')) {
      friendlyError = `No se pudo conectar con ${store.name} (error de red)`;
    } else if (errMsg.includes('403') || errMsg.includes('401')) {
      friendlyError = `${store.name} bloqueó la solicitud (posible anti-bot)`;
    }
    errors.push(`Error searching ${searchUrl}: ${friendlyError}`);
    console.error(`[API Search] ${store.name} error:`, error);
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

async function searchAllStores(query: string, signal?: AbortSignal): Promise<LiveSearchResponse> {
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
    searchStore(config, query, signal).then(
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
      const storeId = activeConfigs[settled.indexOf(outcome)]?.id;
      if (storeId) {
        storesFailed.push(storeId);
        errors[storeId] = outcome.reason instanceof Error ? outcome.reason.message : 'Unknown error';
      }
    }
  }

  // Temporary debug log for Rouge samples before global deduplication
  const rougeResults = allResults.filter(r => r.storeId === 'rouge');
  if (rougeResults.length > 0) {
    console.log('[Rouge sample] Raw results before dedup:', rougeResults.map(r => ({
      name: r.name,
      brand: r.brand,
      sizeMl: r.sizeMl,
      productUrl: r.productUrl,
      variants: r.variants?.map(v => ({ ml: v.ml, price: v.price, productUrl: v.productUrl })),
    })));
  }

  // Global deduplication by productUrl (across stores) - MERGE variants instead of discarding
  const mergedByUrl = new Map<string, LiveSearchResult>();
  for (const result of allResults) {
    const existing = mergedByUrl.get(result.productUrl);
    if (!existing) {
      mergedByUrl.set(result.productUrl, { ...result });
    } else {
      // Merge variants: combine arrays, deduplicate by ml + productUrl, keep lowest price
      const allVariants = [
        ...(existing.variants || []),
        ...(result.variants || []),
      ];
      const variantMap = new Map<string, ProductVariant>();
      for (const v of allVariants) {
        const key = `${v.ml}|${v.productUrl}`;
        const existingVar = variantMap.get(key);
        if (!existingVar || v.price < existingVar.price) {
          variantMap.set(key, v);
        }
      }
      existing.variants = Array.from(variantMap.values()).sort((a, b) => a.ml - b.ml);
      // Keep lowest price as primary
      if (result.price < existing.price) {
        existing.price = result.price;
        existing.originalPrice = result.originalPrice;
        existing.availability = result.availability;
      }
    }
  }
  const uniqueResults = Array.from(mergedByUrl.values());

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
    // Search all active stores in parallel, con timeout global para evitar que la
    // función se quede colgada (ej. tienda lenta o cold start) más de ~9s.
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_TOTAL_TIMEOUT_MS);

    let result: LiveSearchResponse;
    try {
      result = await searchAllStores(query, controller.signal);
    } finally {
      clearTimeout(timeoutId);
    }

    // Log de diagnóstico solo en entorno no producción (Vercel dev / preview)
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[API Search] q="${query}" -> ${result.results.length} resultados en ${result.durationMs}ms, tiendas: ${JSON.stringify(result.storesSucceeded)} ok, ${JSON.stringify(result.storesFailed)} falló, errores: ${JSON.stringify(result.errors)}`);
    }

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