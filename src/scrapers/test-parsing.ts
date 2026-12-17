/**
 * Standalone parsing test for Bagliore scraper
 *
 * This file demonstrates the JSON-LD parsing logic without network calls.
 * Run with: npx tsx src/scrapers/test-parsing.ts
 */

import { extractJsonLdProducts, parseJsonLdProduct, parseProductName, normalizeProduct, normalizeConcentration, normalizeGender } from './bagliore';

// ============================================
// TEST DATA: Sample JSON-LD from Bagliore/Tiendanube
// ============================================

const sampleJsonLd = `
<script type="application/ld+json">
{
  "@context": "http://schema.org",
  "@type": "Product",
  "@id": "https://bagliore.com.ar/productos/dior-sauvage-edp-100ml",
  "sku": "DIOR-SAUVAGE-EDP-100",
  "name": "Dior Sauvage EDP 100ml",
  "brand": {
    "@type": "Brand",
    "name": "Dior"
  },
  "description": "Sauvage Eau de Parfum es una fragancia fresca y amaderada...",
  "image": "https://acdn-us.mitiendanube.com/stores/001/123/456/products/dior-sauvage-edp-100ml.webp",
  "weight": "0.4 kg",
  "offers": {
    "@type": "Offer",
    "priceCurrency": "ARS",
    "price": 156750.00,
    "availability": "http://schema.org/InStock",
    "inventoryLevel": {
      "@type": "QuantitativeValue",
      "value": 15
    },
    "seller": {
      "@type": "Organization",
      "name": "Bagliore"
    }
  }
}
</script>
`;

const sampleJsonLdMultiple = `
<script type="application/ld+json">
{"@context":"http://schema.org","@type":"Product","@id":"https://bagliore.com.ar/productos/lattafa-asad-5ml","sku":"LATTAFA-ASAD-5ML","name":"Lattafa Asad 5ml (decant)","brand":{"@type":"Brand","name":"Lattafa"},"image":"https://acdn-us.mitiendanube.com/stores/001/123/456/products/lattafa-asad-5ml.webp","offers":{"@type":"Offer","priceCurrency":"ARS","price":8500,"availability":"http://schema.org/InStock","inventoryLevel":{"@type":"QuantitativeValue","value":50},"seller":{"@type":"Organization","name":"Bagliore"}}}
{"@context":"http://schema.org","@type":"Product","@id":"https://bagliore.com.ar/productos/ysl-libre-edp-50ml","sku":"YSL-LIBRE-EDP-50","name":"YSL Libre EDP 50ml Mujer","brand":{"@type":"Brand","name":"Yves Saint Laurent"},"image":"https://acdn-us.mitiendanube.com/stores/001/123/456/products/ysl-libre-edp-50ml.webp","offers":{"@type":"Offer","priceCurrency":"ARS","price":95000,"availability":"http://schema.org/OutOfStock","inventoryLevel":{"@type":"QuantitativeValue","value":0},"seller":{"@type":"Organization","name":"Bagliore"}}}
</script>
`;

const sampleHtmlWithJsonLd = `
<!DOCTYPE html>
<html>
<head><title>Bagliore - Perfumes</title></head>
<body>
  <div class="products-grid">
    ${sampleJsonLd}
    ${sampleJsonLdMultiple}
  </div>
</body>
</html>
`;

// ============================================
// TEST FUNCTIONS
// ============================================

function testExtractJsonLd(): void {
  console.log('\n🧪 TEST: extractJsonLdProducts');
  console.log('─'.repeat(50));

  const products = extractJsonLdProducts(sampleHtmlWithJsonLd);
  console.log(`Found ${products.length} products:`);

  for (const p of products) {
    console.log(`  • ${p.name} (${p.sku}) - ${p.brand?.name || 'Unknown'} - ${p.offers?.price} ${p.offers?.priceCurrency}`);
  }

  if (products.length === 3) {
    console.log('✅ PASS: Correctly extracted 3 products');
  } else {
    console.log('❌ FAIL: Expected 3 products');
  }
}

function testParseProductName(): void {
  console.log('\n🧪 TEST: parseProductName');
  console.log('─'.repeat(50));

  const testCases = [
    { input: 'Dior Sauvage EDP 100ml', expected: { sizeMl: 100, concentration: 'EDP', name: 'Sauvage' } },
    { input: 'Lattafa Asad 5ml (decant)', expected: { sizeMl: 5, concentration: undefined, name: 'Asad' } },
    { input: 'YSL Libre EDP 50ml Mujer', expected: { sizeMl: 50, concentration: 'EDP', gender: 'Women', name: 'Libre' } },
    { input: 'Creed Aventus EDP 100ml Hombre', expected: { sizeMl: 100, concentration: 'EDP', gender: 'Men', name: 'Aventus' } },
    { input: 'MFK Baccarat Rouge 540 Extrait 70ml Unisex', expected: { sizeMl: 70, concentration: 'Extrait', gender: 'Unisex', name: 'Baccarat Rouge 540' } },
    { input: 'Dior Sauvage EDT 60ml', expected: { sizeMl: 60, concentration: 'EDT', name: 'Sauvage' } },
    { input: 'Perfume Sin Tamaño Ni Concentración', expected: { sizeMl: undefined, concentration: undefined, name: 'Perfume Sin Tamaño Ni Concentración' } },
  ];

  let passed = 0;
  for (const tc of testCases) {
    const result = parseProductName(tc.input);
    const ok =
      result.sizeMl === tc.expected.sizeMl &&
      result.concentration === tc.expected.concentration &&
      (tc.expected.gender ? result.gender === tc.expected.gender : true) &&
      result.cleanName.includes(tc.expected.name);

    console.log(`${ok ? '✅' : '❌'} "${tc.input}"`);
    if (!ok) {
      console.log(`   Expected: ${JSON.stringify(tc.expected)}`);
      console.log(`   Got:      ${JSON.stringify({ sizeMl: result.sizeMl, concentration: result.concentration, gender: result.gender, cleanName: result.cleanName })}`);
    } else {
      passed++;
    }
  }
  console.log(`\n${passed}/${testCases.length} tests passed`);
}

