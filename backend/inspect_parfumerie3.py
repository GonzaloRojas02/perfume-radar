from bs4 import BeautifulSoup
import json

with open('parfumerie_test.html', 'r', encoding='utf-8') as f:
    html = f.read()

soup = BeautifulSoup(html, 'html.parser')

# Check products-grid .product-item for name
products = soup.select('.products-grid .product-item')
print('Products in grid:', len(products))

for i, p in enumerate(products[:7]):
    print(f'\n--- Product {i} ---')

    # Try various name selectors
    for sel in ['.product-item-name a', '.product.name a', 'h2 a', '.product-item-link', 'a.product-item-link']:
        name_el = p.select_one(sel)
        if name_el:
            print(f'  Name ({sel}):', name_el.get_text(strip=True))
            print(f'  URL:', name_el.get('href'))
            break
    else:
        # Print all links in the product
        links = p.select('a')
        for l in links:
            print(f'  Link: {l.get_text(strip=True)[:80]} -> {l.get("href")}')

    # Price
    price_el = p.select_one('.price-box .price')
    if price_el:
        print('  Price:', price_el.get_text(strip=True))

    # Image
    img_el = p.select_one('img.product-image-photo')
    if img_el:
        print('  Image:', img_el.get('src') or img_el.get('data-src'))

    # Brand - check in product
    brand_el = p.select_one('.product-brand, [data-brand]')
    if brand_el:
        print('  Brand:', brand_el.get_text(strip=True))
    else:
        # Try to get from name
        pass

# Also check if name is in a data attribute
for i, p in enumerate(products[:3]):
    print(f'\n--- Product {i} data attrs ---')
    for attr in p.attrs:
        if 'name' in attr.lower() or 'brand' in attr.lower():
            print(f'  {attr}: {p[attr]}')