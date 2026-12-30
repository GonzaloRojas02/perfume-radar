/**
 * Main Application - Perfume Price Tracker (Live Search Only)
 * Searches stores in real-time via Vercel Serverless Function + Python Backend
 */

import type { PerfumeWithPrices, Store, UserPreferences, Currency, Availability, Concentration, Gender, PriceEntry } from './types';
import { defaultUserPreferences } from './data/sample-data';
import { createPerfumeCard } from './components/PerfumeCard';
import { createFilterPanel } from './components/FilterPanel';
import { createStoreManager } from './components/StoreManager';
import { isDecantItem, isPerfumeOnly, loadUserPreferences, saveUserPreferences, toggleStoreTrust, toggleStorePreferred } from './utils/helpers';
import type { ProductVariant } from './types';

// ============================================
// ENVIRONMENT CONFIGURATION
// ============================================

/** Python backend URL for Parfumerie search (configured via VITE_PYTHON_API_URL env var) */
const PYTHON_API_URL = import.meta.env.VITE_PYTHON_API_URL || 'https://perfume-radar-api-xe9k.onrender.com';
/** Timeout for Python backend requests (reduced from 30s to 10s: Parfumerie/Render está devolviendo respuestas vacías tras ~18s y no debe bloquear el render cuando Vercel ya trae resultados) */
const PYTHON_API_TIMEOUT_MS = 10000;
/** Timeout for Vercel serverless search requests (evita que una función lenta bloquee al cliente 27s+) */
const VERCEL_API_TIMEOUT_MS = 10000;

// ============================================
// STATE
// ============================================

let stores: Store[] = [];
let userPrefs: UserPreferences = loadUserPreferences(defaultUserPreferences) || defaultUserPreferences;

// Current sort includes store-preference-based options (favorite_first, trusted_first)
let currentFilters: { sortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt' | 'favorite_first' | 'trusted_first'; sortOrder: 'asc' | 'desc' } = {
  sortBy: 'price',
  sortOrder: 'asc'
};

// Store last search results for re-sorting without re-fetching
let lastSearchResults: PerfumeWithPrices[] = [];
let lastSearchQuery = '';

// Decants filter state
let excludeDecants = false;

// New in-memory filters: Solo en stock / Solo con descuento / Rango de precio / ml
let soloEnStock = false;
let soloConDescuento = false;
let priceMin = '';
let priceMax = '';
let mlFilter: string | null = null; // New ml filter state (string from dropdown, e.g. "100")

// Race condition protection: incremental request ID + AbortController
let searchRequestId = 0;
let currentAbortController: AbortController | null = null;
let currentSearchQuery = '';

// Store manager reference for refresh
let storeManager: HTMLElement & { refresh: (prefs: UserPreferences) => void } | null = null;

// ============================================
// DOM ELEMENTS
// ============================================

const perfumeGrid = document.getElementById('perfume-grid')!;
const filterPanelContainer = document.getElementById('filter-panel-container')!;
const storeManagerContainer = document.getElementById('store-manager-container')!;
const mobileFilterToggle = document.getElementById('mobile-filter-toggle')!;
const mobileStoreToggle = document.getElementById('mobile-store-toggle')!;
const sidebarOverlay = document.getElementById('sidebar-overlay')!;
const resultsCount = document.getElementById('results-count')!;
const themeToggle = document.getElementById('theme-toggle')!;
const globalSearchInput = document.getElementById('global-search') as HTMLInputElement;

// Loading state element
const loadingOverlay = document.createElement('div');
loadingOverlay.className = 'loading-overlay';
loadingOverlay.innerHTML = `
  <div class="loading-spinner"></div>
  <p>Buscando en tiempo real...</p>
`;
document.body.appendChild(loadingOverlay);

// ============================================
// INITIALIZATION
// ============================================

async function init(): Promise<void> {
  // Apply saved theme
  applyTheme(userPrefs.theme);

  // Load stores for store manager
  await loadStores();

  // Create filter panel (simplified for live search only - search handled by global header)
  const filterPanel = createFilterPanel({
    onSortChange: handleSortChange,
    onDecantsToggle: handleDecantsToggle,
    onSoloEnStockToggle: handleSoloEnStockToggle,
    onSoloConDescuentoToggle: handleSoloConDescuentoToggle,
    onPriceRangeChange: handlePriceRangeChange,
    onClearFilters: handleClearFilters,
    onMlFilterChange: handleMlFilterChange,
    initialSortBy: currentFilters.sortBy,
    initialSortOrder: currentFilters.sortOrder,
    initialExcludeDecants: excludeDecants,
    userPrefs,
  });
  filterPanelContainer.appendChild(filterPanel);

  // Create store manager
  storeManager = createStoreManager({
    stores,
    userPrefs,
    onPrefsChange: handlePrefsChange,
    onVisibilityChange: () => {
      if (lastSearchQuery && lastSearchResults.length > 0) {
        applyFilterAndRender(lastSearchResults, lastSearchQuery);
      }
    },
  });
  storeManagerContainer.appendChild(storeManager);

  // Initial render - show welcome state
  showWelcomeState();

  // Event listeners
  setupEventListeners();
}

async function loadStores(): Promise<void> {
  try {
    const response = await fetch('/data/stores.json');
    if (response.ok) {
      const data = await response.json();
      stores = data.stores || [];
    }
  } catch (error) {
    console.error('Failed to load stores:', error);
    stores = [];
  }
}

