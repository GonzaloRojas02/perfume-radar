from bs4 import BeautifulSoup
import json

with open('parfumerie_test.html', 'r', encoding='utf-8') as f:
    html = f.read()

soup = BeautifulSoup(html, 'html.parser')

# Check for JSON-LD
scripts = soup.find_all('script', type='application/ld+json')
print('JSON-LD scripts:', len(scripts))
for i, s in enumerate(scripts):
    try:
        data = json.loads(s.string)
        print(f'Script {i}:', json.dumps(data)[:500])
    except:
        pass

# Look for product items
products = soup.select('.product-item-info, .product-item, .product-grid .item, li.item')
print('Product items found:', len(products))

# Check for other common selectors
for sel in ['.products-grid .product-item', '.product-list .product-item', '[data-product-id]', '.product-card', '.product.details']:
    items = soup.select(sel)
    if items:
        print(f'Selector "{sel}": {len(items)} items')

# Check for product names
names = soup.select('.product.name a, .product-item-name a, h2.product.name a')
print('Product name links:', len(names))
for n in names[:5]:
    print('  ', n.get_text(strip=True)[:80])

# Check for prices
prices = soup.select('.price-box .price, .product-price, [data-price-amount]')
print('Price elements:', len(prices))
for p in prices[:5]:
    print('  ', p.get_text(strip=True)[:80])

# Look at first product item structure
if products:
    print('\nFirst product HTML (truncated):')
    print(str(products[0])[:1000])