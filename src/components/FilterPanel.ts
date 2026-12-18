/**
 * FilterPanel component - simplified for live search only
 * Search is handled by the global header input; this panel only has sort + results count + decants filter
 */

import type { UserPreferences } from '../types';

interface FilterPanelOptions {
  onSortChange: (sortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt' | 'favorite_first' | 'trusted_first', sortOrder: 'asc' | 'desc') => void;
  onDecantsToggle: (exclude: boolean) => void;
  initialSortBy: 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt' | 'favorite_first' | 'trusted_first';
  initialSortOrder: 'asc' | 'desc';
  initialExcludeDecants: boolean;
  userPrefs: UserPreferences;
}

export function createFilterPanel(options: FilterPanelOptions): HTMLElement {
  const {
    onSortChange,
    onDecantsToggle,
    initialSortBy,
    initialSortOrder,
    initialExcludeDecants,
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
      <h2>Ordenar y filtrar</h2>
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
          <option value="favorite_first" ${currentSortBy === 'favorite_first' ? 'selected' : ''}>Favoritos primero</option>
          <option value="trusted_first" ${currentSortBy === 'trusted_first' ? 'selected' : ''}>Confianza primero</option>
        </select>
      </section>

      <!-- Decants filter -->
      <section class="filter-section">
        <label class="filter-toggle" for="filter-exclude-decants">
          <input
            type="checkbox"
            id="filter-exclude-decants"
            class="filter-toggle__input"
            ${initialExcludeDecants ? 'checked' : ''}
          >
          <span class="filter-toggle__slider"></span>
          <span class="filter-toggle__label">Excluir decants</span>
        </label>
        <p class="filter-hint">Oculta fraccionados, muestras y decants (≤10ml sin indicación de travel/mini)</p>
      </section>
    </div>

    <div class="filter-panel__footer">
      <span class="results-count" id="results-count">0 perfumes</span>
    </div>
  `;

  // Event listeners
  const sortSelect = panel.querySelector('#filter-sort') as HTMLSelectElement;
  const decantsCheckbox = panel.querySelector('#filter-exclude-decants') as HTMLInputElement;

  // Sort change
  sortSelect?.addEventListener('change', (e) => {
    const target = e.target as HTMLSelectElement;
    const value = target.value;
    // Special sort options without sortOrder (always asc with price tiebreaker)
    if (value === 'favorite_first' || value === 'trusted_first') {
      currentSortBy = value;
      currentSortOrder = 'asc';
      onSortChange(value, 'asc');
    } else {
      const [sortBy, sortOrder] = value.split('-');
      const sBy = sortBy as 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt';
      const sOrder = (sortOrder as 'asc' | 'desc') || 'asc';
      currentSortBy = sBy;
      currentSortOrder = sOrder;
      onSortChange(sBy, sOrder);
    }
  });

  // Decants filter change
  decantsCheckbox?.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement;
    onDecantsToggle(target.checked);
  });

  // Expose method to update results count
  (panel as any).updateResultsCount = (count: number) => {
    const el = panel.querySelector('#results-count');
    if (el) el.textContent = `${count} perfume${count !== 1 ? 's' : ''}`;
  };

  return panel;
}