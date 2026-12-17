/**
 * Bagliore (https://bagliore.com.ar) Scraper
 *
 * This store runs on Tiendanube platform which provides:
 * - Server-rendered HTML with JSON-LD Product schemas
 * - No JavaScript rendering required
 * - Standard pagination via ?page=N parameter
 * - Clean structured data for reliable extraction
 */

import type {
  RawProduct,
  NormalizedProduct,
  ScraperResult,
  ScraperError,
  ScraperMeta,
  ScraperConfig,
  IStoreScraper,
} from './types';
import type { Currency, Availability, Concentration, Gender } from '../types';

/**
 * Bagliore store configuration
 */
const BAGLIORE_CONFIG: ScraperConfig = {
  storeId: 'bagliore',
  baseUrl: 'https://bagliore.com.ar',
  listingUrls: [
    // Try common Tiendanube collection paths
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
};

/**
 * JSON-LD Product schema type (subset we care about)
 */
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
}

/**
 * Parse JSON-LD from HTML content
 */
function extractJsonLdProducts(html: string): JsonLdProduct[] {
  const products: JsonLdProduct[] = [];

  // Find all JSON-LD script tags - more flexible regex to handle extra attributes
  const jsonLdRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = jsonLdRegex.exec(html)) !== null) {
    try {
      const jsonText = match[1].trim();

      // First try parsing as single object or array
      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonText);
      } catch {
        // If that fails, try extracting individual objects from concatenated JSON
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
            // Ignore individual parse errors
          }
        }
        continue;
      }

      // Handle parsed result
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
          // Handle @graph container (common in schema.org)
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

/**
 * Extract product data from JSON-LD Product schema
 */
function parseJsonLdProduct(jsonLd: JsonLdProduct, sourceUrl: string): RawProduct | null {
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

    // Availability mapping from schema.org to our types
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
    const availability = availabilityMap[offer.availability] || 'in_stock';

    // Stock count
    const stockCount = offer.inventoryLevel?.value;

    // URL - extract from mainEntityOfPage.@id (Tiendanube uses this) or @id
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

    // Check for promotion (original price vs current)
    // Tiendanube sometimes includes priceSpecification for original price
    let originalPrice: number | undefined;
    let isPromotion = false;
    // Note: Would need to check for priceSpecification in offers for original price

    return {
      url: productUrl,
      name: cleanName,
      brand: brand || 'Unknown',
      price,
      currency,
      availability,
      originalPrice,
      sizeMl,
      concentration,
      gender,
      imageUrl,
      sku,
      stockCount,
      isPromotion,
      rawData: jsonLd,
    };
  } catch (error) {
    console.error('[Bagliore] Error parsing JSON-LD product:', error);
    return null;
  }
}

/**
 * Parse product name to extract size, concentration, gender
 * Examples:
 * - "Dior Sauvage EDP 100ml" -> size: 100, concentration: EDP, name: "Sauvage"
 * - "Lattafa Asad 5ml (decant)" -> size: 5, concentration: EDP (default), name: "Asad"
 * - "YSL Libre EDP 50ml Mujer" -> gender: Women
 */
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

  // Extract size (ml) - patterns like "100ml", "50 ml", "5ml", "100 ML"
  const sizeMatch = fullName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
  if (sizeMatch) {
    sizeMl = parseFloat(sizeMatch[1].replace(',', '.'));
    cleanName = cleanName.replace(sizeMatch[0], '').trim();
  }

  // Extract concentration - common patterns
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

  // Extract gender - Spanish/English terms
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

  // Clean up extra spaces and common suffixes
  cleanName = cleanName
    .replace(/\s+/g, ' ')
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ') // Remove parenthetical content
    .replace(/\b(decant|muestra|sample|tester)\b/gi, '')
    .trim();

  // If name is empty after cleaning, use original
  if (!cleanName) cleanName = fullName;

  return { sizeMl, concentration, gender, cleanName };
}

/**
 * Normalize concentration string to our enum values
 */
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

/**
 * Normalize gender string to our enum
 */
function normalizeGender(input: string): Gender {
  const normalized = input.toLowerCase().trim();
  if (['mujer', 'women', 'femenino', 'dama'].includes(normalized)) return 'Women';
  if (['hombre', 'men', 'masculino', 'caballero'].includes(normalized)) return 'Men';
  if (['unisex', 'mixto', 'unissex'].includes(normalized)) return 'Unisex';
  return 'Unisex'; // default
}

/**
 * Generate a consistent ID for a perfume based on brand, name, size, concentration
 */
function generatePerfumeId(brand: string, name: string, sizeMl: number | undefined, concentration: string | undefined): string {
  const parts = [
    brand.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    sizeMl ? `${sizeMl}ml` : '',
    concentration ? concentration.toLowerCase() : '',
  ].filter(Boolean);
  return parts.join('-');
}

/**
 * Normalize raw product to our internal schema
 */
