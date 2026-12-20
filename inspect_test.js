async function test() {
  console.log('=== TESTING BAGLIORE ===');
  const resB = await fetch('https://www.bagliore.com.ar/search?q=sauvage', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
  });
  const htmlB = await resB.text();
  console.log('Bagliore HTML length:', htmlB.length);

  // Check how products are structured
  const jsonLdMatches = [...htmlB.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  console.log('JSON-LD scripts count:', jsonLdMatches.length);

  // Check discount price containers
  const discountContainers = [...htmlB.matchAll(/<div[^>]*class="[^"]*js-payment-discount-price-product-container[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)];
  console.log('Discount containers count:', discountContainers.length);
  discountContainers.forEach((m, i) => {
    console.log(`Discount container ${i} index ${m.index}:`, m[0].replace(/\s+/g, ' ').slice(0, 200));
  });

  // Find product containers or cards in HTML
  // In Tiendanube, product items in list usually have class "js-item-product", "item-product", "js-product-container", "product-item", or form "js-product-container"
  const cardRegex = /<(?:div|form|article)[^>]*class="[^"]*(?:js-item-product|item-product|js-product-container|product-item|grid-item|item)[^"]*"[^>]*>/gi;
  const cards = [...htmlB.matchAll(cardRegex)];
  console.log('Cards count:', cards.length);

  // Let's see what classes appear in the HTML near product links or prices
  const prodLinks = [...htmlB.matchAll(/href="(https:\/\/www\.bagliore\.com\.ar\/productos\/[^"]+)"/gi)];
  console.log('Product links count:', prodLinks.length);
  prodLinks.slice(0, 5).forEach((m, i) => {
    console.log(`Link ${i}: ${m[1]} at index ${m.index}`);
    // Print 300 chars around link
    const start = Math.max(0, m.index - 200);
    const end = Math.min(htmlB.length, m.index + 500);
    console.log(`HTML around link ${i}:\n`, htmlB.slice(start, end).replace(/\s+/g, ' '));
  });

  console.log('\n=== TESTING OASIS ===');
  const resO = await fetch('https://esenciasoasis.com/search?q=sauvage', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
  });
  const htmlO = await resO.text();
  console.log('Oasis HTML length:', htmlO.length);
  const oProdLinks = [...htmlO.matchAll(/href="(https:\/\/esenciasoasis\.com\/productos\/[^"]+)"/gi)];
  console.log('Oasis Product links count:', oProdLinks.length);
  oProdLinks.slice(0, 5).forEach((m, i) => {
    console.log(`Oasis Link ${i}: ${m[1]} at index ${m.index}`);
    const start = Math.max(0, m.index - 200);
    const end = Math.min(htmlO.length, m.index + 500);
    console.log(`HTML around Oasis link ${i}:\n`, htmlO.slice(start, end).replace(/\s+/g, ' '));
  });
}

test().catch(console.error);
