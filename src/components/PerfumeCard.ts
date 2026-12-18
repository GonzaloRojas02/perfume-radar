/**
 * PerfumeCard component - displays a single perfume with price comparison
 */

import type { PerfumeWithPrices, Store, PriceEntry } from '../types';
import {
  formatPrice,
  formatPricePerMl,
  getStoreById,
  getTrustLevelLabel,
  getTrustLevelColor,
  getTrustIcon,
  getAvailabilityLabel,
  getAvailabilityColor,
  getGenderLabel,
} from '../utils/helpers';

interface PerfumeCardOptions {
  onStoreTrustToggle?: (storeId: string) => void;
  onStorePreferredToggle?: (storeId: string) => void;
  showPriceHistory?: boolean;
  userTrustedStoreIds?: string[];
  userPreferredStoreIds?: string[];
}

export function createPerfumeCard(
  perfume: PerfumeWithPrices,
  options: PerfumeCardOptions = {}
): HTMLElement {
  const {
    onStoreTrustToggle,
    onStorePreferredToggle,
    showPriceHistory = false,
    userTrustedStoreIds = [],
    userPreferredStoreIds = [],
  } = options;

  const card = document.createElement('article');
  card.className = 'perfume-card';
  card.dataset.perfumeId = perfume.id;

  // Sort prices: preferred stores first, then trusted, then others, then by price
  const sortedPrices = [...perfume.prices].sort((a, b) => {
    const aPreferred = userPreferredStoreIds.includes(a.storeId);
    const bPreferred = userPreferredStoreIds.includes(b.storeId);
    const aTrusted = userTrustedStoreIds.includes(a.storeId);
    const bTrusted = userTrustedStoreIds.includes(b.storeId);

    if (aPreferred && !bPreferred) return -1;
    if (!aPreferred && bPreferred) return 1;
    if (aTrusted && !bTrusted) return -1;
    if (!aTrusted && bTrusted) return 1;

    // Then by availability (in stock first)
    const aInStock = a.availability === 'in_stock' || a.availability === 'limited';
    const bInStock = b.availability === 'in_stock' || b.availability === 'limited';
    if (aInStock && !bInStock) return -1;
    if (!aInStock && bInStock) return 1;

    // Then by price
    return a.price - b.price;
  });

  const bestPrice = perfume.bestPrice;
  const stats = perfume.stats;

  // Clean fallbacks so optional fields never render as "undefined"
  const concentration = (typeof perfume.concentration === 'string' && perfume.concentration.trim() !== '') ? perfume.concentration : null;
  const genderLabel = (typeof perfume.gender === 'string' && perfume.gender.trim() !== '') ? getGenderLabel(perfume.gender) : null;
  const sizeMlValue = (typeof perfume.sizeMl === 'number' && perfume.sizeMl > 0) ? `${perfume.sizeMl} ml` : null;
  // Simple SVG data URI used as image load failure fallback
  const fallbackImage = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23e0e0e0'/%3E%3C/svg%3E";

  card.innerHTML = `
    <div class="perfume-card__image">
      ${perfume.imageUrl
        ? `<img src="${perfume.imageUrl}" alt="${escapeHtml(perfume.brand)} ${escapeHtml(perfume.name)}" loading="lazy" onerror="this.onerror=null; this.src='${fallbackImage}';">`
        : `<div class="placeholder">${perfume.brand ? escapeHtml(perfume.brand.charAt(0)) : '?'}${perfume.name ? escapeHtml(perfume.name.charAt(0)) : '?'}</div>`}
      ${concentration ? `<span class="perfume-card__concentration">${escapeHtml(concentration)}</span>` : ''}
    </div>

    <div class="perfume-card__content">
      <header class="perfume-card__header">
        <div>
          <h3 class="perfume-card__brand">${escapeHtml(perfume.brand)}</h3>
          <h2 class="perfume-card__name">${escapeHtml(perfume.name)}</h2>
        </div>
        <div class="perfume-card__meta">
          ${sizeMlValue ? `<span class="perfume-card__size">${sizeMlValue}</span>` : ''}
          ${genderLabel ? `<span class="perfume-card__gender">${escapeHtml(genderLabel)}</span>` : ''}
        </div>
      </header>

      ${perfume.family ? `<p class="perfume-card__family">${escapeHtml(perfume.family)}</p>` : ''}

      <div class="perfume-card__best-price">
        ${bestPrice ? `
          <div class="best-price">
            <span class="best-price__label">Mejor precio:</span>
            <span class="best-price__value">${formatPrice(bestPrice.price, bestPrice.currency)}</span>
            ${bestPrice.pricePerMl ? `<span class="best-price__per-ml">${formatPricePerMl(bestPrice.pricePerMl, bestPrice.currency)}</span>` : ''}
            <span class="best-price__store" data-store-id="${bestPrice.storeId}">
              ${getStoreById(bestPrice.storeId)?.name || bestPrice.storeId}
            </span>
          </div>
        ` : '<p class="no-price">Sin precios disponibles</p>'}
      </div>

      <div class="perfume-card__stats">
        ${stats ? `
          <span class="stat" title="Precio mínimo histórico">
            <span class="stat__label">Min</span>
            <span class="stat__value">${formatPrice(stats.minPrice, stats.currency)}</span>
          </span>
          <span class="stat" title="Precio máximo histórico">
            <span class="stat__label">Max</span>
            <span class="stat__value">${formatPrice(stats.maxPrice, stats.currency)}</span>
          </span>
          <span class="stat" title="Tiendas con stock">
            <span class="stat__label">Tiendas</span>
            <span class="stat__value">${stats.storeCount}</span>
          </span>
          <span class="stat" title="Tiendas de confianza con stock">
            <span class="stat__label">Confianza</span>
            <span class="stat__value">${stats.trustedStoreCount}</span>
          </span>
        ` : ''}
      </div>

      <div class="perfume-card__stores">
        <h4>Precios por tienda</h4>
        <div class="store-price-list">
          ${sortedPrices.map(priceEntry => createStorePriceRow(priceEntry, userTrustedStoreIds, userPreferredStoreIds, onStoreTrustToggle, onStorePreferredToggle)).join('')}
        </div>
      </div>

      ${showPriceHistory && perfume.prices.length > 1 ? createPriceHistorySection(perfume) : ''}
    </div>
  `;

  // Add event listeners for trust/preferred toggles
  if (onStoreTrustToggle) {
    card.querySelectorAll('.btn-trust-toggle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const storeId = (e.currentTarget as HTMLElement).dataset.storeId!;
        onStoreTrustToggle(storeId);
      });
    });
  }

  if (onStorePreferredToggle) {
    card.querySelectorAll('.btn-preferred-toggle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const storeId = (e.currentTarget as HTMLElement).dataset.storeId!;
        onStorePreferredToggle(storeId);
      });
    });
  }

  return card;
}

