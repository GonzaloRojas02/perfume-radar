/**
 * Utility functions for the perfume price tracker
 */

import type {
  PerfumeWithPrices,
  PerfumeFilters,
  PriceEntry,
  Store,
  Currency,
  UserPreferences,
  Concentration,
} from '../types';

import { sampleStores } from '../data/sample-data';

/**
 * Normalize string for comparison: lowercase, remove accents, trim
 * Also normalizes separators (-, _, /, punctuation) to spaces
 * so that compound words like "HAIR-BODY-MIST" become "hair body mist"
 */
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
 * Strict perfume-only filter.
 * Excludes cosmetics, skincare, body/hair care, makeup, hygiene products.
 * Only allows fragrances (perfumes, colognes, EDPs, EDTs, Extraits, Aftershaves)
 * and legitimate sets/coffrets that contain a main fragrance.
 */
export function isPerfumeOnly(perfume: PerfumeWithPrices): boolean {
  const name = normalizeText(perfume.name);
  const brand = normalizeText(perfume.brand);
  const fullName = `${brand} ${name}`;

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

  // Check for excluded keywords
  for (const keyword of excludeKeywords) {
    if (fullName.includes(keyword)) {
      // Exception: allow sets/coffrets that contain a main fragrance
      const hasFragranceKeyword = /\b(edp|edt|eau de parfum|eau de toilette|parfum|cologne|extrait|aftershave)\b/i.test(fullName);
      const isSet = /\b(set|coffret|kit|coleccion|colección|edicion|edición|limited|special|gift|regalo|discovery)\b/i.test(fullName);

      // If it's a set with a fragrance keyword, allow it
      if (hasFragranceKeyword && isSet) {
        continue; // Don't exclude, check next keyword
      }

      // Refill/repuesto and body/hair mist are ALWAYS excluded, even in sets
      if (/\b(refill|repuesto|body mist|hair mist|hair body mist|mist|bruma|bruma corporal|bruma capilar|body spray|hair spray)\b/i.test(fullName)) {
        return false;
      }

      return false;
    }
  }

  return true;
}

/**
 * Detect if a product is a decant/sample/fraction
 * Checks name and URL for decant-related keywords
 * Also considers size threshold (≤10ml) when there's already a decant indicator
 * Excludes legitimate travel sizes and sets
 */
export function isDecantItem(perfume: PerfumeWithPrices): boolean {
  const name = normalizeText(perfume.name);
  const brand = normalizeText(perfume.brand);
  const fullName = `${brand} ${name}`;
  const sizeMl = perfume.sizeMl || 0;

  // Keywords that indicate decant/fraction/sample
  const decantKeywords = [
    'decant',
    'decants',
    'muestra',
    'muestras',
    'sample',
    'samples',
    'vial',
    'viales',
    'atomizador',
    'atomizadores',
    'fraccion',
    'fracción',
    'fraccionado',
    'fraccionados',
    'fraction',
    'decantacion',
    'decantación',
    'split',
    'splits',
    'reventa',
    'reventa',
    'ml decant',
    'ml muestra',
  ];

  // Keywords that indicate legitimate travel/mini sizes (NOT decants)
  const travelKeywords = [
    'travel',
    'travel size',
    'travel-size',
    'travelsize',
    'mini',
    'miniatura',
    'miniature',
    'bolsillo',
    'pocket',
    'purse',
    'set',
    'coffret',
    'discovery',
    'discovery set',
    'coleccion',
    'colección',
    'edicion',
    'edición',
    'limited edition',
    'special edition',
    'gift set',
    'regalo',
  ];

  // Check for legitimate travel/set indicators first (these override decant detection)
  for (const keyword of travelKeywords) {
    if (fullName.includes(keyword)) {
      return false; // It's a legitimate travel/mini/set, not a decant
    }
  }

  // Check for decant keywords in name
  for (const keyword of decantKeywords) {
    if (fullName.includes(keyword)) {
      // If explicit decant keyword found, it's a decant
      // Exception: if it's a known legitimate size (>30ml), might be mislabeled
      if (sizeMl > 30) {
        continue; // Might be a full bottle with weird name, skip this keyword
      }
      return true;
    }
  }

  // Check product URLs for decant indicators (if available in price entries)
  for (const price of perfume.prices) {
    const url = normalizeText(price.productUrl || '');
    for (const keyword of decantKeywords) {
      if (url.includes(keyword)) {
        if (sizeMl > 30) continue;
        return true;
      }
    }
  }

  // Size-based heuristic: very small sizes (≤10ml) without explicit travel/set keywords
  // This catches cases where the name doesn't say "decant" but it's clearly a fraction
  if (sizeMl > 0 && sizeMl <= 10) {
    // Only flag as decant if there's no legitimate travel/mini indicator
    // and it's not a known mini-size from major brands (they usually say "travel" or "mini")
    return true;
  }

  return false;
}

