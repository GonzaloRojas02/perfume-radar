/**
 * FilterPanel component - simplified for live search only
 */

import type { UserPreferences, Concentration, Gender } from '../types';
import { debounce } from '../utils/helpers';

interface FilterPanelOptions {
  onSearch: (query: string) => Promise<void>;
  onSortChange: (sortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt', sortOrder: 'asc' | 'desc') => void;
  initialSortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt';
  initialSortOrder: 'asc' | 'desc';
  userPrefs: UserPreferences;
}

export function createFilterPanel(options: FilterPanelOptions): HTMLElement {
  const {
    onSearch,
    onSortChange,
    initialSortBy,
    initialSortOrder,
    userPrefs,
  } = options;

  const panel = document.createElement('aside');
  panel.className = 'filter-panel';
  panel.id = 'filter-panel';

  // Current filters state
  let currentSortBy = initialSortBy;
  let currentSortOrder = initialSortOrder;

  const debouncedSearch = debounce((query: unknown) => {
    onSearch(query as string);
  }, 300);

  panel.innerHTML = `
    <div class="filter-panel__header">
      <h2>Búsqueda</h2>
    </div>

    <div class="filter-panel__body">
      <!-- Search -->
      <section class="filter-section">
        <label for="filter-query" class="filter-label">Buscar perfume</label>
        <div class="filter-search-row">
          <input
            type="search"
            id="filter-query"
            class="filter-input"
            placeholder="Ej: Hawas Ice, Sauvage, 1 Million..."
            autocomplete="off"
          >
          <button type="button" class="btn btn--primary btn--sm" id="live-search-btn" title="Buscar en vivo en Bagliore">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
            </svg>
            Buscar en vivo
          </button>
        </div>
        <p class="filter-hint">La búsqueda consulta múltiples tiendas en tiempo real</p>
      </section>

      <!-- Sort -->
      <section class="filter-section">
        <label for="filter-sort" class="filter-label">Ordenar por</label>
        <select id="filter-sort" class="filter-select">
          <option value="price" ${currentSortBy === 'price' ? 'selected' : ''}>Precio (menor a mayor)</option>
          <option value="price-desc" ${currentSortBy === 'price-desc' ? 'selected' : ''}>Precio (mayor a menor)</option>
          <option value="pricePerMl" ${currentSortBy === 'pricePerMl' ? 'selected' : ''}>Precio/ml (menor a mayor)</option>
          <option value="name" ${currentSortBy === 'name' ? 'selected' : ''}>Nombre (A-Z)</option>
          <option value="brand" ${currentSortBy === 'brand' ? 'selected' : ''}>Marca (A-Z)</option>
          <option value="updatedAt" ${currentSortBy === 'updatedAt' ? 'selected' : ''}>Actualizado recientemente</option>
        </select>
      </section>
    </div>

    <div class="filter-panel__footer">
      <span class="results-count" id="results-count">0 perfumes</span>
    </div>
  `;

  // Event listeners
  const queryInput = panel.querySelector('#filter-query') as HTMLInputElement;
  const liveSearchBtn = panel.querySelector('#live-search-btn') as HTMLButtonElement;
  const sortSelect = panel.querySelector('#filter-sort') as HTMLSelectElement;

  // Debounced search on input
  queryInput?.addEventListener('input', (e) => {
    const target = e.target as HTMLInputElement;
    debouncedSearch(target.value.trim() as string);
  });

  // Also search on Enter key
  queryInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const target = e.target as HTMLInputElement;
      onSearch(target.value.trim());
    }
  });

  // Live search button click
  liveSearchBtn?.addEventListener('click', () => {
    const query = queryInput?.value?.trim();
    if (query) {
      onSearch(query);
    }
  });

  // Sort change
  sortSelect?.addEventListener('change', (e) => {
    const target = e.target as HTMLSelectElement;
    const [sortBy, sortOrder] = target.value.split('-');
    const sBy = sortBy as 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt';
    const sOrder = (sortOrder as 'asc' | 'desc') || 'asc';
    currentSortBy = sBy;
    currentSortOrder = sOrder;
    onSortChange(sBy, sOrder);
  });

  // Expose method to update results count
  (panel as any).updateResultsCount = (count: number) => {
    const el = panel.querySelector('#results-count');
    if (el) el.textContent = `${count} perfume${count !== 1 ? 's' : ''}`;
  };

  return panel;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}