function setupEventListeners(): void {
  // Helpers de estado y accesibilidad para ambos paneles.
  function openPanel(panel: HTMLElement, toggle: HTMLElement | null, bodyClass: string): void {
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
    document.body.classList.add(bodyClass);
    sidebarOverlay.classList.add('visible');
    sidebarOverlay.setAttribute('aria-hidden', 'false');
  }

  function closePanel(panel: HTMLElement, toggle: HTMLElement | null, bodyClass: string): void {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove(bodyClass);
    // Solo ocultar el overlay si ninguno de los dos paneles queda abierto.
    if (!filterPanelContainer.classList.contains('open') && !storeManagerContainer.classList.contains('open')) {
      sidebarOverlay.classList.remove('visible');
      sidebarOverlay.setAttribute('aria-hidden', 'true');
    }
  }

  function closeAllPanels(): void {
    closePanel(filterPanelContainer, mobileFilterToggle, 'filter-open');
    closePanel(storeManagerContainer, mobileStoreToggle, 'store-manager-open');
  }

  // Mobile filter toggle (header)
  mobileFilterToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (filterPanelContainer.classList.contains('open')) {
      closePanel(filterPanelContainer, mobileFilterToggle, 'filter-open');
    } else {
      openPanel(filterPanelContainer, mobileFilterToggle, 'filter-open');
    }
  });

  // Mobile filter toggle (barra de resultados, <= 640px)
  const mobileFiltersBtn = document.getElementById('mobile-filters-btn');
  mobileFiltersBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (filterPanelContainer.classList.contains('open')) {
      closePanel(filterPanelContainer, mobileFilterToggle, 'filter-open');
    } else {
      openPanel(filterPanelContainer, mobileFilterToggle, 'filter-open');
    }
  });

  // Mobile store manager toggle (header)
  mobileStoreToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (storeManagerContainer.classList.contains('open')) {
      closePanel(storeManagerContainer, mobileStoreToggle, 'store-manager-open');
    } else {
      openPanel(storeManagerContainer, mobileStoreToggle, 'store-manager-open');
    }
  });

  // Mobile store manager toggle (barra de resultados, <= 640px)
  const mobileStoresBtn = document.getElementById('mobile-stores-btn');
  mobileStoresBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (storeManagerContainer.classList.contains('open')) {
      closePanel(storeManagerContainer, mobileStoreToggle, 'store-manager-open');
    } else {
      openPanel(storeManagerContainer, mobileStoreToggle, 'store-manager-open');
    }
  });

  // Theme toggle
  themeToggle?.addEventListener('click', toggleTheme);

  // Botones de cerrar de los paneles (×)
  document.querySelectorAll('.panel-close-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllPanels();
    });
  });

  // Cerrar paneles con clic en el backdrop (fuera del panel)
  sidebarOverlay.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllPanels();
  });

  // Close mobile panels on outside click (document)
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (!filterPanelContainer.contains(target) && !mobileFilterToggle.contains(target) && !sidebarOverlay.contains(target)) {
      closePanel(filterPanelContainer, mobileFilterToggle, 'filter-open');
    }
    if (!storeManagerContainer.contains(target) && !mobileStoreToggle.contains(target) && !sidebarOverlay.contains(target)) {
      closePanel(storeManagerContainer, mobileStoreToggle, 'store-manager-open');
    }
  });

  // Global header search - Enter key triggers search
  globalSearchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const query = globalSearchInput.value.trim();
      if (query) {
        handleSearch(query);
      }
    }
  });

  // ml filter change from FilterPanel
  filterPanelContainer?.addEventListener('change', (e) => {
    const target = e.target as HTMLSelectElement;
    if (target && target.id === 'filter-ml') {
      mlFilter = target.value === '' ? null : target.value;
      if (lastSearchResults.length > 0) {
        applyFilterAndRender(lastSearchResults, lastSearchQuery);
      }
    }
  });

  // Optional: Debounced search on input (commented out to avoid double searches with Enter)
  // let searchDebounceTimer: ReturnType<typeof setTimeout>;
  // globalSearchInput?.addEventListener('input', () => {
  //   clearTimeout(searchDebounceTimer);
  //   searchDebounceTimer = setTimeout(() => {
  //     const query = globalSearchInput.value.trim();
  //     if (query) handleSearch(query);
  //   }, 300);
  // });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllPanels();
    }
    if (e.ctrlKey && e.key === 'f') {
      e.preventDefault();
      globalSearchInput?.focus();
    }
  });
}

// ============================================
// SEARCH HANDLERS
// ============================================

interface LiveSearchResult {
  name: string;
  brand: string;
  concentration?: string;
  sizeMl?: number;
  gender?: string;
  price: number;
  currency: string;
  availability?: 'in_stock' | 'out_of_stock' | 'limited' | 'pre_order' | 'discontinued';
  stockCount?: number;
  imageUrl?: string;
  image?: string;
  productUrl?: string;
  url?: string; // fallback field for APIs that return 'url' instead of 'productUrl'
  ml?: number;
  inStock?: boolean;
  storeId: string;
  storeName: string;
  isPromotion: boolean;
  originalPrice?: number;
  discount?: number;
  /** Optional transfer/contado price (e.g. Bagliore, Ocean Esencias TiendaNube stores) */
  transferPrice?: number;
  /** All available variants (ml/presentation) for this product */
  variants?: ProductVariant[];
  /** Currently selected variant ml (chosen by the API, usually the first) */
  selectedVariantMl?: number;
  query: string;
  searchedAt: string;
}

interface LiveSearchResponse {
  success: boolean;
  query: string;
  results: LiveSearchResult[];
  totalFound: number;
  durationMs: number;
  storeId?: string; // legacy single store
  storesQueried?: string[];
  storesSucceeded?: string[];
  storesFailed?: string[];
  errors?: string[] | Record<string, string>; // supports both array (legacy) and object (new)
}