function normalizeProduct(raw: RawProduct, storeId: string): NormalizedProduct {
  const now = new Date().toISOString();
  const perfumeId = generatePerfumeId(raw.brand, raw.name, raw.sizeMl, raw.concentration);

  // Determine concentration enum
  let concentration: Concentration = 'EDP'; // default
  if (raw.concentration) {
    const normalized = normalizeConcentration(raw.concentration);
    if (['Parfum', 'EDP', 'EDT', 'EDC', 'Aftershave', 'Extrait'].includes(normalized)) {
      concentration = normalized as Concentration;
    }
  }

  // Determine gender
  let gender: Gender = 'Unisex';
  if (raw.gender) {
    gender = normalizeGender(raw.gender);
  }

  // Determine size
  const sizeMl = raw.sizeMl || 0;

  const perfume = {
    id: perfumeId,
    brand: raw.brand,
    name: raw.name,
    concentration,
    sizeMl,
    gender,
    imageUrl: raw.imageUrl,
    createdAt: now,
    updatedAt: now,
  };

  const priceEntry = {
    id: `${storeId}-${perfumeId}-${Date.now()}`,
    perfumeId,
    storeId,
    price: raw.price,
    currency: raw.currency,
    productUrl: raw.url,
    availability: raw.availability,
    isPromotion: raw.isPromotion,
    originalPrice: raw.originalPrice,
    recordedAt: now,
    pricePerMl: sizeMl > 0 ? raw.price / sizeMl : undefined,
  };

  return { perfume, priceEntry };
}

/**
 * Bagliore Scraper Implementation
 */
export class BaglioreScraper implements IStoreScraper {
  readonly storeId = BAGLIORE_CONFIG.storeId;
  readonly config = BAGLIORE_CONFIG;

