/**
 * FilterPanel component - simplified for live search only
 * Search is handled by the global header input; this panel only has sort + results count
 */

import type { UserPreferences } from '../types';

interface FilterPanelOptions {
  onSortChange: (sortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt', sortOrder: 'asc' | 'desc') => void;
  initialSortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt';
  initialSortOrder: 'asc' | 'desc';
  userPrefs: UserPreferences;
}

export function createFilterPanel(options: FilterPanelOptions): HTMLElement {
  const {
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

  panel.innerHTML = `
    <div class="filter-panel__header">
      <h2>Ordenar</h2>
    </div>

    <div class="filter-panel__body">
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
  const sortSelect = panel.querySelector('#filter-sort') as HTMLSelectElement;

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