function createStorePriceRow(
  price: PriceEntry,
  trustedStoreIds: string[],
  preferredStoreIds: string[],
  onTrustToggle?: (storeId: string) => void,
  onPreferredToggle?: (storeId: string) => void
): string {
  const store = getStoreById(price.storeId);
  if (!store) return '';

  const isTrusted = trustedStoreIds.includes(price.storeId);
  const isPreferred = preferredStoreIds.includes(price.storeId);
  const trustColor = getTrustLevelColor(store.trustLevel);
  const availColor = getAvailabilityColor(price.availability);

  const promoBadge = price.isPromotion && price.originalPrice
    ? `<span class="promo-badge">-${Math.round((1 - price.price / price.originalPrice) * 100)}%</span>`
    : '';

  const originalPriceHtml = price.isPromotion && price.originalPrice
    ? `<span class="original-price">${formatPrice(price.originalPrice, price.currency)}</span>`
    : '';

  return `
    <div class="store-price-row ${isPreferred ? 'preferred' : ''} ${price.availability === 'out_of_stock' ? 'out-of-stock' : ''}" data-store-id="${price.storeId}">
      <div class="store-info">
        <div class="store-header">
          <span class="store-name">${escapeHtml(store.name)}</span>
          <div class="store-badges">
            ${isPreferred ? '<span class="badge badge--preferred" title="Tienda preferida">★</span>' : ''}
            <span class="badge badge--trust ${trustColor}" title="${getTrustLevelLabel(store.trustLevel)}">
              ${getTrustIcon(store.trustLevel)}
            </span>
          </div>
        </div>
        <div class="store-meta">
          <span class="availability ${availColor}">${getAvailabilityLabel(price.availability)}</span>
          ${promoBadge}
        </div>
      </div>

      <div class="store-price">
        ${originalPriceHtml}
        <span class="current-price">${formatPrice(price.price, price.currency)}</span>
        ${price.pricePerMl ? `<span class="price-per-ml">${formatPricePerMl(price.pricePerMl, price.currency)}</span>` : ''}
      </div>

      <div class="store-actions">
        ${onTrustToggle ? `
          <button class="btn-icon btn-trust-toggle ${isTrusted ? 'active' : ''}" data-store-id="${price.storeId}" title="${isTrusted ? 'Quitar de confianza' : 'Marcar como de confianza'}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
          </button>
        ` : ''}
        ${onPreferredToggle ? `
          <button class="btn-icon btn-preferred-toggle ${isPreferred ? 'active' : ''}" data-store-id="${price.storeId}" title="${isPreferred ? 'Quitar como preferida' : 'Marcar como preferida'}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
          </button>
        ` : ''}
        <a href="${price.productUrl}" target="_blank" rel="noopener noreferrer" class="btn-icon btn-visit" title="Ver en tienda">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
      </div>
    </div>
  `;
}