  private async fetchPage(url: string): Promise<string> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(url, {
        headers: this.config.headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      return await response.text();
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async scrapeListingPage(url: string): Promise<RawProduct[]> {
    const html = await this.fetchPage(url);

    // DEBUG: Save HTML for inspection (first page only)
    if (url === 'https://bagliore.com.ar/productos') {
      const fs = await import('fs');
      fs.writeFileSync('debug-bagliore-productos.html', html);
      console.log('[Bagliore] Saved debug HTML to debug-bagliore-productos.html');
    }

    const jsonLdProducts = extractJsonLdProducts(html);

    if (jsonLdProducts.length === 0) {
      console.log(`[Bagliore] No JSON-LD products found on ${url}`);
      // Try to find product links and scrape individual product pages
      const productLinks = this.extractProductLinks(html, url);
      if (productLinks.length > 0) {
        console.log(`[Bagliore] Found ${productLinks.length} product links, scraping individually...`);
        const products: RawProduct[] = [];
        for (const link of productLinks.slice(0, 20)) { // Limit to 20 products
          try {
            const result = await this.scrapeProduct(link);
            if (result.success && result.data.length > 0) {
              products.push(...result.data);
            }
          } catch (e) {
            console.log(`[Bagliore] Failed to scrape product ${link}: ${e instanceof Error ? e.message : e}`);
          }
        }
        return products;
      }
    }

    const products: RawProduct[] = [];
    for (const jsonLd of jsonLdProducts) {
      const parsed = parseJsonLdProduct(jsonLd, url);
      if (parsed) {
        products.push(parsed);
      }
    }

    return products;
  }

  /**
   * Extract product URLs from listing page HTML
   */
  private extractProductLinks(html: string, baseUrl: string): string[] {
    const links: string[] = [];
    const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>/gi;
    let match;

    while ((match = linkRegex.exec(html)) !== null) {
      const href = match[1];
      // Filter for product URLs (Tiendanube typically uses /products/ or /product/)
      if (href.includes('/products/') || href.includes('/product/') || href.match(/\/p\//)) {
        const fullUrl = href.startsWith('http') ? href : new URL(href, baseUrl).href;
        if (!links.includes(fullUrl)) {
          links.push(fullUrl);
        }
      }
    }

    return links;
  }

  private async scrapeAllPages(): Promise<RawProduct[]> {
    const allProducts: RawProduct[] = [];
    const visitedUrls = new Set<string>();

    for (const baseUrl of this.config.listingUrls) {
      let page = 1;
      let hasMore = true;
      let consecutiveEmptyPages = 0;

      while (hasMore && (this.config.maxPages === 0 || page <= this.config.maxPages)) {
        const url = page === 1 ? baseUrl : `${baseUrl}?page=${page}`;

        if (visitedUrls.has(url)) break;
        visitedUrls.add(url);

        try {
          console.log(`[Bagliore] Scraping page ${page}: ${url}`);
          const products = await this.scrapeListingPage(url);

          if (products.length === 0) {
            consecutiveEmptyPages++;
            if (consecutiveEmptyPages >= 2) {
              console.log(`[Bagliore] No products on ${consecutiveEmptyPages} consecutive pages, stopping pagination for ${baseUrl}`);
              hasMore = false;
              break;
            }
          } else {
            consecutiveEmptyPages = 0;
            console.log(`[Bagliore] Found ${products.length} products on page ${page}`);
            allProducts.push(...products);
          }
          page++;

          // Rate limiting
          if (hasMore) {
            await new Promise(resolve => setTimeout(resolve, this.config.rateLimitMs));
          }
        } catch (error) {
          const errMsg = error instanceof Error ? error.message : 'Unknown error';
          // Don't stop on 404 - just skip this URL and try next
          if (errMsg.includes('404')) {
            console.log(`[Bagliore] Page not found (404): ${url} - trying next URL`);
            hasMore = false; // Stop pagination for this base URL, try next listingUrl
            break;
          }
          console.error(`[Bagliore] Error scraping ${url}:`, error);
          hasMore = false;
        }
      }
    }

    return allProducts;
  }

  async scrapeAll(): Promise<ScraperResult> {
    const startTime = Date.now();
    const errors: ScraperError[] = [];
    const sourceUrls: string[] = [];

    try {
      const rawProducts = await this.scrapeAllPages();
      sourceUrls.push(...this.config.listingUrls);

      const normalized: NormalizedProduct[] = [];
      for (const raw of rawProducts) {
        try {
          normalized.push(normalizeProduct(raw, this.storeId));
        } catch (error) {
          errors.push({
            code: 'PARSE_ERROR',
            message: `Failed to normalize product: ${error instanceof Error ? error.message : 'Unknown error'}`,
            context: raw.url,
            originalError: error instanceof Error ? error : undefined,
          });
        }
      }

      return {
        success: errors.length < rawProducts.length, // Success if at least some products parsed
        data: normalized,
        errors,
        meta: {
          storeId: this.storeId,
          scrapedAt: new Date().toISOString(),
          productsFound: rawProducts.length,
          productsNormalized: normalized.length,
          durationMs: Date.now() - startTime,
          sourceUrls,
        },
      };
    } catch (error) {
      return {
        success: false,
        data: [],
        errors: [{
          code: 'NETWORK_ERROR',
          message: `Scraping failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          originalError: error instanceof Error ? error : undefined,
        }],
        meta: {
          storeId: this.storeId,
          scrapedAt: new Date().toISOString(),
          productsFound: 0,
          productsNormalized: 0,
          durationMs: Date.now() - startTime,
          sourceUrls,
        },
      };
    }
  }

  async scrapeProduct(url: string): Promise<ScraperResult<NormalizedProduct>> {
    const startTime = Date.now();

    try {
      const html = await this.fetchPage(url);
      const jsonLdProducts = extractJsonLdProducts(html);

      if (jsonLdProducts.length === 0) {
        return {
          success: false,
          data: [] as any,
          errors: [{
            code: 'NO_PRODUCTS',
            message: 'No JSON-LD Product schema found on page',
            context: url,
          }],
          meta: {
            storeId: this.storeId,
            scrapedAt: new Date().toISOString(),
            productsFound: 0,
            productsNormalized: 0,
            durationMs: Date.now() - startTime,
            sourceUrls: [url],
          },
        };
      }

      // Use the first product (should be the main product on product page)
      const raw = parseJsonLdProduct(jsonLdProducts[0], url);
      if (!raw) {
        return {
          success: false,
          data: [] as any,
          errors: [{
            code: 'PARSE_ERROR',
            message: 'Failed to parse product from JSON-LD',
            context: url,
          }],
          meta: {
            storeId: this.storeId,
            scrapedAt: new Date().toISOString(),
            productsFound: 1,
            productsNormalized: 0,
            durationMs: Date.now() - startTime,
            sourceUrls: [url],
          },
        };
      }

      const normalized = normalizeProduct(raw, this.storeId);

      return {
        success: true,
        data: [normalized],
        errors: [],
        meta: {
          storeId: this.storeId,
          scrapedAt: new Date().toISOString(),
          productsFound: 1,
          productsNormalized: 1,
          durationMs: Date.now() - startTime,
          sourceUrls: [url],
        },
      };
    } catch (error) {
      return {
        success: false,
        data: [] as any,
        errors: [{
          code: 'NETWORK_ERROR',
          message: `Failed to scrape product: ${error instanceof Error ? error.message : 'Unknown error'}`,
          context: url,
          originalError: error instanceof Error ? error : undefined,
        }],
        meta: {
          storeId: this.storeId,
          scrapedAt: new Date().toISOString(),
          productsFound: 0,
          productsNormalized: 0,
          durationMs: Date.now() - startTime,
          sourceUrls: [url],
        },
      };
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(this.config.baseUrl, {
        method: 'HEAD',
        headers: this.config.headers,
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

/**
 * Factory function to create Bagliore scraper
 */
export function createBaglioreScraper(): IStoreScraper {
  return new BaglioreScraper();
}

/**
 * Default export for convenience
 */
export default createBaglioreScraper;