/**
 * Format price with currency symbol
 */
export function formatPrice(price: number, currency: Currency = 'ARS', locale = 'es-AR'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(price);
}

/**
 * Format price per ml
 */
export function formatPricePerMl(pricePerMl: number, currency: Currency = 'ARS', locale = 'es-AR'): string {
  return `${formatPrice(pricePerMl, currency, locale)}/ml`;
}

/**
 * Get store by ID
 */
export function getStoreById(storeId: string): Store | undefined {
  return sampleStores.find(s => s.id === storeId);
}

/**
 * Get trust level label in Spanish
 */
export function getTrustLevelLabel(trustLevel: Store['trustLevel']): string {
  const labels: Record<Store['trustLevel'], string> = {
    trusted: 'De confianza',
    verified: 'Verificada',
    unverified: 'No verificada',
    blocked: 'Bloqueada',
  };
  return labels[trustLevel];
}

/**
 * Get trust level color class
 */
export function getTrustLevelColor(trustLevel: Store['trustLevel']): string {
  const colors: Record<Store['trustLevel'], string> = {
    trusted: 'trust-trusted',
    verified: 'trust-verified',
    unverified: 'trust-unverified',
    blocked: 'trust-blocked',
  };
  return colors[trustLevel];
}

/**
 * Get trust level icon (SVG string)
 */
export function getTrustIcon(trustLevel: Store['trustLevel']): string {
  const icons: Record<Store['trustLevel'], string> = {
    trusted: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
    verified: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>',
    unverified: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    blocked: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>',
  };
  return icons[trustLevel] || icons.unverified;
}

/**
 * Get availability label in Spanish
 */
export function getAvailabilityLabel(availability: PriceEntry['availability']): string {
  const labels: Record<PriceEntry['availability'], string> = {
    in_stock: 'En stock',
    out_of_stock: 'Agotado',
    limited: 'Pocas unidades',
    pre_order: 'Reserva',
    discontinued: 'Descatalogado',
  };
  return labels[availability];
}

/**
 * Get availability color class
 */
export function getAvailabilityColor(availability: PriceEntry['availability']): string {
  const colors: Record<PriceEntry['availability'], string> = {
    in_stock: 'avail-in-stock',
    out_of_stock: 'avail-out-of-stock',
    limited: 'avail-limited',
    pre_order: 'avail-pre-order',
    discontinued: 'avail-discontinued',
  };
  return colors[availability];
}

/**
 * Get concentration label
 */
export function getConcentrationLabel(concentration: string): string {
  return concentration; // Already readable
}

/**
 * Get gender label in Spanish
 */
export function getGenderLabel(gender: string): string {
  const labels: Record<string, string> = {
    Men: 'Hombre',
    Women: 'Mujer',
    Unisex: 'Unisex',
  };
  return labels[gender] || gender;
}

/**
 * Filter perfumes based on criteria
 */
