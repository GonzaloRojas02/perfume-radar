/**
 * PerfumeCard component - displays a single perfume with price comparison
 */

import type { PerfumeWithPrices, Store, PriceEntry, ProductVariant } from '../types';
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

// Helper to collect all unique variants across all price entries for a perfume
function collectAllVariants(prices: PriceEntry[]): ProductVariant[] {
  const variantMap = new Map<number, ProductVariant>();
  for (const price of prices) {
    if (price.variants) {
      for (const variant of price.variants) {
        // Keep the first variant we see for each ml (they should have same label)
        if (!variantMap.has(variant.ml)) {
          variantMap.set(variant.ml, variant);
        }
      }
    }
  }
  return Array.from(variantMap.values()).sort((a, b) => a.ml - b.ml);
}

// Helper to find variant by ml in a price entry's variants
function findVariantByMl(price: PriceEntry, ml: number): ProductVariant | undefined {
  return price.variants?.find(v => v.ml === ml);
}

// Helper to update a price entry with variant data
function updatePriceEntryWithVariant(price: PriceEntry, variant: ProductVariant): PriceEntry {
  return {
    ...price,
    price: variant.price,
    originalPrice: variant.originalPrice ?? price.originalPrice,
    availability: variant.availability,
    isPromotion: variant.isPromotion,
    discount: variant.discount ?? price.discount,
    productUrl: variant.productUrl || price.productUrl,
    transferPrice: variant.transferPrice ?? price.transferPrice,
    pricePerMl: variant.pricePerMl ?? (variant.ml > 0 ? variant.price / variant.ml : price.pricePerMl),
    selectedVariantMl: variant.ml,
  };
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

  // Collect all unique variants across all price entries
  const allVariants = collectAllVariants(sortedPrices);
  const hasVariants = allVariants.length > 1;

  // Determine initial selected variant ml:
  // 1. Check if any priceEntry has selectedVariantMl (from global filter)
  // 2. Otherwise use perfume.sizeMl
  // 3. Otherwise use first variant's ml
  let currentVariantMl = sortedPrices.find(p => p.selectedVariantMl)?.selectedVariantMl
    ?? (perfume.sizeMl > 0 ? perfume.sizeMl : (allVariants[0]?.ml ?? 0));

  // Clean fallbacks so optional fields never render as "undefined"
  const concentration = (typeof perfume.concentration === 'string' && perfume.concentration.trim() !== '') ? perfume.concentration : null;
  const genderLabel = (typeof perfume.gender === 'string' && perfume.gender.trim() !== '') ? getGenderLabel(perfume.gender) : null;
  const sizeMlValue = (typeof perfume.sizeMl === 'number' && perfume.sizeMl > 0) ? `${perfume.sizeMl} ml` : null;
  // Hide brand label when empty or placeholder 'Unknown' so cards don't render a fake brand
  const showBrand = typeof perfume.brand === 'string' && perfume.brand.trim() !== '' && perfume.brand.toLowerCase() !== 'unknown';
  // Simple SVG data URI used as image load failure fallback
  const fallbackImage = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23e0e0e0'/%3E%3C/svg%3E";

  // Full name for tooltip (handles long Parfumerie SKUs/sets)
  const fullName = `${perfume.brand} ${perfume.name}`.trim();

  // Build variant pills HTML
  const variantPillsHtml = hasVariants ? `
    <div class="perfume-card__variants" role="group" aria-label="Tamaños disponibles">
      ${allVariants.map(v => `
        <button
          type="button"
          class="perfume-card__variant-pill ${v.ml === currentVariantMl ? 'active' : ''}"
          data-ml="${v.ml}"
          aria-pressed="${v.ml === currentVariantMl}"
          title="${v.label}"
        >
          ${v.ml}ml
        </button>
      `).join('')}
    </div>
  ` : '';

  card.innerHTML = `
    <div class="perfume-card__image">
      ${perfume.imageUrl
        ? `<img src="${perfume.imageUrl}" alt="${escapeHtml(fullName)}" loading="lazy" onerror="this.onerror=null; this.src='${fallbackImage}';">`
        : `<div class="placeholder">${perfume.brand ? escapeHtml(perfume.brand.charAt(0)) : '?'}${perfume.name ? escapeHtml(perfume.name.charAt(0)) : '?'}</div>`}
      ${concentration ? `<span class="perfume-card__concentration">${escapeHtml(concentration)}</span>` : ''}
    </div>

    <div class="perfume-card__content">
      <header class="perfume-card__header">
        <div class="perfume-card__identity">
          ${showBrand ? `<h3 class="perfume-card__brand">${escapeHtml(perfume.brand)}</h3>` : ''}
          <div class="perfume-card__name-row">
            <h2 class="perfume-card__name line-clamp-2" title="${escapeHtml(fullName)}">${escapeHtml(perfume.name)}</h2>
            ${variantPillsHtml}
          </div>
        </div>
        <div class="perfume-card__meta">
          ${sizeMlValue ? `<span class="perfume-card__size" data-size-ml="${perfume.sizeMl}">${sizeMlValue}</span>` : ''}
          ${genderLabel ? `<span class="perfume-card__gender">${escapeHtml(genderLabel)}</span>` : ''}
        </div>
      </header>

      ${perfume.family ? `<p class="perfume-card__family">${escapeHtml(perfume.family)}</p>` : ''}

      <div class="perfume-card__stores">
        <div class="store-price-list">
          ${sortedPrices.map(priceEntry => createStorePriceRow(priceEntry, userTrustedStoreIds, userPreferredStoreIds, onStoreTrustToggle, onStorePreferredToggle)).join('')}
        </div>
      </div>

      ${showPriceHistory && perfume.prices.length > 1 ? createPriceHistorySection(perfume) : ''}
    </div>
  `;

  // Variant pill click handlers
  if (hasVariants) {
    const variantPills = card.querySelectorAll<HTMLButtonElement>('.perfume-card__variant-pill');
    const sizeEl = card.querySelector('.perfume-card__size') as HTMLElement | null;

    variantPills.forEach(pill => {
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = e.currentTarget as HTMLButtonElement;
        const ml = parseInt(target.dataset.ml || '0', 10);
        if (ml === currentVariantMl) return;

        currentVariantMl = ml;

        // Update active pill
        variantPills.forEach(p => {
          p.classList.toggle('active', parseInt(p.dataset.ml || '0', 10) === ml);
          p.setAttribute('aria-pressed', (parseInt(p.dataset.ml || '0', 10) === ml).toString());
        });

        // Update size pill in meta
        if (sizeEl) {
          sizeEl.textContent = `${ml} ml`;
          sizeEl.dataset.sizeMl = String(ml);
        }

        // Update each store price row with the selected variant's data
        const storeRows = card.querySelectorAll('.store-price-row');
        sortedPrices.forEach((priceEntry, index) => {
          const row = storeRows[index] as HTMLElement;
          if (!row) return;

          const variant = findVariantByMl(priceEntry, ml);
          if (!variant) return;

          const updatedPrice = updatePriceEntryWithVariant(priceEntry, variant);

          // Update price display
          const currentPriceEl = row.querySelector('.current-price');
          if (currentPriceEl) {
            currentPriceEl.textContent = formatPrice(updatedPrice.price, updatedPrice.currency);
          }

          // Update original price (promo)
          const originalPriceEl = row.querySelector('.original-price');
          const promoBadge = row.querySelector('.promo-badge');
          if (updatedPrice.isPromotion && updatedPrice.originalPrice) {
            if (!originalPriceEl) {
              // Add original price before current price
              const priceContainer = row.querySelector('.store-price');
              if (priceContainer) {
                priceContainer.insertAdjacentHTML('afterbegin', `<span class="original-price">${formatPrice(updatedPrice.originalPrice, updatedPrice.currency)}</span>`);
              }
            } else {
              originalPriceEl.textContent = formatPrice(updatedPrice.originalPrice, updatedPrice.currency);
            }
            if (!promoBadge) {
              const metaContainer = row.querySelector('.store-meta');
              if (metaContainer) {
                metaContainer.insertAdjacentHTML('afterbegin', `<span class="promo-badge">-${Math.round((1 - updatedPrice.price / updatedPrice.originalPrice) * 100)}%</span>`);
              }
            } else {
              promoBadge.textContent = `-${Math.round((1 - updatedPrice.price / updatedPrice.originalPrice) * 100)}%`;
            }
          } else {
            if (originalPriceEl) originalPriceEl.remove();
            if (promoBadge) promoBadge.remove();
          }

          // Update availability
          const availEl = row.querySelector('.availability');
          if (availEl) {
            availEl.textContent = getAvailabilityLabel(updatedPrice.availability);
            availEl.className = `availability ${getAvailabilityColor(updatedPrice.availability)}`;
          }

          // Update price per ml
          const pricePerMlEl = row.querySelector('.price-per-ml');
          if (pricePerMlEl && updatedPrice.pricePerMl) {
            pricePerMlEl.textContent = formatPricePerMl(updatedPrice.pricePerMl, updatedPrice.currency);
          } else if (pricePerMlEl) {
            pricePerMlEl.remove();
          }

          // Update external link href
          const visitLink = row.querySelector('.btn-visit') as HTMLAnchorElement;
          if (visitLink && updatedPrice.productUrl) {
            visitLink.href = updatedPrice.productUrl;
          }

          // Update row class for out-of-stock
          if (updatedPrice.availability === 'out_of_stock') {
            row.classList.add('out-of-stock');
          } else {
            row.classList.remove('out-of-stock');
          }
        });
      });
    });
  }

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
  const availColor = getAvailabilityColor(price.availability);

  const promoBadge = price.isPromotion && price.originalPrice
    ? `<span class="promo-badge">-${Math.round((1 - price.price / price.originalPrice) * 100)}%</span>`
    : '';

  const originalPriceHtml = price.isPromotion && price.originalPrice
    ? `<span class="original-price">${formatPrice(price.originalPrice, price.currency)}</span>`
    : '';

  return `
    <div class="store-price-row ${isPreferred ? 'preferred' : ''} ${price.availability === 'out_of_stock' ? 'out-of-stock' : ''}" data-store-id="${price.storeId}">
      <div class="store-price-top">
        <div class="store-info">
          <span class="store-name">${escapeHtml(store.name)}</span>
        </div>

        <div class="store-actions">
          ${onTrustToggle ? `
            <button type="button" class="btn-icon btn-trust-toggle ${isTrusted ? 'active' : ''}" data-store-id="${price.storeId}" aria-pressed="${isTrusted}" aria-label="${isTrusted ? 'Quitar de confianza' : 'Marcar como de confianza'}" title="${isTrusted ? 'Quitar de confianza' : 'Marcar como de confianza'}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
            </button>
          ` : ''}
          ${onPreferredToggle ? `
            <button type="button" class="btn-icon btn-preferred-toggle ${isPreferred ? 'active' : ''}" data-store-id="${price.storeId}" aria-pressed="${isPreferred}" aria-label="${isPreferred ? 'Quitar como preferida' : 'Marcar como preferida'}" title="${isPreferred ? 'Quitar como preferida' : 'Marcar como preferida'}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
            </button>
          ` : ''}
          <a href="${price.productUrl}" target="_blank" rel="noopener noreferrer" class="btn-icon btn-visit" title="Ver en tienda">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
          </a>
        </div>
      </div>

      <div class="store-price-bottom">
        <div class="store-meta">
          <span class="availability ${availColor}">${getAvailabilityLabel(price.availability)}</span>
          ${promoBadge}
          ${price.pricePerMl ? `<span class="price-per-ml">${formatPricePerMl(price.pricePerMl, price.currency)}</span>` : ''}
        </div>

        <div class="store-price">
          ${originalPriceHtml}
          <span class="current-price">${formatPrice(price.price, price.currency)}</span>
        </div>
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