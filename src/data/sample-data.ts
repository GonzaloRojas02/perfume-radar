/**
 * Sample data for the perfume price tracker
 * Argentine stores with realistic pricing in ARS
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
// STORES (7 Argentine stores - all trusted)
// ============================================

export const sampleStores: Store[] = [
  {
    id: 'bagliore',
    name: 'Bagliore',
    baseUrl: 'https://www.bagliore.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'oasis-esencias',
    name: 'Oasis Esencias',
    baseUrl: 'https://www.oasisesencias.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-01-20T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'rouge',
    name: 'Rouge',
    baseUrl: 'https://www.rouge.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-02-01T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'parfumerie',
    name: 'Parfumerie',
    baseUrl: 'https://www.parfumerie.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-02-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'juleriaque',
    name: 'Juleriaque',
    baseUrl: 'https://www.juleriaque.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-03-01T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'pigmento',
    name: 'Pigmento',
    baseUrl: 'https://www.pigmento.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-03-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'lumia-concept',
    name: 'Lumia Concept',
    baseUrl: 'https://www.lumiaconcept.com.ar',
    trustLevel: 'trusted',
    isActive: true,
    country: 'AR',
    currency: 'ARS',
    createdAt: '2024-04-01T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
];

// ============================================
// PERFUMES (Popular fragrances available in Argentina)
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
    imageUrl: 'https://images.unsplash.com/photo-1541643600914-78b084683601?w=400&h=400&fit=crop',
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
    imageUrl: 'https://images.unsplash.com/photo-1541643600914-78b084683601?w=400&h=400&fit=crop',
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
    imageUrl: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=400&h=400&fit=crop',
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
    imageUrl: 'https://images.unsplash.com/photo-1594035910387-fea47794261f?w=400&h=400&fit=crop',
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
    imageUrl: 'https://images.unsplash.com/photo-1594035910387-fea47794261f?w=400&h=400&fit=crop',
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
    imageUrl: 'https://images.unsplash.com/photo-1523293182086-7651a899d37f?w=400&h=400&fit=crop',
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
    imageUrl: 'https://images.unsplash.com/photo-1523293182086-7651a899d37f?w=400&h=400&fit=crop',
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
    imageUrl: 'https://images.unsplash.com/photo-1588405748880-12d1d2a59d3d?w=400&h=400&fit=crop',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'bleu-chanel-edp-100',
    brand: 'Chanel',
    name: 'Bleu de Chanel',
    concentration: 'EDP',
    sizeMl: 100,
    gender: 'Men',
    family: 'Woody Aromatic',
    notes: {
      top: ['Lemon', 'Mint', 'Pink Pepper', 'Grapefruit'],
      heart: ['Ginger', 'Nutmeg', 'Jasmine', 'Iso E Super'],
      base: ['Sandalwood', 'Cedar', 'Vetiver', 'Patchouli', 'Labdanum', 'White Musk'],
    },
    launchYear: 2018,
    perfumer: 'Jacques Polge',
    imageUrl: 'https://images.unsplash.com/photo-1590736969955-71cc94901144?w=400&h=400&fit=crop',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
  {
    id: 'good-girl-edp-80',
    brand: 'Carolina Herrera',
    name: 'Good Girl',
    concentration: 'EDP',
    sizeMl: 80,
    gender: 'Women',
    family: 'Amber Floral',
    notes: {
      top: ['Almond', 'Coffee', 'Bergamot', 'Lemon'],
      heart: ['Tuberose', 'Jasmine Sambac', 'Orange Blossom', 'Orris'],
      base: ['Tonka Bean', 'Cacao', 'Vanilla', 'Praline', 'Sandalwood', 'Cashmere Wood'],
    },
    launchYear: 2016,
    perfumer: 'Louise Turner & Quentin Bisch',
    imageUrl: 'https://images.unsplash.com/photo-1563170351-be82bc888aa4?w=400&h=400&fit=crop',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-12-01T10:00:00Z',
  },
];

// ============================================
// PRICE ENTRIES (realistic prices in ARS per store per perfume)
// ============================================

const now = new Date('2024-12-10T10:00:00Z');
const day = 24 * 60 * 60 * 1000;

function makePriceEntry(
  id: string,
  perfumeId: string,
  storeId: string,
  price: number,
  currency: Currency = 'ARS',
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

// Price ranges in ARS (approximate conversion from USD/EUR at ~1000 ARS per USD)
// Typical Argentine perfume prices range from ~$80,000 to $300,000+ ARS

export const samplePriceEntries: PriceEntry[] = [
  // Dior Sauvage EDP 60ml (~$85-110 USD = ~$85,000-110,000 ARS)
  makePriceEntry('p1', 'sauvage-edp-60', 'bagliore', 98000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p2', 'sauvage-edp-60', 'oasis-esencias', 94000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p3', 'sauvage-edp-60', 'rouge', 89900, 'ARS', 'in_stock', true, 102000, 0),
  makePriceEntry('p4', 'sauvage-edp-60', 'parfumerie', 87500, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p5', 'sauvage-edp-60', 'juleriaque', 95000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p6', 'sauvage-edp-60', 'pigmento', 92000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p7', 'sauvage-edp-60', 'lumia-concept', 96500, 'ARS', 'in_stock', false, undefined, 0),
  // Historical prices for Sauvage EDP 60ml
  makePriceEntry('p8', 'sauvage-edp-60', 'bagliore', 102000, 'ARS', 'in_stock', false, undefined, 30),
  makePriceEntry('p9', 'sauvage-edp-60', 'oasis-esencias', 99900, 'ARS', 'in_stock', false, undefined, 30),
  makePriceEntry('p10', 'sauvage-edp-60', 'rouge', 95000, 'ARS', 'in_stock', false, undefined, 30),

  // Dior Sauvage EDP 100ml (~$125-155 USD = ~$125,000-155,000 ARS)
  makePriceEntry('p11', 'sauvage-edp-100', 'bagliore', 142000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p12', 'sauvage-edp-100', 'oasis-esencias', 138500, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p13', 'sauvage-edp-100', 'rouge', 129900, 'ARS', 'in_stock', true, 145000, 0),
  makePriceEntry('p14', 'sauvage-edp-100', 'parfumerie', 125000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p15', 'sauvage-edp-100', 'juleriaque', 135000, 'ARS', 'limited', false, undefined, 0),
  makePriceEntry('p16', 'sauvage-edp-100', 'pigmento', 132000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p17', 'sauvage-edp-100', 'lumia-concept', 140000, 'ARS', 'in_stock', false, undefined, 0),
  // Historical
  makePriceEntry('p18', 'sauvage-edp-100', 'bagliore', 148000, 'ARS', 'in_stock', false, undefined, 45),
  makePriceEntry('p19', 'sauvage-edp-100', 'oasis-esencias', 144000, 'ARS', 'in_stock', false, undefined, 45),

  // Dior Sauvage EDT 100ml (~$100-120 USD = ~$100,000-120,000 ARS)
  makePriceEntry('p20', 'sauvage-edt-100', 'bagliore', 112000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p21', 'sauvage-edt-100', 'oasis-esencias', 108000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p22', 'sauvage-edt-100', 'rouge', 99900, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p23', 'sauvage-edt-100', 'parfumerie', 95000, 'ARS', 'in_stock', true, 108000, 0),
  makePriceEntry('p24', 'sauvage-edt-100', 'juleriaque', 105000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p25', 'sauvage-edt-100', 'pigmento', 102000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p26', 'sauvage-edt-100', 'lumia-concept', 107000, 'ARS', 'in_stock', false, undefined, 0),

  // YSL Libre EDP 50ml (~$100-120 USD = ~$100,000-120,000 ARS)
  makePriceEntry('p27', 'libre-edp-50', 'bagliore', 108000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p28', 'libre-edp-50', 'oasis-esencias', 105000, 'ARS', 'in_stock', true, 118000, 0),
  makePriceEntry('p29', 'libre-edp-50', 'rouge', 99900, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p30', 'libre-edp-50', 'parfumerie', 94500, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p31', 'libre-edp-50', 'juleriaque', 102000, 'ARS', 'out_of_stock', false, undefined, 0),
  makePriceEntry('p32', 'libre-edp-50', 'pigmento', 100000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p33', 'libre-edp-50', 'lumia-concept', 106000, 'ARS', 'in_stock', false, undefined, 0),

  // YSL Libre EDP 90ml (~$140-165 USD = ~$140,000-165,000 ARS)
  makePriceEntry('p34', 'libre-edp-90', 'bagliore', 155000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p35', 'libre-edp-90', 'oasis-esencias', 149000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p36', 'libre-edp-90', 'rouge', 139900, 'ARS', 'in_stock', true, 155000, 0),
  makePriceEntry('p37', 'libre-edp-90', 'parfumerie', 135000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p38', 'libre-edp-90', 'juleriaque', 145000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p39', 'libre-edp-90', 'pigmento', 142000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p40', 'libre-edp-90', 'lumia-concept', 150000, 'ARS', 'in_stock', false, undefined, 0),

  // Creed Aventus EDP 50ml (~$260-295 USD = ~$260,000-295,000 ARS)
  makePriceEntry('p41', 'aventus-edp-50', 'bagliore', 285000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p42', 'aventus-edp-50', 'oasis-esencias', 279000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p43', 'aventus-edp-50', 'rouge', 265000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p44', 'aventus-edp-50', 'parfumerie', 272000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p45', 'aventus-edp-50', 'juleriaque', 280000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p46', 'aventus-edp-50', 'pigmento', 269000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p47', 'aventus-edp-50', 'lumia-concept', 277000, 'ARS', 'in_stock', false, undefined, 0),
  // Historical
  makePriceEntry('p48', 'aventus-edp-50', 'bagliore', 295000, 'ARS', 'in_stock', false, undefined, 60),
  makePriceEntry('p49', 'aventus-edp-50', 'oasis-esencias', 289000, 'ARS', 'in_stock', false, undefined, 60),

  // Creed Aventus EDP 100ml (~$395-455 USD = ~$395,000-455,000 ARS)
  makePriceEntry('p50', 'aventus-edp-100', 'bagliore', 435000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p51', 'aventus-edp-100', 'oasis-esencias', 425000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p52', 'aventus-edp-100', 'rouge', 399000, 'ARS', 'in_stock', true, 445000, 0),
  makePriceEntry('p53', 'aventus-edp-100', 'parfumerie', 415000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p54', 'aventus-edp-100', 'juleriaque', 430000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p55', 'aventus-edp-100', 'pigmento', 408000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p56', 'aventus-edp-100', 'lumia-concept', 422000, 'ARS', 'in_stock', false, undefined, 0),
  // Historical
  makePriceEntry('p57', 'aventus-edp-100', 'bagliore', 455000, 'ARS', 'in_stock', false, undefined, 60),
  makePriceEntry('p58', 'aventus-edp-100', 'oasis-esencias', 445000, 'ARS', 'in_stock', false, undefined, 60),

  // MFK Baccarat Rouge 540 EDP 70ml (~$215-245 USD = ~$215,000-245,000 ARS)
  makePriceEntry('p59', 'baccarat-rouge-540-edp-70', 'bagliore', 235000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p60', 'baccarat-rouge-540-edp-70', 'oasis-esencias', 229000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p61', 'baccarat-rouge-540-edp-70', 'rouge', 215000, 'ARS', 'in_stock', true, 235000, 0),
  makePriceEntry('p62', 'baccarat-rouge-540-edp-70', 'parfumerie', 222000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p63', 'baccarat-rouge-540-edp-70', 'juleriaque', 228000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p64', 'baccarat-rouge-540-edp-70', 'pigmento', 219000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p65', 'baccarat-rouge-540-edp-70', 'lumia-concept', 226000, 'ARS', 'in_stock', false, undefined, 0),
  // Historical
  makePriceEntry('p66', 'baccarat-rouge-540-edp-70', 'bagliore', 245000, 'ARS', 'in_stock', false, undefined, 90),

  // Chanel Bleu de Chanel EDP 100ml (~$135-160 USD = ~$135,000-160,000 ARS)
  makePriceEntry('p67', 'bleu-chanel-edp-100', 'bagliore', 148000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p68', 'bleu-chanel-edp-100', 'oasis-esencias', 142000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p69', 'bleu-chanel-edp-100', 'rouge', 135000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p70', 'bleu-chanel-edp-100', 'parfumerie', 138000, 'ARS', 'in_stock', true, 152000, 0),
  makePriceEntry('p71', 'bleu-chanel-edp-100', 'juleriaque', 145000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p72', 'bleu-chanel-edp-100', 'pigmento', 139000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p73', 'bleu-chanel-edp-100', 'lumia-concept', 144000, 'ARS', 'in_stock', false, undefined, 0),

  // Carolina Herrera Good Girl EDP 80ml (~$115-140 USD = ~$115,000-140,000 ARS)
  makePriceEntry('p74', 'good-girl-edp-80', 'bagliore', 128000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p75', 'good-girl-edp-80', 'oasis-esencias', 122000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p76', 'good-girl-edp-80', 'rouge', 115000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p77', 'good-girl-edp-80', 'parfumerie', 118000, 'ARS', 'in_stock', true, 132000, 0),
  makePriceEntry('p78', 'good-girl-edp-80', 'juleriaque', 125000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p79', 'good-girl-edp-80', 'pigmento', 119000, 'ARS', 'in_stock', false, undefined, 0),
  makePriceEntry('p80', 'good-girl-edp-80', 'lumia-concept', 124000, 'ARS', 'in_stock', false, undefined, 0),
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
      currency: 'ARS' as Currency,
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
  baseCurrency: 'ARS',
  trustedStoreIds: ['bagliore', 'oasis-esencias', 'rouge', 'parfumerie', 'juleriaque', 'pigmento', 'lumia-concept'],
  preferredStoreIds: ['bagliore'],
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