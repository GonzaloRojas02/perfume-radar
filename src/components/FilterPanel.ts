/**
 * FilterPanel component - simplified for live search only
 * Search is handled by the global header input; this panel only has sort + results count + filters
 */

import type { UserPreferences } from '../types';

type SortOption = 'price' | 'price-desc' | 'pricePerMl' | 'name' | 'brand' | 'updatedAt' | 'favorite_first' | 'trusted_first';

interface FilterPanelOptions {
  onSortChange: (sortBy: SortOption, sortOrder: 'asc' | 'desc') => void;
  onDecantsToggle: (exclude: boolean) => void;
  onSoloEnStockToggle: (checked: boolean) => void;
  onSoloConDescuentoToggle: (checked: boolean) => void;
  onPriceRangeChange: (min: string, max: string) => void;
  onClearFilters: () => void;
  initialSortBy: SortOption;
  initialSortOrder: 'asc' | 'desc';
  initialExcludeDecants: boolean;
  userPrefs: UserPreferences;
}

export function createFilterPanel(options: FilterPanelOptions): HTMLElement {
  const {
    onSortChange,
    onDecantsToggle,
    onSoloEnStockToggle,
    onSoloConDescuentoToggle,
    onPriceRangeChange,
    onClearFilters,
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

  // New filter state (stock / discount / price range)
  let currentSoloEnStock = false;
  let currentSoloConDescuento = false;
  let currentPriceMin = '';
  let currentPriceMax = '';
  let currentExcludeDecants = initialExcludeDecants;

  panel.innerHTML = `
    <div class="filter-panel__header">
      <button class="panel-close-btn" aria-label="Cerrar filtros">×</button>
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
            ${currentExcludeDecants ? 'checked' : ''}
          >
          <span class="filter-toggle__slider"></span>
          <span class="filter-toggle__label">Excluir decants</span>
        </label>
        <p class="filter-hint">Oculta fraccionados, muestras y decants (≤10ml sin indicación de travel/mini)</p>
      </section>

      <!-- Solo en stock -->
      <section class="filter-section">
        <label class="filter-toggle" for="filter-solo-en-stock">
          <input
            type="checkbox"
            id="filter-solo-en-stock"
            class="filter-toggle__input"
          >
          <span class="filter-toggle__slider"></span>
          <span class="filter-toggle__label">Solo en stock</span>
        </label>
        <p class="filter-hint">Oculta ofertas sin stock y oculta la tarjeta si no queda ninguna oferta en stock.</p>
      </section>

      <!-- Solo con descuento -->
      <section class="filter-section">
        <label class="filter-toggle" for="filter-solo-con-descuento">
          <input
            type="checkbox"
            id="filter-solo-con-descuento"
            class="filter-toggle__input"
          >
          <span class="filter-toggle__slider"></span>
          <span class="filter-toggle__label">Solo con descuento</span>
        </label>
        <p class="filter-hint">Muestra tarjetas con al menos una oferta con descuento real (precio anterior o descuento).</p>
      </section>

      <!-- Rango de precio -->
      <section class="filter-section">
        <label class="filter-label" for="filter-price-min">Rango de precio</label>
        <div class="filter-range">
          <input type="number" id="filter-price-min" class="filter-input filter-input--sm" placeholder="Mín" aria-label="Precio mínimo (ARS)">
          <span class="filter-range__sep">–</span>
          <input type="number" id="filter-price-max" class="filter-input filter-input--sm" placeholder="Máx" aria-label="Precio máximo (ARS)">
        </div>
        <p class="filter-hint">Filtra por el precio mínimo visible de la tarjeta (ARS).</p>
      </section>

      <!-- Limpiar filtros -->
      <div class="filter-section" id="clear-filters-section" style="display: none;">
        <button type="button" class="btn btn--ghost btn--sm" id="btn-clear-filters">Limpiar filtros</button>
      </div>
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
      const sBy = sortBy as SortOption;
      const sOrder = (sortOrder as 'asc' | 'desc') || 'asc';
      currentSortBy = sBy;
      currentSortOrder = sOrder;
      onSortChange(sBy, sOrder);
    }
  });

  // Decants filter change
  decantsCheckbox?.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement;
    currentExcludeDecants = target.checked;
    onDecantsToggle(target.checked);
    updateClearButtonVisibility();
  });

  // New: Solo en stock toggle
  const soloEnStockCheckbox = panel.querySelector('#filter-solo-en-stock') as HTMLInputElement;
  soloEnStockCheckbox?.addEventListener('change', (e) => {
    currentSoloEnStock = (e.target as HTMLInputElement).checked;
    onSoloEnStockToggle(currentSoloEnStock);
    updateClearButtonVisibility();
  });

  // New: Solo con descuento toggle
  const soloConDescuentoCheckbox = panel.querySelector('#filter-solo-con-descuento') as HTMLInputElement;
  soloConDescuentoCheckbox?.addEventListener('change', (e) => {
    currentSoloConDescuento = (e.target as HTMLInputElement).checked;
    onSoloConDescuentoToggle(currentSoloConDescuento);
    updateClearButtonVisibility();
  });

  // New: Rango de precio inputs
  const priceMinInput = panel.querySelector('#filter-price-min') as HTMLInputElement;
  const priceMaxInput = panel.querySelector('#filter-price-max') as HTMLInputElement;
  priceMinInput?.addEventListener('change', (e) => {
    currentPriceMin = (e.target as HTMLInputElement).value;
    onPriceRangeChange(currentPriceMin, currentPriceMax);
    updateClearButtonVisibility();
  });
  priceMaxInput?.addEventListener('change', (e) => {
    currentPriceMax = (e.target as HTMLInputElement).value;
    onPriceRangeChange(currentPriceMin, currentPriceMax);
    updateClearButtonVisibility();
  });

  // Limpiar filtros button
  const clearFiltersBtn = panel.querySelector('#btn-clear-filters') as HTMLButtonElement;
  clearFiltersBtn?.addEventListener('click', () => {
    clearFilterControls();
  });

  // Helper functions
  function updateClearButtonVisibility(): void {
    const section = panel.querySelector('#clear-filters-section') as HTMLElement | null;
    if (!section) return;
    const anyActive = currentSoloEnStock || currentSoloConDescuento || currentPriceMin !== '' || currentPriceMax !== '' || currentExcludeDecants;
    section.style.display = anyActive ? '' : 'none';
  }

  function syncFilterControls(): void {
    const soloEnStockCheckbox = panel.querySelector('#filter-solo-en-stock') as HTMLInputElement | null;
    const soloConDescuentoCheckbox = panel.querySelector('#filter-solo-con-descuento') as HTMLInputElement | null;
    const priceMinInput = panel.querySelector('#filter-price-min') as HTMLInputElement | null;
    const priceMaxInput = panel.querySelector('#filter-price-max') as HTMLInputElement | null;
    const decantsCheckbox = panel.querySelector('#filter-exclude-decants') as HTMLInputElement | null;

    if (soloEnStockCheckbox) soloEnStockCheckbox.checked = currentSoloEnStock;
    if (soloConDescuentoCheckbox) soloConDescuentoCheckbox.checked = currentSoloConDescuento;
    if (priceMinInput) priceMinInput.value = currentPriceMin;
    if (priceMaxInput) priceMaxInput.value = currentPriceMax;
    if (decantsCheckbox) decantsCheckbox.checked = currentExcludeDecants;
    updateClearButtonVisibility();
  }

  function clearFilterControls(): void {
    currentSoloEnStock = false;
    currentSoloConDescuento = false;
    currentPriceMin = '';
    currentPriceMax = '';
    currentExcludeDecants = false;
    syncFilterControls();
    onClearFilters();
  }

  // Expose method to update results count
  (panel as any).updateResultsCount = (count: number) => {
    const el = panel.querySelector('#results-count');
    if (el) el.textContent = `${count} perfume${count !== 1 ? 's' : ''}`;
  };

  // Expose resetFilters for external use (e.g., empty state button in App)
  (panel as any).resetFilters = clearFilterControls;

  syncFilterControls();
  return panel;
}