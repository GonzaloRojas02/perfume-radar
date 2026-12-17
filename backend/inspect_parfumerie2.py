from bs4 import BeautifulSoup
import json

with open('parfumerie_test.html', 'r', encoding='utf-8') as f:
    html = f.read()

soup = BeautifulSoup(html, 'html.parser')

# Get product items with data-product-id
products = soup.select('[data-product-id]')
print('Products with data-product-id:', len(products))

for i, p in enumerate(products[:7]):
    print(f'\n--- Product {i} ---')
    print('data-product-id:', p.get('data-product-id'))

    # Name
    name_el = p.select_one('.product-item-name a, .product.name a, h2 a, [data-product-name]')
    if name_el:
        print('Name:', name_el.get_text(strip=True))
        print('URL:', name_el.get('href'))

    # Price
    price_el = p.select_one('.price-box .price, .price-wrapper .price, [data-price-amount]')
    if price_el:
        print('Price:', price_el.get_text(strip=True))
        if price_el.has_attr('data-price-amount'):
            print('Price amount:', price_el['data-price-amount'])

    # Image
    img_el = p.select_one('img.product-image-photo, .product-image img, img[data-src]')
    if img_el:
        print('Image:', img_el.get('src') or img_el.get('data-src'))

    # Brand
    brand_el = p.select_one('.product-brand, [data-brand], .brand')
    if brand_el:
        print('Brand:', brand_el.get_text(strip=True))

    # Full HTML (truncated)
    # print(str(p)[:2000])

# Also check products-grid .product-item
print('\n\n=== .products-grid .product-item ===')
products2 = soup.select('.products-grid .product-item')
for i, p in enumerate(products2[:7]):
    print(f'\n--- Product {i} ---')
    print('Classes:', p.get('class'))

    name_el = p.select_one('.product-item-name a, .product.name a')
    if name_el:
        print('Name:', name_el.get_text(strip=True))
        print('URL:', name_el.get('href'))

    price_el = p.select_one('.price-box .price')
    if price_el:
        print('Price:', price_el.get_text(strip=True))

    img_el = p.select_one('img.product-image-photo')
    if img_el:
        print('Image:', img_el.get('src') or img_el.get('data-src'))