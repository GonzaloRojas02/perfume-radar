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
 *   "storesQueried": ["bagliore", "parfumerie", "juleriaque"],
 *   "storesSucceeded": ["bagliore", "parfumerie"],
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
type StoreId = 'bagliore' | 'parfumerie' | 'juleriaque' | 'rouge' | 'pigmento' | 'oasis-esencias' | 'lumia-concept' | 'oasis';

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
  platform: 'tiendanube' | 'magento' | 'vtex'; // Determines parser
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
    id: 'parfumerie',
    name: 'Parfumerie',
    baseUrl: 'https://www.parfumerie.com.ar',
    platform: 'magento',
    searchUrl: 'https://www.parfumerie.com.ar/catalogsearch/result/?q={query}',
    timeoutMs: 4500,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
      'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      'Accept-Encoding': 'gzip, deflate, br, zstd',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
      'Referer': 'https://www.parfumerie.com.ar/',
      'Sec-CH-UA': '"Not)A;Brand";v="99", "Google Chrome";v="127", "Chromium";v="127"',
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Platform': '"Windows"',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
      'Sec-Fetch-User': '?1',
      'Upgrade-Insecure-Requests': '1',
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
    baseUrl: 'https://www.pigmento.com.ar',
    platform: 'tiendanube',
    searchUrl: 'https://www.pigmento.com.ar/search?q={query}',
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
];

// Active stores to query (add more as they're verified)
const ACTIVE_STORES: StoreId[] = ['bagliore', 'parfumerie', 'juleriaque', 'rouge', 'oasis'];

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
}

function extractMagentoProducts(html: string, baseUrl: string): MagentoProduct[] {
  const products: MagentoProduct[] = [];

  // Try JSON-LD first (Magento 2 includes it)
  const jsonLdProducts = extractJsonLdProducts(html);
  if (jsonLdProducts.length > 0) {
    for (const jsonLd of jsonLdProducts) {
      const offer = jsonLd.offers;
      if (!offer) continue;

      const price = typeof offer.price === 'string' ? parseFloat(offer.price) : offer.price;
      let originalPrice: number | undefined;
      if (jsonLd.offers?.priceSpecification) {
        const spec = jsonLd.offers.priceSpecification;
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

      products.push({
        name: jsonLd.name || '',
        brand,
        price,
        originalPrice,
        currency: offer.priceCurrency || 'ARS',
        availability: availabilityMap[offer.availability] || 'in_stock',
        imageUrl,
        productUrl,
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

    products.push({
      name: rawName,
      brand: undefined, // Will be parsed from name
      price,
      originalPrice,
      currency: 'ARS',
      availability,
      imageUrl,
      productUrl,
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

function parseVtexApiProducts(data: VtexApiProduct[], baseUrl: string): Array<{
  name: string;
  brand?: string;
  price: number;
  originalPrice?: number;
  currency: string;
  availability: Availability;
  imageUrl?: string;
  productUrl: string;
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
  }> = [];

  for (const product of data) {
    // Skip if no items
    if (!product.items || product.items.length === 0) continue;

    const item = product.items[0];
    const seller = item.sellers?.[0];
    const offer = seller?.commertialOffer;

    if (!offer) continue;

    const price = offer.Price || 0;
    const originalPrice = offer.ListPrice && offer.ListPrice > price ? offer.ListPrice : undefined;
    const availability = offer.IsAvailable && offer.AvailableQuantity > 0 ? 'in_stock' : 'out_of_stock';

    let imageUrl: string | undefined;
    if (item.images && item.images.length > 0) {
      imageUrl = item.images[0].imageUrl;
    }

    let productUrl = product.link;
    if (productUrl && !productUrl.startsWith('http')) {
      productUrl = new URL(productUrl, baseUrl).href;
    }

    // Build full name from product + item for ml/concentration/gender extraction
    const fullNameForParsing = `${product.productName || ''} ${item.nameComplete || ''} ${item.name || ''}`.trim();

    // Display name: use productName (clean), fallback to nameComplete
    const displayName = product.productName || item.nameComplete || '';

    products.push({
      name: displayName,
      brand: product.brand || undefined,
      price,
      originalPrice,
      currency: 'ARS',
      availability,
      imageUrl,
      productUrl,
      // Store full name for size/concentration/gender extraction in parseProductName
      _fullNameForParsing: fullNameForParsing,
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

// Detecta respuestas de desafío de Cloudflare (anti-bot) para devolver un código limpio
// en vez de guardar el HTML entero del challenge en errors.
function isCloudflareChallenge(text: string): boolean {
  const lower = (text || '').toLowerCase();
  return lower.includes('just a moment') || lower.includes('__cf_chl') || lower.includes('cloudflare');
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
            });
          }
        }
      }
    } else if (store.platform === 'magento') {
      // Parfumerie - probar primero el endpoint JSON de VTEX. Si responde 200, usarlo.
      // Si devuelve 403 / challenge de Cloudflare, reportar cloudflare_403 limpio sin HTML ni reintentos.
      if (store.id === 'parfumerie') {
        const vtexUrl = `${store.baseUrl}/api/catalog_system/pub/products/search/?ft=${encodedQuery}`;
        try {
          console.log(`[API Search] ${store.name} trying VTEX JSON endpoint: ${vtexUrl}`);
          const vtexResponse = await fetchWithTimeout(vtexUrl, store.timeoutMs, store.headers, signal);
          const vtexText = await vtexResponse.text();

          if (!vtexResponse.ok || isCloudflareChallenge(vtexText)) {
            errors.push(`Parfumerie VTEX endpoint: cloudflare_403 (${vtexResponse.status})`);
            console.log(`[API Search] ${store.name} VTEX endpoint blocked: cloudflare_403`);
            return { results: [], error: errors.join('; ') };
          }

          const jsonData = JSON.parse(vtexText) as VtexApiProduct[];
          console.log(`[API Search] ${store.name} VTEX raw products: ${jsonData.length}`);
          if (jsonData.length > 0) {
            console.log(`[API Search] ${store.name} first product sample:`, JSON.stringify(jsonData[0]).slice(0, 500));
          }
          parsedProducts = parseVtexApiProducts(jsonData, store.baseUrl);
        } catch (vtexErr) {
          const errMsg = vtexErr instanceof Error ? vtexErr.message : String(vtexErr);
          if (errMsg.includes('timeout') || errMsg.includes('aborted')) {
            errors.push(`Timeout al conectar con Parfumerie VTEX endpoint (${store.timeoutMs}ms)`);
          } else if (errMsg.includes('403') || errMsg.includes('401')) {
            errors.push('cloudflare_403');
          } else {
            errors.push(`Error consultando endpoint VTEX de Parfumerie: ${errMsg}`);
          }
          console.error(`[API Search] ${store.name} VTEX endpoint error:`, vtexErr);
          return { results: [], error: errors.join('; ') };
        }
      } else {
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
      }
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