async function handleSearch(query: string): Promise<void> {
  if (!query.trim()) {
    showWelcomeState();
    return;
  }

  const normalizedQuery = query.trim().toLowerCase();

  // Duplicate-request guard: si ya hay una búsqueda en curso con la misma consulta,
  // no lanzamos una segunda request (evita duplicados en DevTools y sobrescritura de resultados).
  if (currentAbortController && currentSearchQuery === normalizedQuery) {
    console.log(`[Search] Búsqueda duplicada ignorada para "${normalizedQuery}" (ya en curso)`);
    return;
  }

  // Increment request ID for race condition protection
  const thisRequestId = ++searchRequestId;

  // Abort any in-flight requests from previous searches
  if (currentAbortController) {
    currentAbortController.abort();
  }
  currentAbortController = new AbortController();
  const signal = currentAbortController.signal;
  currentSearchQuery = normalizedQuery;

  try {
    showLoading(true);

    // Search all sources in parallel (Vercel API already includes Rouge, Python/Parfumerie)
    // Note: Rouge is now handled server-side via Vercel API to avoid CORS issues
    const [vercelData, pythonData] = await Promise.allSettled([
      fetchVercelSearch(query, signal),
      fetchPythonSearch(query, signal),
    ]);

    // Race condition check: ignore results if a newer search has started
    if (thisRequestId !== searchRequestId) {
      console.log(`[Search] Request ${thisRequestId} superseded by ${searchRequestId}, discarding results`);
      return;
    }
    if (signal.aborted) {
      console.log(`[Search] Request ${thisRequestId} aborted`);
      return;
    }

    // Merge results from all sources
    const allResults: LiveSearchResult[] = [];
    const errors: string[] = [];

    if (vercelData.status === 'fulfilled' && vercelData.value) {
      allResults.push(...vercelData.value.results);
      if (vercelData.value.errors) {
        errors.push(...Object.values(vercelData.value.errors));
      }
      console.log(`[Search] Vercel: ${vercelData.value.results.length} resultados`);
    } else if (vercelData.status === 'rejected') {
      // Ignore abort errors
      if (vercelData.reason?.name !== 'AbortError') {
        errors.push(`Vercel API: ${vercelData.reason?.message || 'Unknown error'}`);
        console.error('Vercel search failed:', vercelData.reason);
      }
      console.log('[Search] Vercel: error or aborted');
    }

    if (pythonData.status === 'fulfilled' && pythonData.value) {
      allResults.push(...pythonData.value.results);
      if (pythonData.value.errors) {
        errors.push(...Object.values(pythonData.value.errors));
      }
      console.log(`[Search] Python (Parfumerie): ${pythonData.value.results.length} resultados`);
    } else if (pythonData.status === 'rejected') {
      // Ignore abort errors
      if (pythonData.reason?.name !== 'AbortError') {
        errors.push(`Python API: ${pythonData.reason?.message || 'Unknown error'}`);
        console.error('Python search failed:', pythonData.reason);
      }
      console.log('[Search] Python (Parfumerie): error or aborted');
    }

    console.log(`[Search] Total antes de dedup: ${allResults.length}`);

    // Deduplicate by productUrl (fallback to url if productUrl not present)
    const getProductUrl = (r: LiveSearchResult) => r.productUrl || r.url || '';
    const uniqueResults = allResults.filter((result, index, self) =>
      index === self.findIndex(r => getProductUrl(r) === getProductUrl(result))
    );

    console.log(`[Search] Después de dedup: ${uniqueResults.length}`);

    // Race condition check again before rendering
    if (thisRequestId !== searchRequestId || signal.aborted) {
      console.log(`[Search] Request ${thisRequestId} superseded or aborted before render, discarding`);
      return;
    }

    if (uniqueResults.length === 0) {
      const errorMsg = errors.length > 0 ? errors.join('; ') : 'No se encontraron resultados';
      showEmptyState(query, errorMsg);
      return;
    }

    // Convert live search results to PerfumeWithPrices format, with error handling per item
    const livePerfumes: PerfumeWithPrices[] = [];
    for (const result of uniqueResults) {
      try {
        livePerfumes.push(convertLiveResultToPerfume(result));
        console.log(`[Search] Convertido OK: ${result.name}`);
      } catch (err) {
        console.warn(`[Search] Fallo la conversión para: ${result?.name || 'desconocido'}`, err);
      }
    }
    console.log(`[Search] Convertidos exitosamente: ${livePerfumes.length}/${uniqueResults.length}`);

    // Apply current sort
    const sorted = sortPerfumes(livePerfumes, currentFilters.sortBy, currentFilters.sortOrder);
    console.log(`[Search] Después de ordenar: ${sorted.length}`);

    // Final race condition check before render
    if (thisRequestId !== searchRequestId || signal.aborted) {
      console.log(`[Search] Request ${thisRequestId} superseded or aborted before final render, discarding`);
      return;
    }

    // Store results for re-sorting without re-fetching
    lastSearchResults = sorted;
    lastSearchQuery = query;

    // Update ml filter options based on available variants in results
    const panel = filterPanelContainer.querySelector('.filter-panel') as any;
    if (panel?.updateMlOptions) {
      const mlSizes = new Set<string>();
      for (const perfume of sorted) {
        for (const priceEntry of perfume.prices) {
          if (priceEntry.variants) {
            for (const variant of priceEntry.variants) {
              mlSizes.add(String(variant.ml));
            }
          } else if (perfume.sizeMl > 0) {
            mlSizes.add(String(perfume.sizeMl));
          }
        }
      }
      // Sort ml sizes numerically
      const sortedMlSizes = Array.from(mlSizes).sort((a, b) => parseInt(a) - parseInt(b));
      panel.updateMlOptions(sortedMlSizes);
    }

    // Apply filters (decants) and render with live search banner
    applyFilterAndRender(sorted, query);

  } catch (error) {
    // Ignore abort errors
    if (error instanceof Error && error.name === 'AbortError') {
      console.log(`[Search] Request ${thisRequestId} aborted during processing`);
      return;
    }
    console.error('Live search failed:', error);
    showErrorState(query, error instanceof Error ? error.message : 'Intenta nuevamente más tarde');
  } finally {
    // Only hide loading if this is still the current request
    if (thisRequestId === searchRequestId) {
      showLoading(false);
      // Liberar la consulta "en curso" para permitir nuevas búsquedas del mismo término
      currentSearchQuery = '';
    }
  }
}

/**
 * Fetch search results from Vercel Serverless Function
 */
