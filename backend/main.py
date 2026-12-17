"""
Parfumerie Live Search API - Python Backend
Uses curl_cffi to bypass 403 blocks from Vercel IPs.
Optionally uses ScraperAPI when SCRAPER_API_KEY is set.
Run locally: uvicorn main:app --reload --port 8000
"""

import json
import os
import re
import time
from dataclasses import dataclass, asdict
from typing import Optional

from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from curl_cffi import requests
from bs4 import BeautifulSoup

# ============================================
# SCRAPERAPI CONFIGURATION
# ============================================
SCRAPER_API_KEY = os.getenv("SCRAPER_API_KEY")
SCRAPER_API_URL = "https://api.scraperapi.com"

# In-memory cache with 3-hour TTL (3 * 60 * 60 = 10800 seconds)
CACHE_TTL_SECONDS = 10800
_search_cache: dict[str, tuple[list[SearchResult], Optional[str], float]] = {}

app = FastAPI(title="Perfume Radar - Live Search API")

# CORS for local frontend dev
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================
# DATA MODELS
# ============================================

@dataclass
class SearchResult:
    name: str
    brand: str
    price: float
    ml: int
    storeId: str
    storeName: str
    inStock: bool
    image: Optional[str]
    url: str

@dataclass
class SearchResponse:
    success: bool
    query: str
    results: list
    totalFound: int
    durationMs: int
    storesQueried: list
    storesSucceeded: list
    storesFailed: list
    errors: dict

# ============================================
# CONSTANTS
# ============================================

PARFUMERIE_SEARCH_URL = "https://www.parfumerie.com.ar/catalogsearch/result/?q={query}"
DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
    "Referer": "https://www.parfumerie.com.ar/",
}

AVAILABILITY_MAP = {
    "http://schema.org/InStock": True,
    "https://schema.org/InStock": True,
    "InStock": True,
    "http://schema.org/OutOfStock": False,
    "https://schema.org/OutOfStock": False,
    "OutOfStock": False,
    "http://schema.org/LimitedAvailability": True,
    "https://schema.org/LimitedAvailability": True,
    "LimitedAvailability": True,
}

# ============================================
# HELPERS
# ============================================

def extract_json_ld_products(html: str) -> list:
    """Extract Product JSON-LD from HTML."""
    products = []
    soup = BeautifulSoup(html, "html.parser")
    scripts = soup.find_all("script", type="application/ld+json")

    for script in scripts:
        try:
            data = json.loads(script.string or "{}")
        except json.JSONDecodeError:
            continue

        # Handle @graph array (common in schema.org)
        items = []
        if isinstance(data, list):
            items = data
        elif isinstance(data, dict):
            if data.get("@type") == "Product":
                items = [data]
            elif "@graph" in data and isinstance(data["@graph"], list):
                items = data["@graph"]
            else:
                continue
        else:
            continue

        for item in items:
            if isinstance(item, dict) and item.get("@type") == "Product":
                products.append(item)

    return products


def parse_json_ld_product(json_ld: dict, base_url: str) -> Optional[SearchResult]:
    """Parse a single JSON-LD Product into SearchResult."""
    try:
        # Name
        name = json_ld.get("name", "").strip()
        if not name:
            return None

        # Brand
        brand = ""
        brand_data = json_ld.get("brand")
        if isinstance(brand_data, str):
            brand = brand_data
        elif isinstance(brand_data, dict):
            brand = brand_data.get("name", "")

        # Offer
        offer = json_ld.get("offers", {})
        if isinstance(offer, list):
            offer = offer[0] if offer else {}

        price = 0
        if "price" in offer:
            price = float(offer["price"])

        # Availability
        availability_url = offer.get("availability", "")
        in_stock = AVAILABILITY_MAP.get(availability_url, True)

        # Image
        image = None
        img = json_ld.get("image")
        if isinstance(img, list) and img:
            image = img[0]
        elif isinstance(img, str):
            image = img

        # URL
        product_url = json_ld.get("mainEntityOfPage", {}).get("@id") or json_ld.get("@id") or base_url
        if product_url and not product_url.startswith("http"):
            from urllib.parse import urljoin
            product_url = urljoin(base_url, product_url)

        # Extract ml from name
        ml = 0
        ml_match = re.search(r"(\d+(?:[.,]\d+)?)\s*ml", name, re.IGNORECASE)
        if ml_match:
            ml = int(float(ml_match.group(1).replace(",", ".")))

        return SearchResult(
            name=name,
            brand=brand or "Unknown",
            price=price,
            ml=ml,
            storeId="parfumerie",
            storeName="Parfumerie",
            inStock=in_stock,
            image=image,
            url=product_url,
        )
    except Exception:
        return None


