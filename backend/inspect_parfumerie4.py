from bs4 import BeautifulSoup
import json

with open('parfumerie_test.html', 'r', encoding='utf-8') as f:
    html = f.read()

soup = BeautifulSoup(html, 'html.parser')

# Check products-grid .product-item - full structure of first product
products = soup.select('.products-grid .product-item')
p = products[0]
print('=== FULL HTML OF FIRST PRODUCT ===')
print(str(p)[:3000])
print('\n...TRUNCATED...')

# Look for product name in alt text of image
img = p.select_one('img.product-image-photo')
if img:
    print('\nImage alt:', img.get('alt'))
    print('Image title:', img.get('title'))

# Check for strong, h3, h4, etc inside product
for tag in ['strong', 'h3', 'h4', 'h5', '.product-name', '.product-title']:
    els = p.select(tag)
    for el in els:
        print(f'\n{tag}: {el.get_text(strip=True)[:200]}')