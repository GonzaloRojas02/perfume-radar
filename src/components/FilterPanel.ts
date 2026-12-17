/**
 * FilterPanel component - handles all filtering UI
 */

import type { PerfumeFilters, PerfumeWithPrices, Store, UserPreferences, Concentration, Gender } from '../types';
import {
  getUniqueBrands,
  getUniqueConcentrations,
  getUniqueSizes,
  getPriceRange,
  debounce,
} from '../utils/helpers';

interface FilterPanelOptions {
  onFiltersChange: (filters: PerfumeFilters) => void;
  onReset: () => void;
  initialFilters: PerfumeFilters;
  perfumes: PerfumeWithPrices[];
  stores: Store[];
  userPrefs: UserPreferences;
  onLiveSearch?: (query: string) => Promise<void>;
}

export function createFilterPanel(options: FilterPanelOptions): HTMLElement {
  const {
    onFiltersChange,
    onReset,
    initialFilters,
    perfumes,
    stores,
    userPrefs,
  } = options;

  const panel = document.createElement('aside');
  panel.className = 'filter-panel';
  panel.id = 'filter-panel';

  // Compute filter options from data
  const brands = getUniqueBrands(perfumes);
  const concentrations = getUniqueConcentrations(perfumes) as Concentration[];
  const sizes = getUniqueSizes(perfumes);
  const priceRange = getPriceRange(perfumes);
  const genders: Gender[] = ['Men', 'Women', 'Unisex'];

  // Current filters state
  let currentFilters = { ...initialFilters };

  const debouncedOnChange = debounce((...args: unknown[]) => {
    const filters = args[0] as PerfumeFilters;
    currentFilters = filters;
    onFiltersChange(filters);
  }, 300);

  panel.innerHTML = `
    <div class="filter-panel__header">
      <h2>Filtros</h2>
      <button class="btn btn--ghost btn--sm" id="reset-filters" title="Restablecer filtros">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M21 12v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>
        Restablecer
      </button>
    </div>

    <div class="filter-panel__body">
      <!-- Search -->
      <section class="filter-section">
        <label for="filter-query" class="filter-label">Buscar</label>
        <div class="filter-search-row">
          <input
            type="search"
            id="filter-query"
            class="filter-input"
            placeholder="Marca, nombre..."
            value="${escapeHtml(currentFilters.query || '')}"
          >
          ${options.onLiveSearch ? `
            <button type="button" class="btn btn--primary btn--sm" id="live-search-btn" title="Buscar en vivo en Bagliore">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
              Buscar en vivo
            </button>
          ` : ''}
        </div>
      </section>

      <!-- Brand -->
      <section class="filter-section">
        <label class="filter-label">Marca</label>
        <select id="filter-brand" class="filter-select">
          <option value="">Todas las marcas</option>
          ${brands.map(b => `<option value="${escapeHtml(b)}" ${currentFilters.brand === b ? 'selected' : ''}>${escapeHtml(b)}</option>`).join('')}
        </select>
      </section>

      <!-- Concentration -->
      <section class="filter-section">
        <label class="filter-label">Concentración</label>
        <div class="filter-chips" id="filter-concentration">
          ${concentrations.map(c => `
            <label class="chip ${currentFilters.concentration?.includes(c) ? 'active' : ''}">
              <input type="checkbox" value="${escapeHtml(c)}" ${currentFilters.concentration?.includes(c) ? 'checked' : ''}>
              ${escapeHtml(c)}
            </label>
          `).join('')}
        </div>
      </section>

      <!-- Size Range -->
      <section class="filter-section">
        <label class="filter-label">Tamaño (ml)</label>
        <div class="filter-range">
          <input
            type="number"
            id="filter-size-min"
            class="filter-input filter-input--sm"
            placeholder="Mín"
            min="${sizes[0] || 0}"
            max="${sizes[sizes.length - 1] || 500}"
            value="${currentFilters.sizeRange?.min || ''}"
          >
          <span>–</span>
          <input
            type="number"
            id="filter-size-max"
            class="filter-input filter-input--sm"
            placeholder="Máx"
            min="${sizes[0] || 0}"
            max="${sizes[sizes.length - 1] || 500}"
            value="${currentFilters.sizeRange?.max || ''}"
          >
        </div>
        <div class="filter-size-presets" id="filter-size-presets">
          ${[30, 50, 75, 100, 125, 200].filter(s => sizes.includes(s)).map(s => `
            <button type="button" class="btn btn--ghost btn--xs size-preset" data-size="${s}">${s}ml</button>
          `).join('')}
        </div>
      </section>

      <!-- Gender -->
      <section class="filter-section">
        <label class="filter-label">Género</label>
        <div class="filter-chips" id="filter-gender">
          ${genders.map(g => `
            <label class="chip ${currentFilters.gender?.includes(g) ? 'active' : ''}">
              <input type="checkbox" value="${g}" ${currentFilters.gender?.includes(g) ? 'checked' : ''}>
              ${g === 'Men' ? 'Hombre' : g === 'Women' ? 'Mujer' : 'Unisex'}
            </label>
          `).join('')}
        </div>
      </section>

      <!-- Price Range -->
      <section class="filter-section">
        <label class="filter-label">Rango de precio (EUR)</label>
        <div class="filter-range">
          <input
            type="number"
            id="filter-price-min"
            class="filter-input filter-input--sm"
            placeholder="Mín"
            min="0"
            max="${priceRange.max}"
            step="5"
            value="${currentFilters.priceRange?.min || ''}"
          >
          <span>–</span>
          <input
            type="number"
            id="filter-price-max"
            class="filter-input filter-input--sm"
            placeholder="Máx"
            min="0"
            max="${priceRange.max}"
            step="5"
            value="${currentFilters.priceRange?.max || ''}"
          >
        </div>
        <div class="filter-price-presets" id="filter-price-presets">
          <button type="button" class="btn btn--ghost btn--xs price-preset" data-max="80000">&lt; $80.000</button>
          <button type="button" class="btn btn--ghost btn--xs price-preset" data-min="80000" data-max="150000">$80.000 - $150.000</button>
          <button type="button" class="btn btn--ghost btn--xs price-preset" data-min="150000" data-max="250000">$150.000 - $250.000</button>
          <button type="button" class="btn btn--ghost btn--xs price-preset" data-min="250000">&gt; $250.000</button>
        </div>
      </section>

      <!-- Toggle Filters -->
      <section class="filter-section">
        <fieldset class="filter-toggles">
          <legend>Opciones</legend>
          <label class="toggle">
            <input type="checkbox" id="filter-trusted-only" ${currentFilters.trustedOnly ? 'checked' : ''}>
            <span class="toggle__slider"></span>
            Solo tiendas de confianza
          </label>
          <label class="toggle">
            <input type="checkbox" id="filter-in-stock-only" ${currentFilters.inStockOnly !== false ? 'checked' : ''}>
            <span class="toggle__slider"></span>
            Solo en stock
          </label>
        </fieldset>
      </section>

      <!-- Sort -->
      <section class="filter-section">
        <label for="filter-sort" class="filter-label">Ordenar por</label>
        <select id="filter-sort" class="filter-select">
          <option value="price" ${currentFilters.sortBy === 'price' ? 'selected' : ''}>Precio (menor a mayor)</option>
          <option value="price-desc" ${currentFilters.sortBy === 'price' && currentFilters.sortOrder === 'desc' ? 'selected' : ''}>Precio (mayor a menor)</option>
          <option value="pricePerMl" ${currentFilters.sortBy === 'pricePerMl' ? 'selected' : ''}>Precio/ml (menor a mayor)</option>
          <option value="name" ${currentFilters.sortBy === 'name' ? 'selected' : ''}>Nombre (A-Z)</option>
          <option value="brand" ${currentFilters.sortBy === 'brand' ? 'selected' : ''}>Marca (A-Z)</option>
          <option value="updatedAt" ${currentFilters.sortBy === 'updatedAt' ? 'selected' : ''}>Actualizado recientemente</option>
        </select>
      </section>
    </div>

    <div class="filter-panel__footer">
      <span class="results-count" id="results-count">0 perfumes</span>
    </div>
  `;

  // Event listeners
  const queryInput = panel.querySelector('#filter-query') as HTMLInputElement;
  queryInput?.addEventListener('input', debouncedHandleQuery);

  const liveSearchBtn = panel.querySelector('#live-search-btn') as HTMLButtonElement;
  liveSearchBtn?.addEventListener('click', handleLiveSearch);

  const brandSelect = panel.querySelector('#filter-brand') as HTMLSelectElement;
  brandSelect?.addEventListener('change', handleSelectChange);

  const concentrationChips = panel.querySelectorAll('#filter-concentration input[type="checkbox"]');
  concentrationChips.forEach(chip => chip.addEventListener('change', handleChipChange));

  const sizeMinInput = panel.querySelector('#filter-size-min') as HTMLInputElement;
  const sizeMaxInput = panel.querySelector('#filter-size-max') as HTMLInputElement;
  sizeMinInput?.addEventListener('change', handleRangeChange);
  sizeMaxInput?.addEventListener('change', handleRangeChange);

  const genderChips = panel.querySelectorAll('#filter-gender input[type="checkbox"]');
  genderChips.forEach(chip => chip.addEventListener('change', handleChipChange));

  const priceMinInput = panel.querySelector('#filter-price-min') as HTMLInputElement;
  const priceMaxInput = panel.querySelector('#filter-price-max') as HTMLInputElement;
  priceMinInput?.addEventListener('change', handleRangeChange);
  priceMaxInput?.addEventListener('change', handleRangeChange);

  const sizePresets = panel.querySelectorAll('.size-preset');
  sizePresets.forEach(btn => btn.addEventListener('click', handleSizePreset));

  const pricePresets = panel.querySelectorAll('.price-preset');
  pricePresets.forEach(btn => btn.addEventListener('click', handlePricePreset));

  const trustedOnlyInput = panel.querySelector('#filter-trusted-only') as HTMLInputElement;
  trustedOnlyInput?.addEventListener('change', handleToggleChange);

  const inStockOnlyInput = panel.querySelector('#filter-in-stock-only') as HTMLInputElement;
  inStockOnlyInput?.addEventListener('change', handleToggleChange);

  const sortSelect = panel.querySelector('#filter-sort') as HTMLSelectElement;
  sortSelect?.addEventListener('change', handleSortChange);

  const resetBtn = panel.querySelector('#reset-filters') as HTMLButtonElement;
  resetBtn?.addEventListener('click', handleReset);

  function debouncedHandleQuery(e: Event) {
    const target = e.target as HTMLInputElement;
    debouncedOnChange({ ...currentFilters, query: target.value });
  }

  function handleSelectChange(e: Event) {
    const target = e.target as HTMLSelectElement;
    debouncedOnChange({ ...currentFilters, brand: target.value || undefined });
  }

  function handleChipChange(e: Event) {
    const target = e.target as HTMLInputElement;
    const section = target.closest('.filter-chips')?.id;

    if (section === 'filter-concentration') {
      const values = Array.from(panel.querySelectorAll('#filter-concentration input:checked'))
        .map(cb => (cb as HTMLInputElement).value) as Concentration[];
      debouncedOnChange({ ...currentFilters, concentration: values.length ? values : undefined });
    } else if (section === 'filter-gender') {
      const values = Array.from(panel.querySelectorAll('#filter-gender input:checked'))
        .map(cb => (cb as HTMLInputElement).value) as Gender[];
      debouncedOnChange({ ...currentFilters, gender: values.length ? values : undefined });
    }
  }

  function handleRangeChange() {
    const sizeMin = sizeMinInput?.value ? parseInt(sizeMinInput.value) : undefined;
    const sizeMax = sizeMaxInput?.value ? parseInt(sizeMaxInput.value) : undefined;
    const priceMin = priceMinInput?.value ? parseInt(priceMinInput.value) : undefined;
    const priceMax = priceMaxInput?.value ? parseInt(priceMaxInput.value) : undefined;

    debouncedOnChange({
      ...currentFilters,
      sizeRange: (sizeMin !== undefined || sizeMax !== undefined) ? { min: sizeMin || 0, max: sizeMax || 9999 } : undefined,
      priceRange: (priceMin !== undefined || priceMax !== undefined) ? { min: priceMin || 0, max: priceMax || 9999 } : undefined,
    });
  }

  function handleSizePreset(e: Event) {
    const btn = e.currentTarget as HTMLButtonElement;
    const size = parseInt(btn.dataset.size || '0');
    sizeMinInput!.value = String(size);
    sizeMaxInput!.value = String(size);
    handleRangeChange();
  }

  function handlePricePreset(e: Event) {
    const btn = e.currentTarget as HTMLButtonElement;
    const min = btn.dataset.min ? parseInt(btn.dataset.min) : undefined;
    const max = btn.dataset.max ? parseInt(btn.dataset.max) : undefined;
    priceMinInput!.value = min !== undefined ? String(min) : '';
    priceMaxInput!.value = max !== undefined ? String(max) : '';
    handleRangeChange();
  }

  function handleToggleChange(e: Event) {
    const target = e.target as HTMLInputElement;
    if (target.id === 'filter-trusted-only') {
      debouncedOnChange({ ...currentFilters, trustedOnly: target.checked });
    } else if (target.id === 'filter-in-stock-only') {
      debouncedOnChange({ ...currentFilters, inStockOnly: target.checked });
    }
  }

  function handleSortChange(e: Event) {
    const target = e.target as HTMLSelectElement;
    const [sortBy, sortOrder] = target.value.split('-');
    debouncedOnChange({
      ...currentFilters,
      sortBy: sortBy as PerfumeFilters['sortBy'],
      sortOrder: (sortOrder as PerfumeFilters['sortOrder']) || 'asc',
    });
  }

  async function handleLiveSearch() {
    const query = queryInput?.value?.trim();
    if (!query) return;

    // Show loading state
    liveSearchBtn!.disabled = true;
    liveSearchBtn!.innerHTML = `
      <svg class="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"/><path d="M12 2a10 10 0 0 1 10 10" stroke-opacity="1"/></svg>
      Buscando...
    `;

    try {
      await options.onLiveSearch!(query);
    } finally {
      liveSearchBtn!.disabled = false;
      liveSearchBtn!.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        Buscar en vivo
      `;
    }
  }

  function handleReset() {
    currentFilters = {};
    onReset();

    // Reset UI
    queryInput!.value = '';
    brandSelect!.value = '';
    panel.querySelectorAll<HTMLInputElement>('#filter-concentration input[type="checkbox"]').forEach(cb => { cb.checked = false; });
    panel.querySelectorAll<HTMLInputElement>('#filter-gender input[type="checkbox"]').forEach(cb => { cb.checked = false; });
    sizeMinInput!.value = '';
    sizeMaxInput!.value = '';
    priceMinInput!.value = '';
    priceMaxInput!.value = '';
    trustedOnlyInput!.checked = false;
    inStockOnlyInput!.checked = true;
    sortSelect!.value = 'price';
  }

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