def parse_magento_html(html: str, base_url: str) -> list[SearchResult]:
    """Fallback: Parse Magento 2 product grid HTML (Parfumerie-specific)."""
    results = []
    soup = BeautifulSoup(html, "html.parser")

    # Parfumerie product items in .products-grid
    items = soup.select(".products-grid .product-item")

    for item in items:
        try:
            # Product URL & Name from the photo link
            photo_link = item.select_one("a.product-item-photo")
            if not photo_link:
                continue

            product_url = photo_link.get("href", "")
            if product_url and not product_url.startswith("http"):
                from urllib.parse import urljoin
                product_url = urljoin(base_url, product_url)

            # Name from image alt or link title
            img_elem = item.select_one("img.product-image-photo")
            name = ""
            if img_elem:
                name = img_elem.get("alt", "").strip() or img_elem.get("title", "").strip()
            if not name and photo_link:
                name = photo_link.get("title", "").strip()
            if not name:
                continue

            # Brand from <strong> tag (usually first strong in product item)
            brand = "Unknown"
            strong_el = item.select_one("strong")
            if strong_el:
                brand_text = strong_el.get_text(strip=True)
                if brand_text and brand_text.lower() != name.lower()[:len(brand_text)].lower():
                    brand = brand_text

            # Price from data-price-amount or .price-box .price
            price = 0
            price_elem = item.select_one('[data-price-amount]')
            if price_elem:
                price = float(price_elem.get("data-price-amount", 0))
            else:
                price_box = item.select_one(".price-box .price")
                if price_box:
                    price_text = price_box.get_text(strip=True)
                    # Extract numeric value from "$ 296.000"
                    price_match = re.search(r"[\d.,]+", price_text.replace(".", "").replace(",", "."))
                    if price_match:
                        price = float(price_match.group())

            # Image
            image = None
            if img_elem:
                image = img_elem.get("src") or img_elem.get("data-src")

            # Availability
            in_stock = "out-of-stock" not in item.get("class", []) and "unavailable" not in item.get_text().lower()

            # Extract ml from name
            ml = 0
            ml_match = re.search(r"(\d+(?:[.,]\d+)?)\s*ml", name, re.IGNORECASE)
            if ml_match:
                ml = int(float(ml_match.group(1).replace(",", ".")))

            results.append(SearchResult(
                name=name,
                brand=brand,
                price=price,
                ml=ml,
                storeId="parfumerie",
                storeName="Parfumerie",
                inStock=in_stock,
                image=image,
                url=product_url,
            ))
        except Exception as e:
            print(f"Error parsing product: {e}")
            continue

    return results


def scrape_parfumerie(query: str) -> tuple[list[SearchResult], Optional[str]]:
    """Scrape Parfumerie search results with optional ScraperAPI and in-memory cache."""
    # Check cache first
    cache_key = query.lower().strip()
    now = time.time()
    if cache_key in _search_cache:
        cached_results, cached_error, cached_time = _search_cache[cache_key]
        if now - cached_time < CACHE_TTL_SECONDS:
            print(f"[Cache HIT] query='{query}'")
            return cached_results, cached_error
        else:
            # Expired, remove from cache
            del _search_cache[cache_key]

    url = PARFUMERIE_SEARCH_URL.format(query=query)
    error = None
    html = ""

    try:
        if SCRAPER_API_KEY:
            # Use ScraperAPI
            print(f"[ScraperAPI] GET query='{query}'")
            response = requests.get(
                SCRAPER_API_URL,
                params={
                    "api_key": SCRAPER_API_KEY,
                    "url": url,
                },
                timeout=60,
            )
            print(f"[ScraperAPI] status={response.status_code} html_len={len(response.text)}")
        else:
            # Use curl_cffi with Chrome impersonation
            print(f"[curl_cffi] GET query='{query}'")
            response = requests.get(
                url,
                headers=DEFAULT_HEADERS,
                impersonate="chrome",
                timeout=10,
            )
            print(f"[curl_cffi] status={response.status_code} html_len={len(response.text)}")

        if response.status_code != 200:
            error = f"HTTP {response.status_code}"
            return [], error

        html = response.text

        # Try JSON-LD first
        json_ld_products = extract_json_ld_products(html)
        results = []

        for jld in json_ld_products:
            parsed = parse_json_ld_product(jld, url)
            if parsed:
                results.append(parsed)

        # If no JSON-LD results, fallback to HTML parsing
        if not results:
            results = parse_magento_html(html, url)

        # Cache only successful results (len > 0)
        if results:
            _search_cache[cache_key] = (results, error, now)
        return results, error

    except Exception as e:
        error = str(e)
        return [], error


# ============================================
# ENDPOINTS
# ============================================

@app.get("/")
async def healthcheck():
    return {"status": "ok", "service": "perfume-radar-backend"}


@app.get("/search")
async def search(q: str = Query(..., min_length=2, description="Search query")):
    start_time = time.time()
    query = q.strip()

    errors = {}
    stores_succeeded = []
    stores_failed = []

    # Scrape Parfumerie
    results, error = scrape_parfumerie(query)
    if results:
        stores_succeeded.append("parfumerie")
    else:
        stores_failed.append("parfumerie")
        errors["parfumerie"] = error or "No results found"

    duration_ms = int((time.time() - start_time) * 1000)

    response = SearchResponse(
        success=len(results) > 0,
        query=query,
        results=[asdict(r) for r in results],
        totalFound=len(results),
        durationMs=duration_ms,
        storesQueried=["parfumerie"],
        storesSucceeded=stores_succeeded,
        storesFailed=stores_failed,
        errors=errors,
    )

    return asdict(response)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)