function testNormalizeConcentration(): void {
  console.log('\n🧪 TEST: normalizeConcentration');
  console.log('─'.repeat(50));

  const cases = [
    { input: 'EDP', expected: 'EDP' },
    { input: 'EdP', expected: 'EDP' },
    { input: 'Eau de Parfum', expected: 'EDP' },
    { input: 'EDT', expected: 'EDT' },
    { input: 'Eau de Toilette', expected: 'EDT' },
    { input: 'Parfum', expected: 'Parfum' },
    { input: 'Extrait', expected: 'Extrait' },
    { input: 'EDC', expected: 'EDC' },
    { input: 'Aftershave', expected: 'Aftershave' },
    { input: 'Unknown', expected: 'UNKNOWN' }, // falls back to uppercase
  ];

  for (const c of cases) {
    const result = normalizeConcentration(c.input);
    const ok = result === c.expected;
    console.log(`${ok ? '✅' : '❌'} "${c.input}" -> "${result}" ${ok ? '' : `(expected "${c.expected}")`}`);
  }
}

function testNormalizeGender(): void {
  console.log('\n🧪 TEST: normalizeGender');
  console.log('─'.repeat(50));

  const cases = [
    { input: 'Mujer', expected: 'Women' },
    { input: 'Women', expected: 'Women' },
    { input: 'Femenino', expected: 'Women' },
    { input: 'Hombre', expected: 'Men' },
    { input: 'Men', expected: 'Men' },
    { input: 'Masculino', expected: 'Men' },
    { input: 'Unisex', expected: 'Unisex' },
    { input: 'Mixto', expected: 'Unisex' },
    { input: 'Unknown', expected: 'Unisex' }, // default
  ];

  for (const c of cases) {
    const result = normalizeGender(c.input);
    const ok = result === c.expected;
    console.log(`${ok ? '✅' : '❌'} "${c.input}" -> "${result}" ${ok ? '' : `(expected "${c.expected}")`}`);
  }
}

function testFullNormalization(): void {
  console.log('\n🧪 TEST: Full normalization (parseJsonLdProduct + normalizeProduct)');
  console.log('─'.repeat(50));

  const products = extractJsonLdProducts(sampleHtmlWithJsonLd);

  for (const jsonLd of products) {
    const raw = parseJsonLdProduct(jsonLd, 'https://bagliore.com.ar');
    if (!raw) {
      console.log('❌ Failed to parse JSON-LD');
      continue;
    }

    const normalized = normalizeProduct(raw, 'bagliore-ar');

    console.log(`\n📦 ${normalized.perfume.brand} ${normalized.perfume.name}`);
    console.log(`   Concentration: ${normalized.perfume.concentration}`);
    console.log(`   Size: ${normalized.perfume.sizeMl}ml`);
    console.log(`   Gender: ${normalized.perfume.gender}`);
    console.log(`   Price: ${normalized.priceEntry.price} ${normalized.priceEntry.currency}`);
    console.log(`   Availability: ${normalized.priceEntry.availability}`);
    console.log(`   URL: ${normalized.priceEntry.productUrl}`);
    console.log(`   Price/ml: ${normalized.priceEntry.pricePerMl?.toFixed(2) || 'N/A'}`);
    console.log(`   Perfume ID: ${normalized.perfume.id}`);
    console.log(`   PriceEntry ID: ${normalized.priceEntry.id}`);
  }

  console.log('\n✅ Full normalization test complete');
}

// ============================================
// RUN ALL TESTS
// ============================================

console.log('╔═════════════════════════════════════════════════════════════╗');
console.log('║       BAGLIORE SCRAPER - PARSING LOGIC TESTS               ║');
console.log('╚═════════════════════════════════════════════════════════════╝');

testExtractJsonLd();
testParseProductName();
testNormalizeConcentration();
testNormalizeGender();
testFullNormalization();

console.log('\n╔═════════════════════════════════════════════════════════════╗');
console.log('║                    ALL TESTS COMPLETE                       ║');
console.log('╚═════════════════════════════════════════════════════════════╝');