function createPriceHistorySection(perfume: PerfumeWithPrices): string {
  // Group prices by store and show recent history
  const historyByStore = new Map<string, PriceEntry[]>();
  for (const price of perfume.prices) {
    if (!historyByStore.has(price.storeId)) {
      historyByStore.set(price.storeId, []);
    }
    historyByStore.get(price.storeId)!.push(price);
  }

  return `
    <details class="price-history">
      <summary>Ver historial de precios</summary>
      <div class="price-history__content">
        ${Array.from(historyByStore.entries()).map(([storeId, prices]) => {
          const store = getStoreById(storeId);
          const sortedPrices = prices.sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());
          return `
            <div class="store-history">
              <h5>${escapeHtml(store?.name || storeId)}</h5>
              <div class="history-chart" data-prices='${JSON.stringify(sortedPrices.map(p => ({ date: p.recordedAt, price: p.price })))}'>
                ${createMiniChart(sortedPrices)}
              </div>
              <table class="history-table">
                <thead>
                  <tr><th>Fecha</th><th>Precio</th><th>Disponibilidad</th></tr>
                </thead>
                <tbody>
                  ${sortedPrices.slice().reverse().map(p => `
                    <tr>
                      <td>${formatDate(p.recordedAt)}</td>
                      <td>${formatPrice(p.price, p.currency)}</td>
                      <td><span class="availability ${getAvailabilityColor(p.availability)}">${getAvailabilityLabel(p.availability)}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        }).join('')}
      </div>
    </details>
  `;
}

function createMiniChart(prices: PriceEntry[]): string {
  if (prices.length < 2) return '<span class="no-chart">Datos insuficientes</span>';

  const minPrice = Math.min(...prices.map(p => p.price));
  const maxPrice = Math.max(...prices.map(p => p.price));
  const range = maxPrice - minPrice || 1;

  const points = prices.map((p, i) => {
    const x = (i / (prices.length - 1)) * 100;
    const y = 100 - ((p.price - minPrice) / range) * 100;
    return `${x},${y}`;
  }).join(' ');

  return `
    <svg class="mini-chart" viewBox="0 0 100 100" preserveAspectRatio="none">
      <polyline fill="none" stroke="var(--color-primary)" stroke-width="2" points="${points}" />
      ${prices.map((p, i) => {
        const x = (i / (prices.length - 1)) * 100;
        const y = 100 - ((p.price - minPrice) / range) * 100;
        return `<circle cx="${x}" cy="${y}" r="3" fill="var(--color-primary)" />`;
      }).join('')}
    </svg>
  `;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}