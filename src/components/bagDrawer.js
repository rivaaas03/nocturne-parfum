/**
 * NOCTURNE PARFUM — Slide-over Bag Drawer Component
 * Manages rendered bag items, USDT savings progress bar, dual totals,
 * Bs. replacement-rate note, and WhatsApp checkout handoff.
 */

import { escapeHtml, formatUsd, formatBs, formatRate, resolvePricing, bindImageFallbacks } from '../utils.js';

const SAVINGS_GOAL_USD = 20;

export function renderBagDrawer(elements, items, meta, handlers) {
  const {
    listEl,
    totalUsdtEl,
    totalEuroEl,
    totalBsEl,
    totalSavingsEl,
    savingsTextEl,
    savingsValEl,
    savingsFillEl,
    disclaimerEl,
    navBadgeEl,
    checkoutBtn,
    clearBtn,
  } = elements;

  const tasaUsdt = Number(meta?.tasa_usdt) || 1100;
  const tasaEuroBcv = Number(meta?.tasa_euro_bcv) || 1015.76;
  const factor = Number(meta?.factor_reposicion) || (tasaUsdt / tasaEuroBcv);

  let totalQty = 0;
  let totalUsdt = 0;
  let totalEuro = 0;

  items.forEach(({ product, qty }) => {
    const price = resolvePricing(product, meta);
    totalQty += qty;
    totalUsdt += price.precio_usdt_efectivo * qty;
    totalEuro += price.precio_euro_bcv * qty;
  });

  const totalSavings = Math.max(0, totalEuro - totalUsdt);
  const totalBs = totalEuro * tasaEuroBcv;

  if (navBadgeEl) navBadgeEl.textContent = String(totalQty);
  if (totalUsdtEl) totalUsdtEl.textContent = formatUsd(totalUsdt);
  if (totalEuroEl) totalEuroEl.textContent = `${formatUsd(totalEuro)} USD`;
  if (totalBsEl) totalBsEl.textContent = `Bs. ${formatBs(totalBs)}`;
  if (totalSavingsEl) totalSavingsEl.textContent = `-${formatUsd(totalSavings)}`;

  const pct = Math.min(100, Math.round((totalSavings / SAVINGS_GOAL_USD) * 100));
  if (savingsFillEl) savingsFillEl.style.width = `${pct}%`;
  if (savingsValEl) savingsValEl.textContent = totalSavings > 0 ? `-${formatUsd(totalSavings)}` : '$0';
  if (savingsTextEl) {
    if (totalQty === 0) {
      savingsTextEl.textContent = 'Agrega una fragancia para activar tu ahorro en USDT';
    } else if (totalSavings >= SAVINGS_GOAL_USD) {
      savingsTextEl.textContent = 'Ahorro máximo editorial alcanzado pagando en USDT';
    } else {
      savingsTextEl.textContent = `Ahorro acumulado en USDT · meta ${formatUsd(SAVINGS_GOAL_USD)}`;
    }
  }

  if (disclaimerEl) {
    disclaimerEl.innerHTML = `
      <strong>Aviso de tasa de reposición del día:</strong> para pagos en Bs., se aplica el factor <span class="tabular">${factor.toFixed(4)}</span> (USDT Bs. <span class="tabular">${formatRate(tasaUsdt)}</span> ÷ Euro BCV Bs. <span class="tabular">${formatRate(tasaEuroBcv)}</span>) garantizando el valor real de reposición.
    `;
  }

  if (checkoutBtn) {
    checkoutBtn.disabled = totalQty === 0;
    checkoutBtn.style.opacity = totalQty === 0 ? '0.5' : '1';
    checkoutBtn.style.cursor = totalQty === 0 ? 'not-allowed' : 'pointer';
  }
  if (clearBtn) {
    clearBtn.hidden = totalQty === 0;
  }

  if (!listEl) return;

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="bag-empty">
        <h4>Tu bolsa está vacía</h4>
        <p>Explora la curaduría de fragancias o realiza el Match Olfativo para encontrar tu próxima firma.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = items
    .map(({ product, qty }) => {
      const price = resolvePricing(product, meta);
      const subUsdt = price.precio_usdt_efectivo * qty;
      const subEuro = price.precio_euro_bcv * qty;
      const fallbackImg = escapeHtml(product.imagen_fallback || 'assets/perfume-oud.jpg');
      const itemSavings = price.ahorro_usdt * qty;
      return `
        <article class="bag-item" data-id="${escapeHtml(product.id)}">
          <img
            class="bag-item-img"
            src="${escapeHtml(product.imagen)}"
            data-fallback="${fallbackImg}"
            alt="${escapeHtml(product.nombre)}"
          />
          <div class="bag-item-info">
            <div class="bag-item-top">
              <div>
                <div class="bag-item-brand">${escapeHtml(product.marca)} · ${escapeHtml(product.volumen)}</div>
                <div class="bag-item-name">${escapeHtml(product.nombre)}</div>
              </div>
              <button type="button" class="bag-remove" data-remove="${escapeHtml(product.id)}" aria-label="Eliminar ${escapeHtml(product.nombre)}">Quitar</button>
            </div>

            <div class="bag-item-bottom">
              <div class="qty-stepper" aria-label="Cantidad">
                <button type="button" data-dec="${escapeHtml(product.id)}" aria-label="Reducir cantidad">−</button>
                <span class="tabular">${qty}</span>
                <button type="button" data-inc="${escapeHtml(product.id)}" aria-label="Aumentar cantidad">+</button>
              </div>
              <div class="bag-item-prices tabular">
                <strong>${formatUsd(subUsdt)} <span style="font-size:0.65rem;color:var(--text-muted);font-weight:400;">USDT</span></strong>
                <small>BCV: ${formatUsd(subEuro)} · Ahorras ${formatUsd(itemSavings)}</small>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  bindImageFallbacks(listEl);

  listEl.querySelectorAll('[data-inc]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onChangeQty(btn.dataset.inc, 1));
  });
  listEl.querySelectorAll('[data-dec]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onChangeQty(btn.dataset.dec, -1));
  });
  listEl.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onRemove(btn.dataset.remove));
  });
}
