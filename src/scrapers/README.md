# Bagliore Scraper Documentation

## Overview

This module provides a modular, production-ready scraper for **Bagliore** (https://bagliore.com.ar), an Argentine perfume store running on the **Tiendanube** platform.

### Key Features

- ✅ **No JavaScript rendering required** - Uses server-rendered HTML with JSON-LD structured data
- ✅ **Robust parsing** - Extracts products from schema.org/Product JSON-LD
- ✅ **Pagination support** - Handles `?page=N` pagination automatically
- ✅ **Error handling** - Graceful degradation for missing selectors, out-of-stock products
- ✅ **Type-safe** - Full TypeScript types matching the project schema
- ✅ **Modular design** - Implements `IStoreScraper` interface for easy extension
- ✅ **CLI testable** - Run from terminal with `npm run scrape:bagliore`

---

## Installation

```bash
# Install dependencies (includes tsx for running TypeScript directly)
npm install
```

---

## Quick Start

### 1. Health Check
Verify the store is reachable:
```bash
npm run scrape:bagliore:health
```

### 2. List Available Scrapers
```bash
npm run scrape:list
```

### 3. Scrape All Products (limited to 3 pages for testing)
```bash
npm run scrape:bagliore -- --max-pages 3
```

### 4. Scrape Single Product
```bash
npx tsx src/scrapers/cli.ts bagliore-ar --url https://bagliore.com.ar/productos/dior-sauvage-edp-100ml
```

### 5. Run Parsing Tests (no network required)
```bash
npm run test:scrapers
```

### 6. Full Integration (scrape + merge with app data)
```bash
# Save to JSON file
npm run scrape:integrate -- --max-pages 3 --output ./data/bagliore.json

# Or merge into localStorage (for browser app)
npm run scrape:integrate -- --max-pages 3 --localstorage
```

---

## CLI Options

### `cli.ts` (Low-level scraper CLI)
```bash
npx tsx src/scrapers/cli.ts <store-id> [options]

Options:
  --url, -u <url>       Scrape a single product URL
  --health, -h          Run health check only
  --max-pages <n>       Limit pagination (default: 50)
  --verbose, -v         Show detailed error output
  --output, -o <file>   Save results to JSON file (not yet implemented)
  --list, -l            List all available scrapers
```

### `integration.ts` (High-level app integration)
```bash
npx tsx src/scrapers/integration.ts [options]

Options:
  --max-pages <n>       Limit pages to scrape (default: 3)
  --output <file>       Save merged data to JSON file
  --localstorage        Merge into browser localStorage
```

---

## Architecture

### File Structure
```
src/scrapers/
├── index.ts          # Registry & exports
├── types.ts          # Shared types (ScraperConfig, ScraperResult, etc.)
├── bagliore.ts       # Bagliore-specific implementation
├── cli.ts            # Standalone CLI runner
├── test-parsing.ts   # Unit tests for parsing logic (no network)
├── integration.ts    # App data integration example
└── README.md         # This file
```

### Core Interfaces

```typescript
// All scrapers implement this interface
interface IStoreScraper {
  readonly storeId: string;
  readonly config: ScraperConfig;
  scrapeAll(): Promise<ScraperResult>;
  scrapeProduct(url: string): Promise<ScraperResult<NormalizedProduct>>;
  healthCheck(): Promise<boolean>;
}

// Normalized output matching project schema
interface NormalizedProduct {
  perfume: Omit<Perfume, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
  priceEntry: Omit<PriceEntry, 'id' | 'recordedAt'> & { recordedAt?: string };
}
```

---

## Data Extraction Details

### Source: JSON-LD Structured Data

Bagliore (Tiendanube) embeds **schema.org/Product** JSON-LD in each page:

```json
{
  "@context": "http://schema.org",
  "@type": "Product",
  "@id": "https://bagliore.com.ar/productos/dior-sauvage-edp-100ml",
  "sku": "DIOR-SAUVAGE-EDP-100",
  "name": "Dior Sauvage EDP 100ml",
  "brand": { "@type": "Brand", "name": "Dior" },
  "image": "https://acdn-us.mitiendanube.com/.../dior-sauvage-edp-100ml.webp",
  "offers": {
    "@type": "Offer",
    "priceCurrency": "ARS",
    "price": 156750.00,
    "availability": "http://schema.org/InStock",
    "inventoryLevel": { "@type": "QuantitativeValue", "value": 15 },
    "seller": { "@type": "Organization", "name": "Bagliore" }
  }
}
```

### Parsed Fields

| Field | Source | Notes |
|-------|--------|-------|
| `brand` | `brand.name` | From JSON-LD |
| `name` | `name` (cleaned) | Size, concentration, gender removed |
| `sizeMl` | Regex from name | `100ml`, `50 ml`, `5ml` |
| `concentration` | Regex from name | EDP, EDT, Parfum, Extrait, etc. |
| `gender` | Regex from name | Mujer/Women, Hombre/Men, Unisex |
| `price` | `offers.price` | Numeric |
| `currency` | `offers.priceCurrency` | ARS |
| `availability` | `offers.availability` | Mapped to enum |
| `stockCount` | `offers.inventoryLevel.value` | When available |
| `productUrl` | `@id` or current page | Canonical URL |
| `imageUrl` | `image` | First image if array |
| `sku` | `sku` or `@id` | Store product ID |

### Name Parsing Examples

| Input | Brand | Name | Size | Concentration | Gender |
|-------|-------|------|------|---------------|--------|
| `Dior Sauvage EDP 100ml` | Dior | Sauvage | 100 | EDP | - |
| `Lattafa Asad 5ml (decant)` | Lattafa | Asad | 5 | - | - |
| `YSL Libre EDP 50ml Mujer` | YSL | Libre | 50 | EDP | Women |
| `Creed Aventus EDP 100ml Hombre` | Creed | Aventus | 100 | EDP | Men |
| `MFK Baccarat Rouge 540 Extrait 70ml Unisex` | MFK | Baccarat Rouge 540 | 70 | Extrait | Unisex |

---

## Error Handling

The scraper handles these scenarios gracefully:

| Scenario | Behavior |
|----------|----------|
| Network timeout/failed | Returns `NETWORK_ERROR`, continues with other pages |
| JSON-LD parse error | Logs warning, skips malformed block |
| Missing price/availability | Uses defaults, marks as `PARSE_ERROR` |
| Out of stock (`OutOfStock`) | Sets `availability: 'out_of_stock'`, `stockCount: 0` |
| Selector changes (HTML) | JSON-LD is stable; HTML selectors only used as fallback |
| Rate limiting | Built-in `rateLimitMs` (1000ms default) |
| Pagination end | Stops when page returns 0 products |

### Error Codes

```typescript
type ScraperErrorCode = 
  | 'NETWORK_ERROR'      // Fetch failed
  | 'PARSE_ERROR'        // JSON-LD or normalization failed
  | 'SELECTOR_CHANGED'   // HTML structure changed (fallback)
  | 'NO_PRODUCTS'        // Page has no products
  | 'RATE_LIMITED'       // 429 Too Many Requests
  | 'UNKNOWN';           // Unexpected error
```

---

## Adding New Stores

1. Create `src/scrapers/<store-slug>.ts` implementing `IStoreScraper`
2. Register in `src/scrapers/index.ts`:
   ```typescript
   export const scrapersRegistry = new Map([
     ['bagliore-ar', createBaglioreScraper],
     ['new-store', createNewStoreScraper],  // Add here
   ]);
   ```
3. Add npm scripts in `package.json`
4. Add store definition to `src/data/sample-data.ts` (or load dynamically)

---

## Integration with Main App

The scraper outputs `NormalizedProduct[]` which maps directly to your app's types:

```typescript
// In your app (e.g., App.ts or a data service)
import { createBaglioreScraper } from './scrapers';
import { mergeScrapedData } from './scrapers/integration';

const scraper = createBaglioreScraper();
const result = await scraper.scrapeAll();

if (result.success) {
  const { perfumes, prices } = mergeScrapedData(result, existingPerfumes, existingPrices);
  // Save to localStorage, IndexedDB, or send to backend
}
```

### LocalStorage Keys (for browser app)

- `perfume-tracker-perfumes` - `Perfume[]`
- `perfume-tracker-prices` - `PriceEntry[]`
- `perfume-tracker-last-scrape` - ISO timestamp

---

## Testing

### Unit Tests (No Network)
```bash
npm run test:scrapers
```
Tests:
- JSON-LD extraction from HTML
- Product name parsing (size, concentration, gender)
- Concentration normalization
- Gender normalization
- Full normalization pipeline

### Integration Test (With Network)
```bash
# Quick test (3 pages)
npm run scrape:integrate -- --max-pages 3 --output ./test-output.json

# Check output
cat ./test-output.json | head -100
```

---

## Troubleshooting

### "Cannot find module 'tsx'"
```bash
npm install
```

### "Scraper not found: bagliore-ar"
- Check `src/scrapers/index.ts` has the registration
- Run `npm run scrape:list` to see registered scrapers

### Health check fails
- Store may be down or blocking requests
- Check `https://bagliore.com.ar` in browser
- Verify no VPN/geo-blocking

### No products found
- Tiendanube may have changed JSON-LD structure
- Run with `--verbose` to see errors
- Check `test-parsing.ts` for parsing logic

### TypeScript errors
```bash
npx tsc --noEmit  # Check types
```

---

## License

Part of Perfume Price Tracker project.