export function filterPerfumes(
  perfumes: PerfumeWithPrices[],
  filters: PerfumeFilters,
  stores: Store[],
  userPrefs: UserPreferences
): PerfumeWithPrices[] {
  return perfumes.filter(perfume => {
    // Query search (brand + name)
    if (filters.query) {
      const query = filters.query.toLowerCase();
      const searchText = `${perfume.brand} ${perfume.name}`.toLowerCase();
      if (!searchText.includes(query)) return false;
    }

    // Brand filter
    if (filters.brand && perfume.brand !== filters.brand) return false;

    // Concentration filter
    if (filters.concentration?.length && perfume.concentration && !filters.concentration.includes(perfume.concentration)) return false;

    // Size range filter
    if (filters.sizeRange) {
      if (perfume.sizeMl < filters.sizeRange.min || perfume.sizeMl > filters.sizeRange.max) return false;
    }

    // Gender filter
    if (filters.gender?.length && perfume.gender && !filters.gender.includes(perfume.gender)) return false;

    // Trusted stores only
    if (filters.trustedOnly ?? userPrefs.defaultFilters.trustedOnly) {
      const trustedStoreIds = userPrefs.trustedStoreIds.length > 0
        ? userPrefs.trustedStoreIds
        : stores.filter(s => s.trustLevel === 'trusted' || s.trustLevel === 'verified').map(s => s.id);

      const hasTrustedPrice = perfume.prices.some(p =>
        trustedStoreIds.includes(p.storeId) &&
        (p.availability === 'in_stock' || p.availability === 'limited')
      );
      if (!hasTrustedPrice) return false;
    }

    // In stock only
    if (filters.inStockOnly ?? userPrefs.defaultFilters.inStockOnly) {
      const hasInStock = perfume.prices.some(p =>
        p.availability === 'in_stock' || p.availability === 'limited'
      );
      if (!hasInStock) return false;
    }

    // Price range filter (using best price)
    if (filters.priceRange && perfume.bestPrice) {
      if (perfume.bestPrice.price < filters.priceRange.min || perfume.bestPrice.price > filters.priceRange.max) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Sort perfumes based on criteria
 */
export function sortPerfumes(
  perfumes: PerfumeWithPrices[],
  sortBy: PerfumeFilters['sortBy'] = 'price',
  sortOrder: PerfumeFilters['sortOrder'] = 'asc'
): PerfumeWithPrices[] {
  const multiplier = sortOrder === 'asc' ? 1 : -1;

  return [...perfumes].sort((a, b) => {
    let comparison = 0;

    switch (sortBy) {
      case 'name':
        comparison = a.name.localeCompare(b.name);
        break;
      case 'brand':
        comparison = a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name);
        break;
      case 'price':
        const priceA = a.bestPrice?.price ?? Infinity;
        const priceB = b.bestPrice?.price ?? Infinity;
        comparison = priceA - priceB;
        break;
      case 'pricePerMl':
        const ppmA = a.bestPrice?.pricePerMl ?? Infinity;
        const ppmB = b.bestPrice?.pricePerMl ?? Infinity;
        comparison = ppmA - ppmB;
        break;
      case 'updatedAt':
        const dateA = new Date(a.updatedAt).getTime();
        const dateB = new Date(b.updatedAt).getTime();
        comparison = dateA - dateB;
        break;
      default:
        comparison = 0;
    }

    return comparison * multiplier;
  });
}

/**
 * Get unique brands from perfumes
 */
export function getUniqueBrands(perfumes: PerfumeWithPrices[]): string[] {
  return [...new Set(perfumes.map(p => p.brand))].sort();
}

/**
 * Get unique concentrations from perfumes
 */
export function getUniqueConcentrations(perfumes: PerfumeWithPrices[]): string[] {
  const concentrations = perfumes
    .map(p => p.concentration)
    .filter((c): c is Concentration => typeof c === 'string' && c.length > 0);
  return [...new Set(concentrations)].sort();
}

/**
 * Get unique sizes from perfumes
 */
export function getUniqueSizes(perfumes: PerfumeWithPrices[]): number[] {
  return [...new Set(perfumes.map(p => p.sizeMl))].sort((a, b) => a - b);
}

/**
 * Get price range (min/max) from perfumes
 */
export function getPriceRange(perfumes: PerfumeWithPrices[]): { min: number; max: number } {
  const prices = perfumes
    .flatMap(p => p.prices.filter(pr => pr.availability === 'in_stock' || pr.availability === 'limited'))
    .map(p => p.price);

  if (prices.length === 0) return { min: 0, max: 0 };

  return {
    min: Math.floor(Math.min(...prices)),
    max: Math.ceil(Math.max(...prices)),
  };
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Generate unique ID
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Format date for display
 */
export function formatDate(dateString: string, locale = 'es-ES'): string {
  return new Date(dateString).toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Format relative time (e.g., "hace 2 días")
 */
export function formatRelativeTime(dateString: string, locale = 'es-ES'): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMinutes = Math.floor(diffMs / (1000 * 60));

  if (diffDays > 0) {
    return diffDays === 1 ? 'hace 1 día' : `hace ${diffDays} días`;
  }
  if (diffHours > 0) {
    return diffHours === 1 ? 'hace 1 hora' : `hace ${diffHours} horas`;
  }
  if (diffMinutes > 0) {
    return diffMinutes === 1 ? 'hace 1 minuto' : `hace ${diffMinutes} minutos`;
  }
  return 'justo ahora';
}

/**
 * Format domain for display: remove protocol, www., and trailing slashes
 * e.g., "https://www.perfumeriasrouge.com/" -> "perfumeriasrouge.com"
 */
export function formatDisplayDomain(url: string): string {
  return url
    .replace(/^https?:\/\//, '') // Remove http:// or https://
    .replace(/^www\./, '') // Remove www.
    .replace(/\/+$/, ''); // Remove trailing slashes
}

/**
 * Load user preferences from localStorage, merging with defaults to ensure all fields exist
 */
export function loadUserPreferences(defaultPrefs?: UserPreferences): UserPreferences | null {
  try {
    const stored = localStorage.getItem('perfume-tracker-prefs');
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    // Merge with defaults to ensure new fields (like visibleStoreIds) are present
    if (defaultPrefs) {
      return { ...defaultPrefs, ...parsed };
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Save user preferences to localStorage
 */
export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem('perfume-tracker-prefs', JSON.stringify(prefs));
  } catch (e) {
    console.warn('Failed to save preferences:', e);
  }
}

/**
 * Toggle store trust level in user preferences
 */
export function toggleStoreTrust(prefs: UserPreferences, storeId: string): UserPreferences {
  const trusted = prefs.trustedStoreIds.includes(storeId);
  return {
    ...prefs,
    trustedStoreIds: trusted
      ? prefs.trustedStoreIds.filter(id => id !== storeId)
      : [...prefs.trustedStoreIds, storeId],
  };
}

/**
 * Toggle store as preferred
 */
export function toggleStorePreferred(prefs: UserPreferences, storeId: string): UserPreferences {
  const preferred = prefs.preferredStoreIds.includes(storeId);
  return {
    ...prefs,
    preferredStoreIds: preferred
      ? prefs.preferredStoreIds.filter(id => id !== storeId)
      : [...prefs.preferredStoreIds, storeId],
  };
}

/**
 * Toggle store visibility in results
 */
export function toggleStoreVisible(prefs: UserPreferences, storeId: string): UserPreferences {
  const visible = prefs.visibleStoreIds.includes(storeId);
  return {
    ...prefs,
    visibleStoreIds: visible
      ? prefs.visibleStoreIds.filter(id => id !== storeId)
      : [...prefs.visibleStoreIds, storeId],
  };
}