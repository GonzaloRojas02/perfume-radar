/**
 * StoreManager component - manage trusted and preferred stores
 */

import type { Store, UserPreferences } from '../types';
import {
  getTrustLevelLabel,
  getTrustLevelColor,
  getTrustIcon,
  toggleStoreTrust,
  toggleStorePreferred,
  toggleStoreVisible,
  saveUserPreferences,
} from '../utils/helpers';

interface StoreManagerOptions {
  stores: Store[];
  userPrefs: UserPreferences;
  onPrefsChange: (prefs: UserPreferences) => void;
  onVisibilityChange?: () => void; // Callback when visibility changes to re-filter results
}

export function createStoreManager(options: StoreManagerOptions): HTMLElement & { refresh: (prefs: UserPreferences) => void } {
  const { stores, userPrefs, onPrefsChange, onVisibilityChange } = options;

  const panel = document.createElement('aside');
  panel.className = 'store-manager';
  panel.id = 'store-manager';

  let currentPrefs = { ...userPrefs };

  panel.innerHTML = `
    <div class="store-manager__header">
      <h2>Mis tiendas</h2>
      <p class="store-manager__subtitle">Marca tus tiendas de confianza, preferidas y visibles</p>
    </div>

    <div class="store-manager__body">
      <ul class="store-list" id="store-list">
        ${stores.map(store => createStoreRow(store, currentPrefs)).join('')}
      </ul>
    </div>

    <div class="store-manager__footer">
      <p class="store-manager__legend">
        <span class="legend-item"><span class="badge badge--trust trust-trusted">${getTrustIcon('trusted')}</span> De confianza</span>
        <span class="legend-item"><span class="badge badge--trust trust-verified">${getTrustIcon('verified')}</span> Verificada</span>
        <span class="legend-item"><span class="badge badge--trust trust-unverified">${getTrustIcon('unverified')}</span> No verificada</span>
        <span class="legend-item"><span class="badge badge--preferred">★</span> Preferida</span>
        <span class="legend-item"><span class="badge badge--visible">👁</span> Visible</span>
      </p>
    </div>
  `;

  // Event delegation for store actions
  const list = panel.querySelector('#store-list')!;
  list.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>('.store-row');
    if (!row) return;

    const storeId = row.dataset.storeId!;
    const store = stores.find(s => s.id === storeId);
    if (!store) return;

    if (target.closest('.btn-trust')) {
      currentPrefs = toggleStoreTrust(currentPrefs, storeId);
      onPrefsChange(currentPrefs);
      updateStoreRow(row, store, currentPrefs);
    } else if (target.closest('.btn-preferred')) {
      currentPrefs = toggleStorePreferred(currentPrefs, storeId);
      onPrefsChange(currentPrefs);
      updateStoreRow(row, store, currentPrefs);
    } else if (target.closest('.btn-visible')) {
      currentPrefs = toggleStoreVisible(currentPrefs, storeId);
      onPrefsChange(currentPrefs);
      updateStoreRow(row, store, currentPrefs);
      onVisibilityChange?.(); // Notify to re-filter results
    }
  });

  function createStoreRow(store: Store, prefs: UserPreferences): string {
    const isTrusted = prefs.trustedStoreIds.includes(store.id);
    const isPreferred = prefs.preferredStoreIds.includes(store.id);
    const isVisible = prefs.visibleStoreIds?.includes(store.id) ?? true; // Default true for backwards compatibility
    const trustColor = getTrustLevelColor(store.trustLevel);

    return `
      <li class="store-row ${isPreferred ? 'preferred' : ''} ${!isVisible ? 'hidden' : ''}" data-store-id="${store.id}">
        <div class="store-info">
          <div class="store-avatar">
            ${store.name.charAt(0)}
          </div>
          <div class="store-details">
            <span class="store-name">${escapeHtml(store.name)}</span>
            <span class="store-url">${escapeHtml(store.baseUrl.replace(/^https?:\/\//, ''))}</span>
          </div>
        </div>

        <div class="store-badges">
          <span class="badge badge--trust ${trustColor}" title="${getTrustLevelLabel(store.trustLevel)}">
            ${getTrustIcon(store.trustLevel)}
          </span>
          ${isPreferred ? '<span class="badge badge--preferred" title="Tienda preferida">★</span>' : ''}
          ${isVisible ? '<span class="badge badge--visible" title="Visible en resultados">👁</span>' : ''}
        </div>

        <div class="store-actions">
          <button class="btn-icon btn-trust ${isTrusted ? 'active' : ''}" title="${isTrusted ? 'Quitar de confianza' : 'Marcar como de confianza'}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
          </button>
          <button class="btn-icon btn-preferred ${isPreferred ? 'active' : ''}" title="${isPreferred ? 'Quitar como preferida' : 'Marcar como preferida'}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
          </button>
          <button class="btn-icon btn-visible ${isVisible ? 'active' : ''}" title="${isVisible ? 'Ocultar en resultados' : 'Mostrar en resultados'}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              ${isVisible
                ? '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
                : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
              }
            </svg>
          </button>
        </div>
      </li>
    `;
  }

  function updateStoreRow(row: HTMLElement, store: Store, prefs: UserPreferences): void {
    const isTrusted = prefs.trustedStoreIds.includes(store.id);
    const isPreferred = prefs.preferredStoreIds.includes(store.id);
    const isVisible = prefs.visibleStoreIds?.includes(store.id) ?? true;

    row.classList.toggle('preferred', isPreferred);
    row.classList.toggle('hidden', !isVisible);
    row.querySelector('.btn-trust')?.classList.toggle('active', isTrusted);
    row.querySelector('.btn-preferred')?.classList.toggle('active', isPreferred);
    row.querySelector('.btn-visible')?.classList.toggle('active', isVisible);

    // Update visibility badge
    const badgeContainer = row.querySelector('.store-badges') as HTMLElement;
    if (badgeContainer) {
      let visibleBadge = badgeContainer.querySelector('.badge--visible') as HTMLElement | null;
      if (isVisible && !visibleBadge) {
        // Add visible badge
        visibleBadge = document.createElement('span');
        visibleBadge.className = 'badge badge--visible';
        visibleBadge.title = 'Visible en resultados';
        visibleBadge.textContent = '👁';
        badgeContainer.appendChild(visibleBadge);
      } else if (!isVisible && visibleBadge) {
        // Remove visible badge
        visibleBadge.remove();
      }
    }

    // Update visibility button icon
    const visibleBtn = row.querySelector('.btn-visible') as HTMLButtonElement;
    if (visibleBtn) {
      visibleBtn.title = isVisible ? 'Ocultar en resultados' : 'Mostrar en resultados';
      visibleBtn.innerHTML = isVisible
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    }
  }

  // Expose refresh method to update all rows from outside
  (panel as HTMLElement & { refresh: (prefs: UserPreferences) => void }).refresh = (prefs: UserPreferences) => {
    currentPrefs = { ...prefs };
    const list = panel.querySelector('#store-list')!;
    for (const row of list.querySelectorAll('.store-row')) {
      const storeRow = row as HTMLElement;
      const storeId = storeRow.dataset.storeId!;
      const store = stores.find(s => s.id === storeId);
      if (store) {
        updateStoreRow(storeRow, store, currentPrefs);
      }
    }
  };

  return panel as HTMLElement & { refresh: (prefs: UserPreferences) => void };
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}