async function fetchVercelSearch(query: string, signal?: AbortSignal): Promise<LiveSearchResponse | null> {
  // Combinar el signal externo (race condition) con un timeout explícito para que
  // una respuesta lenta nunca bloquee al cliente ~27s (sin este timeout depende solo
  // del límite de la función serverless de Vercel).
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VERCEL_API_TIMEOUT_MS);

  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  try {
    const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json() as Promise<LiveSearchResponse>;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Fetch search results from Python backend with timeout
 * Uses provided signal for race condition cancellation, plus internal timeout
 */
async function fetchPythonSearch(query: string, signal?: AbortSignal): Promise<LiveSearchResponse | null> {
  // Create a combined abort signal for both race condition and timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PYTHON_API_TIMEOUT_MS);

  // If external signal is provided, abort when it aborts
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  try {
    const response = await fetch(`${PYTHON_API_URL}/search?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    // Clonamos la respuesta para poder leer el cuerpo dos veces: una para diagnóstico
    // (solo en dev) y otra para parsear el JSON. Esto nos permite ver exactamente qué
    // devuelve Parfumerie cuando la respuesta trae 202 B / 0 resultados.
    const responseClone = response.clone();
    const data = await response.json() as LiveSearchResponse;

    if (import.meta.env.DEV) {
      let bodyPreview: string | null = null;
      try {
        bodyPreview = await responseClone.text();
      } catch { /* ignore */ }
      console.log(`[Python/Parfumerie] q="${query}" -> ${data?.results?.length ?? 0} resultados, cuerpo (preview): ${bodyPreview?.slice(0, 300) || '(sin cuerpo legible)'}`);
    }

    return data;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Fetch search results from Rouge VTEX public catalog API with timeout
 * Uses VTEX public search endpoint: /api/catalog_system/pub/products/search?_q={query}&map=ft
 *
 * NOTE: This client-side fetch is likely to fail due to CORS restrictions.
 * Rouge is already included in the Vercel serverless function (api/search.ts) which handles it server-side.
 * This function is kept for debugging purposes only and is no longer called from handleSearch().
 */
async function fetchRougeSearch(query: string): Promise<LiveSearchResponse | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000); // 8s timeout for VTEX

  try {
    const searchUrl = `https://www.rouge.com.ar/api/catalog_system/pub/products/search?_q=${encodeURIComponent(query)}&map=ft`;
    console.log('[Rouge] Searching:', searchUrl);

    const response = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
        'Referer': 'https://www.rouge.com.ar/',
      },
    });

    console.log('[Rouge] Response status:', response.status, response.statusText);

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'No response body');
      console.error('[Rouge] HTTP error body:', errorText);
      throw new Error(`HTTP ${response.status}: ${response.statusText} - ${errorText}`);
    }

    const data = await response.json() as any[];
    console.log('[Rouge] Raw results count:', data.length);
    if (data.length > 0) {
      console.log('[Rouge] First product sample:', JSON.stringify(data[0], null, 2).slice(0, 500));
    }

    // Map VTEX products to LiveSearchResult format
    const results: LiveSearchResult[] = [];
    for (const product of data) {
      try {
        // VTEX product structure
        const productName = product.productName || '';
        const brand = product.brand || 'Unknown';
        const link = product.link || '';
        const productUrl = link.startsWith('http') ? link : `https://www.rouge.com.ar${link}`;

        // Get price from first item/seller
        let price = 0;
        let originalPrice: number | undefined;
        let inStock = true;
        let imageUrl: string | undefined;

        if (product.items && product.items.length > 0) {
          const item = product.items[0];

          // Get image
          if (item.images && item.images.length > 0) {
            imageUrl = item.images[0].imageUrl;
          }

          // Get price from first seller
          if (item.sellers && item.sellers.length > 0) {
            const seller = item.sellers[0];
            const offer = seller.commertialOffer;
            if (offer) {
              price = offer.Price || 0;
              originalPrice = offer.ListPrice && offer.ListPrice > price ? offer.ListPrice : undefined;
              inStock = offer.IsAvailable && (offer.AvailableQuantity || 0) > 0;
            }
          }
        }

        // Extract size (ml) from name
        let sizeMl = 0;
        const sizeMatch = productName.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
        if (sizeMatch) {
          sizeMl = parseFloat(sizeMatch[1].replace(',', '.'));
        }

        // Extract concentration
        let concentration = 'EDP';
        const concPatterns = [
          /\b(Extrait|Parfum|EDP|EDT|EDC|Eau de Parfum|Eau de Toilette|Eau de Cologne|Aftershave)\b/i,
        ];
        for (const pattern of concPatterns) {
          const match = productName.match(pattern);
          if (match) {
            concentration = match[1].toUpperCase().replace('EAU DE PARFUM', 'EDP').replace('EAU DE TOILETTE', 'EDT').replace('EAU DE COLOGNE', 'EDC');
            break;
          }
        }

        // Extract gender
        let gender = 'Unisex';
        if (/\b(Mujer|Women|Femenino|Para mujer|Dama)\b/i.test(productName)) gender = 'Women';
        else if (/\b(Hombre|Men|Masculino|Para hombre|Caballero)\b/i.test(productName)) gender = 'Men';
        else if (/\b(Unisex|Mixto|Unissex)\b/i.test(productName)) gender = 'Unisex';

        // Clean display name (remove size, concentration, gender)
        let displayName = productName;
        if (sizeMl) {
          displayName = displayName.replace(new RegExp(`\\b${sizeMl}\\s*ml\\b`, 'i'), '').trim();
        }
        if (concentration) {
          displayName = displayName.replace(new RegExp(`\\b${concentration}\\b`, 'i'), '').trim();
        }
        if (gender !== 'Unisex') {
          displayName = displayName.replace(new RegExp(`\\b${gender}\\b`, 'i'), '').trim();
        }
        displayName = displayName.replace(/\s+/g, ' ').replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').trim();
        if (!displayName) displayName = productName;

        results.push({
          name: displayName,
          brand,
          price,
          currency: 'ARS',
          availability: inStock ? 'in_stock' : 'out_of_stock',
          imageUrl,
          productUrl,
          concentration,
          gender,
          sizeMl,
          isPromotion: !!originalPrice && originalPrice > price,
          originalPrice,
          query,
          searchedAt: new Date().toISOString(),
          storeId: 'rouge',
          storeName: 'Rouge',
        });
      } catch (err) {
        console.warn('[Rouge] Failed to parse product:', err);
      }
    }

    console.log('[Rouge] Successfully parsed:', results.length, 'products');
    if (results.length > 0) {
      console.log('[Rouge] Sample parsed product:', results[0]);
    }

    return {
      success: results.length > 0,
      query,
      results,
      totalFound: results.length,
      durationMs: 0,
      storesQueried: ['rouge'],
      storesSucceeded: results.length > 0 ? ['rouge'] : [],
      storesFailed: results.length > 0 ? [] : ['rouge'],
      errors: results.length > 0 ? {} : { rouge: 'No results found' },
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Rouge] Search error:', errMsg);
    return {
      success: false,
      query,
      results: [],
      totalFound: 0,
      durationMs: 0,
      storesQueried: ['rouge'],
      storesSucceeded: [],
      storesFailed: ['rouge'],
      errors: { rouge: errMsg },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function handleSortChange(sortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt' | 'favorite_first' | 'trusted_first', sortOrder: 'asc' | 'desc'): void {
  currentFilters = { sortBy, sortOrder };

  // Re-render current results with new sort order (no re-fetch needed)
  if (lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  } else if (globalSearchInput?.value?.trim()) {
    // Fallback: if no stored results but there's a query in the header, do a search
    handleSearch(globalSearchInput.value.trim());
  }
}

function handleDecantsToggle(exclude: boolean): void {
  excludeDecants = exclude;

  // Re-render current results with new filter (no re-fetch needed)
  if (lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

function handleSoloEnStockToggle(checked: boolean): void {
  soloEnStock = checked;

  // Re-render current results with new filter (no re-fetch needed, no new search)
  if (lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

function handleSoloConDescuentoToggle(checked: boolean): void {
  soloConDescuento = checked;

  // Re-render current results with new filter (no re-fetch needed, no new search)
  if (lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

function handlePriceRangeChange(min: string, max: string): void {
  priceMin = min;
  priceMax = max;

  // Re-render current results with new filter (no re-fetch needed, no new search)
  if (lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

function handleClearFilters(): void {
  excludeDecants = false;
  soloEnStock = false;
  soloConDescuento = false;
  priceMin = '';
  priceMax = '';
  mlFilter = null;

  // Re-render current results with the cleared filters (no re-fetch needed)
  if (lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

function handleMlFilterChange(ml: string | null): void {
  mlFilter = ml;

  // Re-render current results with new filter (no re-fetch needed)
  if (lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

// ============================================
// NEW FILTERS (Solo en stock / Solo con descuento / Rango de precio)
// ============================================

/** Availability considered "in stock" (in_stock or limited = pocas unidades, still available) */
function isInStockAvailability(availability: Availability): boolean {
  return availability === 'in_stock' || availability === 'limited';
}

/**
 * Whether an offer is explicitly out of stock.
 * Treats undefined/null/empty availability as NOT out of stock (unknown -> show)
 * so offers without availability data aren't hidden when "Solo en stock" is off,
 * and only explicit out-of-stock values are excluded when it's on.
 */
function isOutOfStock(availability: Availability | undefined): boolean {
  if (availability === undefined || availability === null) return false;
  const value = String(availability).toLowerCase().trim();
  if (value === '') return false;
  return (
    value === 'out_of_stock' ||
    value === 'out-of-stock' ||
    value === 'agotado' ||
    value === 'false' ||
    value === 'no' ||
    value === 'sold out' ||
    value === 'unavailable'
  );
}

/** Whether an offer has a real discount (originalPrice > price, discount > 0, or isPromotion) */
function hasRealDiscount(price: PriceEntry): boolean {
  if (price.isPromotion) return true;
  if (typeof price.originalPrice === 'number' && price.originalPrice > price.price) return true;
  if (typeof price.discount === 'number' && price.discount > 0) return true;
  return false;
}

/** Parse a price bound from a string ('' means no bound) */
function getPriceBound(value: string): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const n = parseFloat(value);
  return isNaN(n) ? undefined : n;
}

/**
 * Apply the new filters (Solo en stock, Solo con descuento, Rango de precio)
 * to a list of perfumes that already passed the perfume-only, decants and
 * store-visibility filters.
 */
function applyNewFiltersToPerfumes(filtered: PerfumeWithPrices[]): PerfumeWithPrices[] {
  let result = filtered;

  // Solo en stock: ocultar ofertas sin stock; si la tarjeta se queda sin
  // ofertas visibles en stock, ocultarla
  // Handle undefined/empty availability: treat as in-stock when filter is off.
  // When filter is on, only exclude explicit out-of-stock values.
  if (soloEnStock) {
    result = result
      .map(perfume => ({
        ...perfume,
        prices: perfume.prices.filter(p => isOutOfStock(p.availability) !== true),
      }))
      .filter(perfume => perfume.prices.length > 0);
  }

  // Solo con descuento: mostrar tarjetas que tengan al menos una oferta
  // visible con descuento real (originalPrice > price o discount > 0)
  if (soloConDescuento) {
    result = result.filter(perfume => perfume.prices.some(p => hasRealDiscount(p)));
  }

  // Rango de precio: filtrar evaluando el precio mínimo visible de la tarjeta
  // (si Mín está vacío, sin límite inferior; si Máx está vacío, sin límite superior)
  const minBound = getPriceBound(priceMin);
  const maxBound = getPriceBound(priceMax);
  if (minBound !== undefined || maxBound !== undefined) {
    result = result.filter(perfume => {
      if (perfume.prices.length === 0) return false;
      const minPrice = Math.min(...perfume.prices.map(p => p.price));
      if (minBound !== undefined && minPrice < minBound) return false;
      if (maxBound !== undefined && minPrice > maxBound) return false;
      return true;
    });
  }

  return result;
}

/**
 * Apply perfume-only filter, decants filter, store visibility filter and render results
 * isPerfumeOnly is always applied (no UI toggle) to exclude cosmetics, skincare, body/hair care, etc.
 */
function applyFilterAndRender(results: PerfumeWithPrices[], query: string): void {
  // Always apply perfume-only filter (exclude non-fragrance products)
  let filtered = results.filter(perfume => isPerfumeOnly(perfume));

  // Apply decants filter if enabled
  if (excludeDecants) {
    filtered = filtered.filter(perfume => !isDecantItem(perfume));
  }

  // Apply store visibility filter (hide prices from hidden stores)
  // Fail-open: show store unless explicitly hidden (visibleStoreIds[storeId] !== false)
  // Normalize storeId comparison (lowercase/trim)
  const visibleStoreIds = userPrefs.visibleStoreIds ?? [];
  const isStoreVisible = (storeId: string) =>
    visibleStoreIds.length === 0 ? false : // Si no hay tiendas visibles, nada se muestra
    visibleStoreIds.some(id => id.toLowerCase().trim() === storeId.toLowerCase().trim());

  // Create new copies (don't mutate original arrays) so toggling filters
  // off/on re-shows items without data loss
  filtered = filtered
    .map(perfume => ({
      ...perfume,
      prices: perfume.prices
        .filter(p => isStoreVisible(p.storeId))
        .map(p => ({ ...p, storeId: p.storeId.toLowerCase().trim() })),
    }))
    .filter(perfume => perfume.prices.length > 0);

  // Check if all stores are hidden (no prices left after filtering)
  if (filtered.length === 0 && results.length > 0) {
    showAllStoresHiddenState(query);
    return;
  }

  // Apply the new filters (Solo en stock, Solo con descuento, Rango de precio, ml) in memory
  // Order matters: ml filter first to select matching variants, then update prices, then apply price range
  if (soloEnStock || soloConDescuento || priceMin.trim() !== '' || priceMax.trim() !== '' || mlFilter !== null) {
    // Apply ml filter FIRST: only keep perfumes that have a variant matching the selected ml size
    if (mlFilter !== null) {
      const mlNum = parseInt(mlFilter);
      filtered = filtered.filter(perfume => {
        // Check all price entries for matching variants
        const hasMatchingVariant = perfume.prices.some(priceEntry =>
          priceEntry.variants && priceEntry.variants.some(v => v.ml === mlNum)
        );
        if (hasMatchingVariant) {
          return true;
        }
        // If no variants but mlFilter set and perfume has sizeMl, match against that
        if (perfume.sizeMl > 0) {
          return perfume.sizeMl === mlNum;
        }
        return false;
      });
    }

    // If mlFilter is active, update each price entry to use the selected variant's price/data
    // This ensures subsequent filters (price range, sorting) and display use the correct variant price
    if (mlFilter !== null) {
      const mlNum = parseInt(mlFilter);
      filtered = filtered.map(perfume => {
        const updatedPrices = perfume.prices.map(priceEntry => {
          // If this price entry has variants, find the matching one
          if (priceEntry.variants) {
            const matchingVariant = priceEntry.variants.find(v => v.ml === mlNum);
            if (matchingVariant) {
              // Return updated price entry with the variant's data
              return {
                ...priceEntry,
                price: matchingVariant.price,
                originalPrice: matchingVariant.originalPrice ?? priceEntry.originalPrice,
                availability: matchingVariant.availability,
                isPromotion: matchingVariant.isPromotion,
                discount: matchingVariant.discount ?? priceEntry.discount,
                productUrl: matchingVariant.productUrl || priceEntry.productUrl,
                transferPrice: matchingVariant.transferPrice ?? priceEntry.transferPrice,
                pricePerMl: matchingVariant.pricePerMl ?? (matchingVariant.ml > 0 ? matchingVariant.price / matchingVariant.ml : priceEntry.pricePerMl),
                selectedVariantMl: mlNum,
              };
            }
          }
          return priceEntry;
        });
        // Compute bestPrice from updated prices (lowest in_stock/limited price)
        const inStockPrices = updatedPrices.filter(p => p.availability === 'in_stock' || p.availability === 'limited');
        const bestPrice = inStockPrices.length > 0
          ? inStockPrices.reduce((min, p) => p.price < min.price ? p : min, inStockPrices[0])
          : updatedPrices[0];
        return {
          ...perfume,
          prices: updatedPrices,
          bestPrice,
          // Also update the perfume's sizeMl to match the selected variant
          sizeMl: mlNum,
        };
      });
    }

    // Now apply other filters (stock, discount, price range) which will use the updated variant prices
    filtered = applyNewFiltersToPerfumes(filtered);
  }

  // If no results remain, show a clear empty state with a "Limpiar filtros" button
  if (filtered.length === 0) {
    if (results.length > 0) {
      // The active filters removed all results
      showFilteredEmptyState(query);
    } else {
      // No search results at all: render the live banner with zero results
      const sorted = sortPerfumes(filtered, currentFilters.sortBy, currentFilters.sortOrder);
      renderLiveResults(sorted, query, 0);
    }
    return;
  }

  // Apply current sort
  const sorted = sortPerfumes(filtered, currentFilters.sortBy, currentFilters.sortOrder);

  // Render with live search banner
  renderLiveResults(sorted, query, filtered.length);
}

/**
 * Show empty state when all stores are hidden
 */
function showAllStoresHiddenState(query: string): void {
  // NO limpiar lastSearchResults: el botón "Mostrar todas las tiendas"
  // debe poder volver a aplicar los resultados originales
  lastSearchQuery = query;
  perfumeGrid.innerHTML = `
    <div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>
      </svg>
      <h3>Todas las tiendas están ocultas</h3>
      <p>No hay tiendas visibles en los resultados para "<strong>${escapeHtml(query)}</strong>"</p>
      <button class="btn btn--primary" id="btn-show-all-stores">Mostrar todas las tiendas</button>
    </div>
  `;
  updateResultsCount(0);

  // Add event listener for "Show all stores" button
  const btn = document.getElementById('btn-show-all-stores');
  btn?.addEventListener('click', () => {
    // Show all stores by adding all active store IDs to visibleStoreIds
    const allStoreIds = stores.filter(s => s.isActive).map(s => s.id);
    userPrefs = {
      ...userPrefs,
      visibleStoreIds: allStoreIds,
    };
    saveUserPreferences(userPrefs);
    // Re-apply filters
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
    // Refresh store manager UI
    storeManager?.refresh(userPrefs);
  });
}

/**
 * Show a clear empty state when the filters leave 0 results,
 * with a "Limpiar filtros" button that resets the filters.
 */
function showFilteredEmptyState(query: string): void {
  perfumeGrid.innerHTML = `
    <div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="12" r="10"/><path d="M8 12h.01M12 12v.01M16 12h.01"/>
      </svg>
      <h3>Sin resultados para los filtros aplicados</h3>
      <p>Los filtros activos eliminaron todos los resultados para "<strong>${escapeHtml(query)}</strong>"</p>
      <p class="empty-state__hint">Ajustá el rango de precio, desmarcá "Solo en stock" o "Solo con descuento", o usá Limpiar filtros</p>
      <button class="btn btn--primary" id="btn-clear-filters-empty">Limpiar filtros</button>
    </div>
  `;
  const btn = document.getElementById('btn-clear-filters-empty');
  if (btn) {
    btn.addEventListener('click', () => {
      // Reset all filter controls (new filters + Excluir decants) through the filter panel,
      // which notifies App via onClearFilters to reset state and re-render without re-fetching
      const panel = filterPanelContainer.querySelector('.filter-panel') as any;
      if (panel && typeof panel.resetFilters === 'function') {
        panel.resetFilters();
      }
    });
  }
  updateResultsCount(0);
}

function showWelcomeState(): void {
  lastSearchResults = [];
  lastSearchQuery = '';
  perfumeGrid.innerHTML = `
    <div class="empty-state welcome-state">
      <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
      </svg>
      <h2>Buscador de Perfumes en Tiempo Real</h2>
      <p>Escribe el nombre de un perfume para buscarlo en Bagliore, Juleriaque, Rouge, Oasis Esencias, Pigmento, Lumia Concept, Qpoint y Magnetic Perfumes</p>
      <p class="empty-state__hint">Ejemplos: "Hawas Ice", "Sauvage", "Bleu de Chanel", "1 Million"</p>
    </div>
  `;
  updateResultsCount(0);
}

// Helper to extract error message from API response (handles both array and object formats)
function getErrorMessage(errors?: string[] | Record<string, string>): string {
  if (!errors) return '';
  if (Array.isArray(errors)) return errors.join(', ');
  return Object.values(errors).join(', ');
}

function showEmptyState(query: string, message: string): void {
  lastSearchResults = [];
  lastSearchQuery = '';
  perfumeGrid.innerHTML = `
    <div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
      </svg>
      <h3>Sin resultados para "<strong>${escapeHtml(query)}</strong>"</h3>
      <p>${escapeHtml(message)}</p>
      <p class="empty-state__hint">Intenta con otro término de búsqueda</p>
    </div>
  `;
  updateResultsCount(0);
}

function showErrorState(query: string, message: string): void {
  lastSearchResults = [];
  lastSearchQuery = '';
  perfumeGrid.innerHTML = `
    <div class="empty-state">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
      </svg>
      <h3>Error en búsqueda en vivo</h3>
      <p>No se pudo conectar con las tiendas para "<strong>${escapeHtml(query)}</strong>"</p>
      <p class="empty-state__hint">${escapeHtml(message)}</p>
    </div>
  `;
  updateResultsCount(0);
}

function renderLiveResults(perfumes: PerfumeWithPrices[], query: string, totalFound: number): void {
  perfumeGrid.innerHTML = `
    <div class="live-search-banner">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
      </svg>
      <span>Resultados en vivo para "<strong>${escapeHtml(query)}</strong>" (${totalFound} encontrados)</span>
    </div>
    `;

  const fragment = document.createDocumentFragment();
  for (const perfume of perfumes) {
    const card = createPerfumeCard(perfume, {
      onStoreTrustToggle: handleStoreTrustToggle,
      onStorePreferredToggle: handleStorePreferredToggle,
      showPriceHistory: true,
      userTrustedStoreIds: userPrefs.trustedStoreIds,
      userPreferredStoreIds: userPrefs.preferredStoreIds,
    });
    fragment.appendChild(card);
  }
  perfumeGrid.appendChild(fragment);

  updateResultsCount(perfumes.length);
}

function updateResultsCount(count: number): void {
  if (resultsCount) {
    resultsCount.textContent = `${count} perfume${count !== 1 ? 's' : ''}`;
  }
  const filterPanel = filterPanelContainer.querySelector('.filter-panel') as any;
  if (filterPanel?.updateResultsCount) {
    filterPanel.updateResultsCount(count);
  }
}

function showLoading(show: boolean): void {
  if (show) {
    loadingOverlay.classList.add('visible');
  } else {
    loadingOverlay.classList.remove('visible');
  }
}

// ============================================
// STORE PREFERENCE HANDLERS
// ============================================

function handleStoreTrustToggle(storeId: string): void {
  userPrefs = toggleStoreTrust(userPrefs, storeId);
  saveUserPreferences(userPrefs);
  // Refresh the "Mis tiendas" panel so its buttons mirror the new state
  storeManager?.refresh(userPrefs);
  // Re-apply filters without re-fetching, preserving visibility semantics
  if (lastSearchQuery && lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

function handleStorePreferredToggle(storeId: string): void {
  userPrefs = toggleStorePreferred(userPrefs, storeId);
  saveUserPreferences(userPrefs);
  // Refresh the "Mis tiendas" panel so its buttons mirror the new state
  storeManager?.refresh(userPrefs);
  // Re-apply filters without re-fetching, preserving visibility semantics
  if (lastSearchQuery && lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

function handlePrefsChange(newPrefs: UserPreferences): void {
  userPrefs = newPrefs;
  saveUserPreferences(userPrefs);

  // Re-apply filters without re-fetching (reactive pipeline)
  if (lastSearchQuery && lastSearchResults.length > 0) {
    applyFilterAndRender(lastSearchResults, lastSearchQuery);
  }
}

// ============================================
// THEME HANDLING
// ============================================

function applyTheme(theme: UserPreferences['theme']): void {
  const resolvedTheme = theme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;

  document.documentElement.setAttribute('data-theme', resolvedTheme);
  updateThemeIcon(resolvedTheme);
}

function toggleTheme(): void {
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
  const newTheme = currentTheme === 'light' ? 'dark' : 'light';

  userPrefs = {
    ...userPrefs,
    theme: userPrefs.theme === 'system' ? newTheme : newTheme,
  };
  saveUserPreferences(userPrefs);
  applyTheme(userPrefs.theme);
}

function updateThemeIcon(theme: 'light' | 'dark'): void {
  const icon = themeToggle?.querySelector('svg');
  if (icon) {
    icon.innerHTML = theme === 'dark'
      ? '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (userPrefs.theme === 'system') {
    applyTheme('system');
  }
});

// ============================================
// HELPERS
// ============================================

function convertLiveResultToPerfume(result: LiveSearchResult): PerfumeWithPrices {
  const availabilityMap: Record<string, Availability> = {
    in_stock: 'in_stock',
    out_of_stock: 'out_of_stock',
    limited: 'limited',
    pre_order: 'pre_order',
    discontinued: 'discontinued',
    unknown: 'in_stock',
  };

  // Resolve availability from explicit availability or from inStock boolean (Python backend)
  const rawAvailability = result.availability || (typeof result.inStock === 'boolean'
    ? (result.inStock ? 'in_stock' : 'out_of_stock')
    : undefined);
  const availability = availabilityMap[rawAvailability || 'in_stock'] || 'in_stock';

  // Resolve size: sizeMl (Vercel API) or ml (Python backend)
  const sizeMl = result.sizeMl || result.ml || 0;

  // Resolve image: imageUrl (Vercel API) or image (Python backend)
  const imageUrl = result.imageUrl || result.image || undefined;

  // Use productUrl with fallback to url for compatibility with different API responses
  const productUrl = result.productUrl || result.url || '';
  const id = productUrl.split('/').filter(Boolean).pop() || `live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // concentration/gender: allow null/undefined so PerfumeCard doesn't show fake badges
  // Only set if explicitly provided by the API/parser
  const concentration = (result.concentration && result.concentration.trim() !== '')
    ? (result.concentration as Concentration)
    : undefined;
  const gender = (result.gender && result.gender.trim() !== '')
    ? (result.gender as Gender)
    : undefined;

  const price = typeof result.price === 'number' ? result.price : 0;
  const currency = (result.currency || 'ARS') as Currency;
  const isPromotion = result.isPromotion ?? false;
  const originalPrice = result.originalPrice;
  const transferPrice = result.transferPrice;
  const searchedAt = result.searchedAt || new Date().toISOString();

  const priceEntry = {
    id: `live-${id}-${result.storeId}`,
    perfumeId: id,
    storeId: result.storeId,
    price: price,
    currency: currency,
    productUrl: productUrl,
    availability,
    isPromotion: isPromotion,
    originalPrice: originalPrice,
    transferPrice: transferPrice,
    discount: result.discount,
    recordedAt: searchedAt,
    pricePerMl: sizeMl > 0 ? price / sizeMl : undefined,
    // Preserve variants from API result for ml filtering
    variants: result.variants,
    selectedVariantMl: result.selectedVariantMl,
  };

  // Compute bestPrice (same store since single price per live result)
  const bestPrice = priceEntry;

  // Compute stats, counting trusted stores with stock among price entries
  const trustedStoreIds = userPrefs.trustedStoreIds;
  let trustedStoreCount = 0;
  for (const p of [priceEntry]) {
    if (p && trustedStoreIds.includes(p.storeId)) {
      trustedStoreCount++;
    }
  }

  const stats = {
    minPrice: price,
    maxPrice: price,
    avgPrice: price,
    storeCount: availability === 'in_stock' || availability === 'limited' ? 1 : 0,
    trustedStoreCount,
    currency: currency,
  };

  return {
    id,
    name: result.name || '',
    brand: result.brand || '',
    concentration: concentration,
    sizeMl: sizeMl,
    gender: gender,
    imageUrl: imageUrl,
    prices: [priceEntry],
    bestPrice,
    stats,
    createdAt: searchedAt,
    updatedAt: searchedAt,
  };
}

function sortPerfumes(perfumes: PerfumeWithPrices[], sortBy: string, sortOrder: 'asc' | 'desc'): PerfumeWithPrices[] {
  const sorted = [...perfumes].sort((a, b) => {
    let aVal: number | string = 0;
    let bVal: number | string = 0;

    switch (sortBy) {
      case 'price':
      case 'price-desc':
        aVal = a.prices[0]?.price || 0;
        bVal = b.prices[0]?.price || 0;
        break;
      case 'pricePerMl':
        aVal = a.prices[0]?.pricePerMl || 0;
        bVal = b.prices[0]?.pricePerMl || 0;
        break;
      case 'name':
        aVal = a.name.toLowerCase();
        bVal = b.name.toLowerCase();
        break;
      case 'brand':
        aVal = a.brand.toLowerCase();
        bVal = b.brand.toLowerCase();
        break;
      case 'updatedAt':
        aVal = new Date(a.updatedAt).getTime();
        bVal = new Date(b.updatedAt).getTime();
        break;
      case 'favorite_first': {
        // Sort by whether perfume has at least one PREFERRED store among VISIBLE stores
        // Preferred stores are marked with star in "Mis tiendas"
        // Visible stores are those with "Mostrar: Sí" (visibleStoreIds)
        const visibleStoreIds = userPrefs.visibleStoreIds ?? [];
        const isStoreVisible = (storeId: string) => visibleStoreIds.length > 0 && (
          visibleStoreIds.some(id => id.toLowerCase().trim() === storeId.toLowerCase().trim())
        );
        const preferredStoreIds = userPrefs.preferredStoreIds ?? [];

        const aHasPreferred = a.prices.some(p => isStoreVisible(p.storeId) && preferredStoreIds.includes(p.storeId));
        const bHasPreferred = b.prices.some(p => isStoreVisible(p.storeId) && preferredStoreIds.includes(p.storeId));

        if (aHasPreferred && !bHasPreferred) return -1;
        if (!aHasPreferred && bHasPreferred) return 1;

        // Tiebreaker: price ascending
        aVal = a.bestPrice?.price ?? Infinity;
        bVal = b.bestPrice?.price ?? Infinity;
        break;
      }
      case 'trusted_first': {
        // Sort by whether perfume has at least one TRUSTED store among VISIBLE stores
        // Trusted stores are marked with heart in "Mis tiendas"
        // Visible stores are those with "Mostrar: Sí" (visibleStoreIds)
        const visibleStoreIds = userPrefs.visibleStoreIds ?? [];
        const isStoreVisible = (storeId: string) => visibleStoreIds.length > 0 && (
          visibleStoreIds.some(id => id.toLowerCase().trim() === storeId.toLowerCase().trim())
        );
        const trustedStoreIds = userPrefs.trustedStoreIds ?? [];

        const aHasTrusted = a.prices.some(p => isStoreVisible(p.storeId) && trustedStoreIds.includes(p.storeId));
        const bHasTrusted = b.prices.some(p => isStoreVisible(p.storeId) && trustedStoreIds.includes(p.storeId));

        if (aHasTrusted && !bHasTrusted) return -1;
        if (!aHasTrusted && bHasTrusted) return 1;

        // Tiebreaker: price ascending
        aVal = a.bestPrice?.price ?? Infinity;
        bVal = b.bestPrice?.price ?? Infinity;
        break;
      }
    }

    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return sortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }
    return sortOrder === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
  });

  return sorted;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ============================================
// START APP
// ============================================

init();