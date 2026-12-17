/**
 * Main Application - Perfume Price Tracker
 */

import type { PerfumeWithPrices, Store, UserPreferences, PerfumeFilters } from './types';
import { sampleData, defaultUserPreferences } from './data/sample-data';
import { filterPerfumes, sortPerfumes, loadUserPreferences, saveUserPreferences } from './utils/helpers';
import { createPerfumeCard } from './components/PerfumeCard';
import { createFilterPanel } from './components/FilterPanel';
import { createStoreManager } from './components/StoreManager';

// ============================================
// STATE
// ============================================

let perfumesWithPrices = sampleData.perfumesWithPrices;
let stores = sampleData.stores;
let userPrefs: UserPreferences = loadUserPreferences() || defaultUserPreferences;
let currentFilters: PerfumeFilters = { ...userPrefs.defaultFilters };
let filteredPerfumes: PerfumeWithPrices[] = [];

// ============================================
// DOM ELEMENTS
// ============================================

const app = document.getElementById('app')!;
const perfumeGrid = document.getElementById('perfume-grid')!;
const filterPanelContainer = document.getElementById('filter-panel-container')!;
const storeManagerContainer = document.getElementById('store-manager-container')!;
const mobileFilterToggle = document.getElementById('mobile-filter-toggle')!;
const mobileStoreToggle = document.getElementById('mobile-store-toggle')!;
const resultsCount = document.getElementById('results-count')!;
const themeToggle = document.getElementById('theme-toggle')!;

// ============================================
// INITIALIZATION
// ============================================

function init(): void {
  // Apply saved theme
  applyTheme(userPrefs.theme);

  // Create filter panel
  const filterPanel = createFilterPanel({
    onFiltersChange: handleFiltersChange,
    onReset: handleFiltersReset,
    initialFilters: currentFilters,
    perfumes: perfumesWithPrices,
    stores,
    userPrefs,
  });
  filterPanelContainer.appendChild(filterPanel);

  // Create store manager
  const storeManager = createStoreManager({
    stores,
    userPrefs,
    onPrefsChange: handlePrefsChange,
  });
  storeManagerContainer.appendChild(storeManager);

  // Initial render
  applyFiltersAndRender();

  // Event listeners
  setupEventListeners();
}

function setupEventListeners(): void {
  // Mobile filter toggle
  mobileFilterToggle?.addEventListener('click', () => {
    filterPanelContainer.classList.toggle('open');
    document.body.classList.toggle('filter-open');
  });

  // Mobile store manager toggle
  mobileStoreToggle?.addEventListener('click', () => {
    storeManagerContainer.classList.toggle('open');
    document.body.classList.toggle('store-manager-open');
  });

  // Theme toggle
  themeToggle?.addEventListener('click', toggleTheme);

  // Close mobile panels on outside click
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (!filterPanelContainer.contains(target) && !mobileFilterToggle.contains(target)) {
      filterPanelContainer.classList.remove('open');
      document.body.classList.remove('filter-open');
    }
    if (!storeManagerContainer.contains(target) && !mobileStoreToggle.contains(target)) {
      storeManagerContainer.classList.remove('open');
      document.body.classList.remove('store-manager-open');
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      filterPanelContainer.classList.remove('open');
      storeManagerContainer.classList.remove('open');
      document.body.classList.remove('filter-open', 'store-manager-open');
    }
    if (e.ctrlKey && e.key === 'f') {
      e.preventDefault();
      const searchInput = filterPanelContainer.querySelector('#filter-query') as HTMLInputElement;
      searchInput?.focus();
    }
  });
}

// ============================================
// FILTER HANDLERS
// ============================================

function handleFiltersChange(filters: PerfumeFilters): void {
  currentFilters = filters;
  applyFiltersAndRender();
}

function handleFiltersReset(): void {
  currentFilters = {};
  applyFiltersAndRender();
}

function applyFiltersAndRender(): void {
  filteredPerfumes = filterPerfumes(perfumesWithPrices, currentFilters, stores, userPrefs);
  filteredPerfumes = sortPerfumes(
    filteredPerfumes,
    currentFilters.sortBy,
    currentFilters.sortOrder
  );

  renderPerfumes(filteredPerfumes);
  updateResultsCount(filteredPerfumes.length);
}

function renderPerfumes(perfumes: PerfumeWithPrices[]): void {
  perfumeGrid.innerHTML = '';

  if (perfumes.length === 0) {
    perfumeGrid.innerHTML = `
      <div class="empty-state">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <h3>No se encontraron perfumes</h3>
        <p>Intenta ajustar los filtros o busca otro término</p>
      </div>
    `;
    return;
  }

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
}

function updateResultsCount(count: number): void {
  if (resultsCount) {
    resultsCount.textContent = `${count} perfume${count !== 1 ? 's' : ''}`;
  }
  // Also update filter panel if it has the method
  const filterPanel = filterPanelContainer.querySelector('.filter-panel') as any;
  if (filterPanel?.updateResultsCount) {
    filterPanel.updateResultsCount(count);
  }
}

// ============================================
// STORE PREFERENCE HANDLERS
// ============================================

function handleStoreTrustToggle(storeId: string): void {
  userPrefs = toggleStoreTrust(userPrefs, storeId);
  saveUserPreferences(userPrefs);
  applyFiltersAndRender();

  // Update store manager UI
  const storeManager = storeManagerContainer.querySelector('.store-manager') as any;
  if (storeManager) {
    // Re-create store manager to reflect changes
    storeManagerContainer.innerHTML = '';
    const newStoreManager = createStoreManager({
      stores,
      userPrefs,
      onPrefsChange: handlePrefsChange,
    });
    storeManagerContainer.appendChild(newStoreManager);
  }
}

function handleStorePreferredToggle(storeId: string): void {
  userPrefs = toggleStorePreferred(userPrefs, storeId);
  saveUserPreferences(userPrefs);
  applyFiltersAndRender();

  // Update store manager UI
  storeManagerContainer.innerHTML = '';
  const newStoreManager = createStoreManager({
    stores,
    userPrefs,
    onPrefsChange: handlePrefsChange,
  });
  storeManagerContainer.appendChild(newStoreManager);
}

function handlePrefsChange(newPrefs: UserPreferences): void {
  userPrefs = newPrefs;
  saveUserPreferences(userPrefs);
  applyFiltersAndRender();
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

  // If system, switch to explicit opposite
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

// Listen for system theme changes
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (userPrefs.theme === 'system') {
    applyTheme('system');
  }
});

// ============================================
// IMPORT HELPERS (inline to avoid circular deps)
// ============================================

function toggleStoreTrust(prefs: UserPreferences, storeId: string): UserPreferences {
  const trusted = prefs.trustedStoreIds.includes(storeId);
  return {
    ...prefs,
    trustedStoreIds: trusted
      ? prefs.trustedStoreIds.filter(id => id !== storeId)
      : [...prefs.trustedStoreIds, storeId],
  };
}

function toggleStorePreferred(prefs: UserPreferences, storeId: string): UserPreferences {
  const preferred = prefs.preferredStoreIds.includes(storeId);
  return {
    ...prefs,
    preferredStoreIds: preferred
      ? prefs.preferredStoreIds.filter(id => id !== storeId)
      : [...prefs.preferredStoreIds, storeId],
  };
}

// ============================================
// START APP
// ============================================

init();