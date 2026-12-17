/**
 * Sample data for the perfume price tracker
 * This is fictional but realistic data for development and testing
 */

import type {
  Store,
  Perfume,
  PriceEntry,
  PerfumeWithPrices,
  UserPreferences,
  Currency,
  TrustLevel,
  Availability,
  Concentration,
  Gender,
} from '../types';

// ============================================
// STORES (3 stores with different trust levels)
// ============================================

export const sampleStores: Store[] = [
  {
    id: 'sephora-es',
    name: 'Sephora España',
    baseUrl: 'https://www.sephora.es',
    trustLevel: 'trusted',
    isActive: true,
    country: 'ES',
    currency: 'EUR',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'douglas-es',
    name: 'Douglas Perfumerías',
    baseUrl: 'https://www.douglas.es',
    trustLevel: 'trusted',
    isActive: true,
    country: 'ES',
    currency: 'EUR',
    createdAt: '2024-01-20T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'primor-es',
    name: 'Primor',
    baseUrl: 'https://www.primor.eu',
    trustLevel: 'verified',
    isActive: true,
    country: 'ES',
    currency: 'EUR',
    createdAt: '2024-02-01T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'notino-es',
    name: 'Notino España',
    baseUrl: 'https://www.notino.es',
    trustLevel: 'verified',
    isActive: true,
    country: 'ES',
    currency: 'EUR',
    createdAt: '2024-02-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'amazon-es',
    name: 'Amazon España',
    baseUrl: 'https://www.amazon.es',
    trustLevel: 'unverified',
    isActive: true,
    country: 'ES',
    currency: 'EUR',
    createdAt: '2024-03-01T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
];

// ============================================
// PERFUMES (4 perfumes with different characteristics)
// ============================================

export const samplePerfumes: Perfume[] = [
  {
    id: 'sauvage-edp-60',
    brand: 'Dior',
    name: 'Sauvage',
    concentration: 'EDP',
    sizeMl: 60,
    gender: 'Men',
    family: 'Aromatic Fougère',
    notes: {
      top: ['Bergamot', 'Pepper', 'Elemi'],
      heart: ['Lavender', 'Geranium', 'Sichuan Pepper'],
      base: ['Ambroxan', 'Cedar', 'Labdanum'],
    },
    launchYear: 2018,
    perfumer: 'François Demachy',
    imageUrl: 'https://example.com/images/sauvage-edp-60.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'sauvage-edp-100',
    brand: 'Dior',
    name: 'Sauvage',
    concentration: 'EDP',
    sizeMl: 100,
    gender: 'Men',
    family: 'Aromatic Fougère',
    notes: {
      top: ['Bergamot', 'Pepper', 'Elemi'],
      heart: ['Lavender', 'Geranium', 'Sichuan Pepper'],
      base: ['Ambroxan', 'Cedar', 'Labdanum'],
    },
    launchYear: 2018,
    perfumer: 'François Demachy',
    imageUrl: 'https://example.com/images/sauvage-edp-100.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'sauvage-edt-100',
    brand: 'Dior',
    name: 'Sauvage',
    concentration: 'EDT',
    sizeMl: 100,
    gender: 'Men',
    family: 'Aromatic Fougère',
    notes: {
      top: ['Bergamot', 'Pepper', 'Elemi'],
      heart: ['Lavender', 'Geranium', 'Sichuan Pepper'],
      base: ['Ambroxan', 'Cedar', 'Labdanum'],
    },
    launchYear: 2015,
    perfumer: 'François Demachy',
    imageUrl: 'https://example.com/images/sauvage-edt-100.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'libre-edp-50',
    brand: 'Yves Saint Laurent',
    name: 'Libre',
    concentration: 'EDP',
    sizeMl: 50,
    gender: 'Women',
    family: 'Fougère Floral',
    notes: {
      top: ['Mandarin Orange', 'Lavender', 'Black Currant'],
      heart: ['Jasmine', 'Orange Blossom', 'Lavender'],
      base: ['Vanilla', 'Cedar', 'Ambergris'],
    },
    launchYear: 2019,
    perfumer: 'Anne Flipo & Carlos Benaim',
    imageUrl: 'https://example.com/images/libre-edp-50.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'libre-edp-90',
    brand: 'Yves Saint Laurent',
    name: 'Libre',
    concentration: 'EDP',
    sizeMl: 90,
    gender: 'Women',
    family: 'Fougère Floral',
    notes: {
      top: ['Mandarin Orange', 'Lavender', 'Black Currant'],
      heart: ['Jasmine', 'Orange Blossom', 'Lavender'],
      base: ['Vanilla', 'Cedar', 'Ambergris'],
    },
    launchYear: 2019,
    perfumer: 'Anne Flipo & Carlos Benaim',
    imageUrl: 'https://example.com/images/libre-edp-90.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'aventus-edp-50',
    brand: 'Creed',
    name: 'Aventus',
    concentration: 'EDP',
    sizeMl: 50,
    gender: 'Men',
    family: 'Chypre Fruity',
    notes: {
      top: ['Pineapple', 'Bergamot', 'Black Currant', 'Apple'],
      heart: ['Birch', 'Patchouli', 'Jasmine', 'Rose'],
      base: ['Oakmoss', 'Ambergris', 'Vanilla', 'Musk'],
    },
    launchYear: 2010,
    perfumer: 'Olivier Creed & Erwin Creed',
    imageUrl: 'https://example.com/images/aventus-edp-50.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'aventus-edp-100',
    brand: 'Creed',
    name: 'Aventus',
    concentration: 'EDP',
    sizeMl: 100,
    gender: 'Men',
    family: 'Chypre Fruity',
    notes: {
      top: ['Pineapple', 'Bergamot', 'Black Currant', 'Apple'],
      heart: ['Birch', 'Patchouli', 'Jasmine', 'Rose'],
      base: ['Oakmoss', 'Ambergris', 'Vanilla', 'Musk'],
    },
    launchYear: 2010,
    perfumer: 'Olivier Creed & Erwin Creed',
    imageUrl: 'https://example.com/images/aventus-edp-100.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'baccarat-rouge-540-edp-70',
    brand: 'Maison Francis Kurkdjian',
    name: 'Baccarat Rouge 540',
    concentration: 'EDP',
    sizeMl: 70,
    gender: 'Unisex',
    family: 'Amber Floral',
    notes: {
      top: ['Saffron', 'Jasmine'],
      heart: ['Amberwood', 'Ambergris'],
      base: ['Fir Resin', 'Cedar'],
    },
    launchYear: 2015,
    perfumer: 'Francis Kurkdjian',
    imageUrl: 'https://example.com/images/baccarat-rouge-540-70.jpg',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
];

// ============================================
// PRICE ENTRIES (realistic prices per store per perfume)
// Prices in EUR, recorded at different dates to show history
// ============================================

const now = new Date('2024-12-10T10:00:00Z');
const day = 24 * 60 * 60 * 1000;

function makePriceEntry(
  id: string,
  perfumeId: string,
  storeId: string,
  price: number,
  currency: Currency = 'EUR',
  availability: Availability = 'in_stock',
  isPromotion = false,
  originalPrice?: number,
  daysAgo = 0
): PriceEntry {
  const recordedAt = new Date(now.getTime() - daysAgo * day).toISOString();
  return {
    id,
    perfumeId,
    storeId,
    price,
    currency,
    productUrl: `${getStoreBaseUrl(storeId)}/product/${perfumeId}`,
    availability,
    isPromotion,
    originalPrice,
    recordedAt,
    pricePerMl: price / getPerfumeSize(perfumeId),
  };
}

function getStoreBaseUrl(storeId: string): string {
  const store = sampleStores.find(s => s.id === storeId);
  return store?.baseUrl || '';
}

function getPerfumeSize(perfumeId: string): number {
  const perfume = samplePerfumes.find(p => p.id === perfumeId);
  return perfume?.sizeMl || 1;
}

export const samplePriceEntries: PriceEntry[] = [
  // Dior Sauvage EDP 60ml
  makePriceEntry('p1', 'sauvage-edp-60', 'sephora-es', 98.95, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p2', 'sauvage-edp-60', 'douglas-es', 94.99, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p3', 'sauvage-edp-60', 'primor-es', 89.90, 'EUR', 'in_stock', true, 102.00, 0),
  makePriceEntry('p4', 'sauvage-edp-60', 'notino-es', 87.50, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p5', 'sauvage-edp-60', 'amazon-es', 95.00, 'EUR', 'in_stock', false, undefined, 0),
  // Historical prices for Sauvage EDP 60ml
  makePriceEntry('p6', 'sauvage-edp-60', 'sephora-es', 102.00, 'EUR', 'in_stock', false, undefined, 30),
  makePriceEntry('p7', 'sauvage-edp-60', 'douglas-es', 99.99, 'EUR', 'in_stock', false, undefined, 30),
  makePriceEntry('p8', 'sauvage-edp-60', 'primor-es', 95.00, 'EUR', 'in_stock', false, undefined, 30),

  // Dior Sauvage EDP 100ml
  makePriceEntry('p9', 'sauvage-edp-100', 'sephora-es', 142.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p10', 'sauvage-edp-100', 'douglas-es', 138.50, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p11', 'sauvage-edp-100', 'primor-es', 129.90, 'EUR', 'in_stock', true, 145.00, 0),
  makePriceEntry('p12', 'sauvage-edp-100', 'notino-es', 125.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p13', 'sauvage-edp-100', 'amazon-es', 135.00, 'EUR', 'limited', false, undefined, 0),
  // Historical
  makePriceEntry('p14', 'sauvage-edp-100', 'sephora-es', 148.00, 'EUR', 'in_stock', false, undefined, 45),
  makePriceEntry('p15', 'sauvage-edp-100', 'douglas-es', 144.00, 'EUR', 'in_stock', false, undefined, 45),

  // Dior Sauvage EDT 100ml
  makePriceEntry('p16', 'sauvage-edt-100', 'sephora-es', 112.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p17', 'sauvage-edt-100', 'douglas-es', 108.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p18', 'sauvage-edt-100', 'primor-es', 99.90, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p19', 'sauvage-edt-100', 'notino-es', 95.00, 'EUR', 'in_stock', true, 108.00, 0),
  makePriceEntry('p20', 'sauvage-edt-100', 'amazon-es', 105.00, 'EUR', 'in_stock', false, undefined, 0),

  // YSL Libre EDP 50ml
  makePriceEntry('p21', 'libre-edp-50', 'sephora-es', 108.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p22', 'libre-edp-50', 'douglas-es', 105.00, 'EUR', 'in_stock', true, 118.00, 0),
  makePriceEntry('p23', 'libre-edp-50', 'primor-es', 99.90, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p24', 'libre-edp-50', 'notino-es', 94.50, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p25', 'libre-edp-50', 'amazon-es', 102.00, 'EUR', 'out_of_stock', false, undefined, 0),

  // YSL Libre EDP 90ml
  makePriceEntry('p26', 'libre-edp-90', 'sephora-es', 155.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p27', 'libre-edp-90', 'douglas-es', 149.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p28', 'libre-edp-90', 'primor-es', 139.90, 'EUR', 'in_stock', true, 155.00, 0),
  makePriceEntry('p29', 'libre-edp-90', 'notino-es', 135.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p30', 'libre-edp-90', 'amazon-es', 145.00, 'EUR', 'in_stock', false, undefined, 0),

  // Creed Aventus EDP 50ml
  makePriceEntry('p31', 'aventus-edp-50', 'sephora-es', 285.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p32', 'aventus-edp-50', 'douglas-es', 279.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p33', 'aventus-edp-50', 'notino-es', 265.00, 'EUR', 'in_stock', false, undefined, 0),
  // Primor and Amazon don't carry Creed
  makePriceEntry('p34', 'aventus-edp-50', 'sephora-es', 295.00, 'EUR', 'in_stock', false, undefined, 60),
  makePriceEntry('p35', 'aventus-edp-50', 'douglas-es', 289.00, 'EUR', 'in_stock', false, undefined, 60),

  // Creed Aventus EDP 100ml
  makePriceEntry('p36', 'aventus-edp-100', 'sephora-es', 435.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p37', 'aventus-edp-100', 'douglas-es', 425.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p38', 'aventus-edp-100', 'notino-es', 399.00, 'EUR', 'in_stock', true, 445.00, 0),
  makePriceEntry('p39', 'aventus-edp-100', 'sephora-es', 455.00, 'EUR', 'in_stock', false, undefined, 60),
  makePriceEntry('p40', 'aventus-edp-100', 'douglas-es', 445.00, 'EUR', 'in_stock', false, undefined, 60),

  // MFK Baccarat Rouge 540 EDP 70ml
  makePriceEntry('p41', 'baccarat-rouge-540-edp-70', 'sephora-es', 235.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p42', 'baccarat-rouge-540-edp-70', 'douglas-es', 229.00, 'EUR', 'in_stock', false, undefined, 0),
  makePriceEntry('p43', 'baccarat-rouge-540-edp-70', 'notino-es', 215.00, 'EUR', 'in_stock', true, 235.00, 0),
  makePriceEntry('p44', 'baccarat-rouge-540-edp-70', 'sephora-es', 245.00, 'EUR', 'in_stock', false, undefined, 90),
];

// ============================================
// COMPUTED: Perfumes with prices aggregated
// ============================================

export function getPerfumesWithPrices(): PerfumeWithPrices[] {
  return samplePerfumes.map(perfume => {
    const prices = samplePriceEntries
      .filter(p => p.perfumeId === perfume.id)
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());

    // Current prices (most recent per store)
    const currentPrices = new Map<string, PriceEntry>();
    for (const price of prices) {
      if (!currentPrices.has(price.storeId)) {
        currentPrices.set(price.storeId, price);
      }
    }

    const currentPriceList = Array.from(currentPrices.values());
    const inStockPrices = currentPriceList.filter(p => p.availability === 'in_stock' || p.availability === 'limited');

    // Best price from trusted stores
    const trustedStoreIds = sampleStores
      .filter(s => s.trustLevel === 'trusted' || s.trustLevel === 'verified')
      .map(s => s.id);

    const trustedPrices = inStockPrices.filter(p => trustedStoreIds.includes(p.storeId));
    const bestPrice = trustedPrices.length > 0
      ? trustedPrices.reduce((min, p) => p.price < min.price ? p : min)
      : inStockPrices.reduce((min, p) => p.price < min.price ? p : inStockPrices[0]);

    // Stats
    const allPrices = currentPriceList.map(p => p.price);
    const stats = {
      minPrice: Math.min(...allPrices),
      maxPrice: Math.max(...allPrices),
      avgPrice: allPrices.reduce((a, b) => a + b, 0) / allPrices.length,
      storeCount: inStockPrices.length,
      trustedStoreCount: trustedPrices.length,
      currency: 'EUR' as Currency,
    };

    return {
      ...perfume,
      prices: currentPriceList,
      bestPrice,
      stats,
    };
  });
}

// ============================================
// USER PREFERENCES (default)
// ============================================

export const defaultUserPreferences: UserPreferences = {
  baseCurrency: 'EUR',
  trustedStoreIds: ['sephora-es', 'douglas-es'],
  preferredStoreIds: ['sephora-es'],
  theme: 'system',
  pageSize: 20,
  defaultFilters: {
    trustedOnly: true,
    inStockOnly: true,
    sortBy: 'price',
    sortOrder: 'asc',
  },
};

// ============================================
// EXPORT ALL DATA
// ============================================

export const sampleData = {
  stores: sampleStores,
  perfumes: samplePerfumes,
  priceEntries: samplePriceEntries,
  userPreferences: defaultUserPreferences,
  perfumesWithPrices: getPerfumesWithPrices(),
};