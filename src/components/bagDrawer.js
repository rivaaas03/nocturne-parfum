/**
 * NOCTURNE PARFUM — Slide-over Bag Drawer Component
 * Manages rendered bag items, USDT savings progress bar, payment methods
 * (USDT Efectivo, Binance Pay, Pago Móvil with editable Bs. rate),
 * copy-to-clipboard fields, required reference validation, and WhatsApp handoff.
 */

import {
  escapeHtml,
  formatUsd,
  formatBs,
  formatRate,
  resolvePricing,
  bindImageFallbacks,
  PAYMENT_DATA,
  MIN_PAYMENT_REF_LENGTH,
  getPaymentMethodInfo,
  parseLocalizedNumber,
  copyTextToClipboard,
  showToast,
} from '../utils.js';

const SAVINGS_GOAL_USD = 20;

function computeTotals(items, meta, checkout = {}) {
  const tasaUsdt = Number(meta?.tasa_usdt) || 1100;
  const defaultEuroRate = Number(meta?.tasa_euro_bcv) || 1015.76;
  const parsedCustom = parseLocalizedNumber(checkout?.customEuroRate);
  const effectiveEuroRate = parsedCustom || defaultEuroRate;
  const factor = Number(meta?.factor_reposicion) || (tasaUsdt / defaultEuroRate);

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
  const totalBs = totalEuro * effectiveEuroRate;

  return {
    tasaUsdt,
    defaultEuroRate,
    effectiveEuroRate,
    isCustomRate: Boolean(parsedCustom && Math.abs(parsedCustom - defaultEuroRate) > 0.001),
    factor,
    totalQty,
    totalUsdt,
    totalEuro,
    totalSavings,
    totalBs,
  };
}

function buildCopyRow(label, value, copyValue = value, rowId = '') {
  const idAttr = rowId ? ` id="${escapeHtml(rowId)}"` : '';
  const valIdAttr = rowId ? ` id="${escapeHtml(rowId)}Value"` : '';
  return `
    <div class="copy-row"${idAttr}>
      <div class="copy-row-text">
        <span class="copy-label">${escapeHtml(label)}</span>
        <strong class="copy-value tabular"${valIdAttr}>${escapeHtml(value)}</strong>
      </div>
      <button type="button" class="copy-btn" data-copy-value="${escapeHtml(copyValue)}" data-copy-label="${escapeHtml(label)}" aria-label="Copiar ${escapeHtml(label)}">
        <span class="copy-btn-text">Copiar</span>
      </button>
    </div>
  `;
}

function bindCopyButtons(containerEl) {
  if (!containerEl) return;
  containerEl.querySelectorAll('[data-copy-value]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const value = btn.dataset.copyValue || '';
      const label = btn.dataset.copyLabel || 'dato';
      const ok = await copyTextToClipboard(value);
      const textEl = btn.querySelector('.copy-btn-text');
      if (ok) {
        btn.classList.add('is-copied');
        if (textEl) textEl.textContent = 'Copiado';
        showToast(`${label} copiado`);
        setTimeout(() => {
          btn.classList.remove('is-copied');
          if (textEl) textEl.textContent = 'Copiar';
        }, 1800);
      } else {
        showToast(`No se pudo copiar ${label.toLowerCase()}`);
      }
    });
  });
}

function renderPaymentDetails(detailsEl, methodInfo, totals, handlers) {
  if (!detailsEl) return;

  if (methodInfo.id === 'binance_pay') {
    const bp = PAYMENT_DATA.binance_pay;
    detailsEl.innerHTML = `
      <div class="payment-card">
        <div class="payment-card-head">
          <span>Datos Binance Pay (USDT)</span>
          <strong class="tabular">${formatUsd(totals.totalUsdt)} USDT</strong>
        </div>
        <div class="copy-list">
          ${buildCopyRow('Alias', bp.alias)}
          ${buildCopyRow('ID de usuario', bp.userId)}
          ${buildCopyRow('Correo', bp.email)}
        </div>
        <p class="payment-note">
          Confirma que el <strong>Pay ID ${escapeHtml(bp.userId)}</strong> (${escapeHtml(bp.alias)}) coincida en la ventana de Binance antes de transferir.
        </p>
      </div>
    `;
    bindCopyButtons(detailsEl);
    return;
  }

  if (methodInfo.id === 'pago_movil') {
    const pm = PAYMENT_DATA.pago_movil;
    const rateInputVal = totals.effectiveEuroRate.toFixed(2);
    const bsNumeric = totals.totalBs.toFixed(2);
    detailsEl.innerHTML = `
      <div class="payment-card">
        <div class="payment-card-head">
          <span>Datos Pago Móvil (Bs.)</span>
          <strong class="tabular" id="pmHeadBs">Bs. ${formatBs(totals.totalBs)}</strong>
        </div>
        <div class="rate-editor">
          <div class="rate-editor-top">
            <label for="bagBsRateInput">Tasa Bs./USD (Ref. Euro BCV)</label>
            <button type="button" class="rate-reset-btn" id="btnResetBsRate"${totals.isCustomRate ? '' : ' hidden'}>Restablecer</button>
          </div>
          <div class="rate-input-wrap">
            <span class="rate-prefix">Bs.</span>
            <input
              type="text"
              id="bagBsRateInput"
              class="rate-input tabular"
              inputmode="decimal"
              autocomplete="off"
              value="${escapeHtml(rateInputVal)}"
              aria-label="Tasa Bs. editable para calcular Pago Móvil"
            />
          </div>
          <p class="rate-formula tabular" id="pmRateFormula">
            Ref. BCV ${formatUsd(totals.totalEuro)} × Bs. ${formatRate(totals.effectiveEuroRate)} = Bs. ${formatBs(totals.totalBs)}
          </p>
        </div>
        <div class="copy-list">
          ${buildCopyRow('Banco', pm.bank)}
          ${buildCopyRow('Teléfono', pm.phone)}
          ${buildCopyRow('CI / RIF', pm.idNumber)}
          ${buildCopyRow('Titular', pm.holder)}
          ${buildCopyRow('Monto estimado', `Bs. ${formatBs(totals.totalBs)}`, bsNumeric, 'pmAmountRow')}
        </div>
      </div>
    `;

    bindCopyButtons(detailsEl);

    const rateInput = detailsEl.querySelector('#bagBsRateInput');
    const resetBtn = detailsEl.querySelector('#btnResetBsRate');
    if (rateInput) {
      rateInput.addEventListener('input', () => {
        handlers?.onChangeEuroRate?.(rateInput.value);
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const defaultStr = totals.defaultEuroRate.toFixed(2);
        if (rateInput) rateInput.value = defaultStr;
        handlers?.onChangeEuroRate?.('');
      });
    }
    return;
  }

  // USDT Efectivo
  detailsEl.innerHTML = `
    <div class="payment-card is-cash">
      <div class="payment-card-head">
        <span>USDT Efectivo / Divisa</span>
        <strong class="tabular">${formatUsd(totals.totalUsdt)} USD</strong>
      </div>
      <p class="payment-note is-neutral">
        Aplicas al precio directo más bajo (<strong class="tabular">${formatUsd(totals.totalUsdt)}</strong> en lugar de ${formatUsd(totals.totalEuro)} Ref. BCV). Coordina entrega y verificación por WhatsApp.
      </p>
    </div>
  `;
}

/**
 * Updates live summary values, reference validation, Pago Móvil Bs. math,
 * and WhatsApp button state without re-rendering focused inputs.
 */
export function updateCheckoutSummary(elements, items, meta, checkout = {}) {
  const {
    totalUsdtEl,
    totalEuroEl,
    totalBsEl,
    totalSavingsEl,
    disclaimerEl,
    activeMethodBadgeEl,
    paymentTabsEl,
    refFieldEl,
    refInputEl,
    refCounterEl,
    refHintEl,
    footerMethodLabelEl,
    footerSubEl,
    footerTotalEl,
    checkoutBtn,
    checkoutBtnLabelEl,
    detailsEl,
  } = elements;

  const methodInfo = getPaymentMethodInfo(checkout?.method);
  const totals = computeTotals(items, meta, checkout);
  const reference = String(checkout?.reference ?? '').trim();
  const refLen = reference.length;
  const isRefValid = !methodInfo.requiresRef || refLen >= MIN_PAYMENT_REF_LENGTH;

  if (totalUsdtEl) totalUsdtEl.textContent = `${formatUsd(totals.totalUsdt)} USDT`;
  if (totalEuroEl) totalEuroEl.textContent = `${formatUsd(totals.totalEuro)} USD`;
  if (totalBsEl) totalBsEl.textContent = `Bs. ${formatBs(totals.totalBs)}`;
  if (totalSavingsEl) totalSavingsEl.textContent = `-${formatUsd(totals.totalSavings)}`;

  if (disclaimerEl) {
    disclaimerEl.innerHTML = `
      <strong>Aviso de tasa de reposición del día:</strong> para pagos en Bs., se aplica el factor <span class="tabular">${totals.factor.toFixed(4)}</span> (USDT Bs. <span class="tabular">${formatRate(totals.tasaUsdt)}</span> ÷ Euro BCV Bs. <span class="tabular">${formatRate(totals.defaultEuroRate)}</span>) garantizando el valor real de reposición.
    `;
  }

  if (activeMethodBadgeEl) {
    activeMethodBadgeEl.textContent = methodInfo.shortLabel;
  }

  if (paymentTabsEl) {
    paymentTabsEl.querySelectorAll('[data-method]').forEach((tab) => {
      const active = tab.dataset.method === methodInfo.id;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-checked', String(active));
    });
  }

  // Update dynamic Pago Móvil fields in place (preserves focus while typing rate)
  if (detailsEl && methodInfo.id === 'pago_movil') {
    const pmHeadBs = detailsEl.querySelector('#pmHeadBs');
    const pmFormula = detailsEl.querySelector('#pmRateFormula');
    const pmAmountVal = detailsEl.querySelector('#pmAmountRowValue');
    const pmAmountBtn = detailsEl.querySelector('#pmAmountRow [data-copy-value]');
    const resetBtn = detailsEl.querySelector('#btnResetBsRate');
    const formattedBs = `Bs. ${formatBs(totals.totalBs)}`;
    if (pmHeadBs) pmHeadBs.textContent = formattedBs;
    if (pmAmountVal) pmAmountVal.textContent = formattedBs;
    if (pmAmountBtn) pmAmountBtn.dataset.copyValue = totals.totalBs.toFixed(2);
    if (pmFormula) {
      pmFormula.textContent = `Ref. BCV ${formatUsd(totals.totalEuro)} × Bs. ${formatRate(totals.effectiveEuroRate)} = ${formattedBs}${totals.isCustomRate ? ' (tasa editada)' : ''}`;
    }
    if (resetBtn) resetBtn.hidden = !totals.isCustomRate;
  }

  // Reference / Comprobante gating
  if (refFieldEl) {
    refFieldEl.hidden = !methodInfo.requiresRef;
  }
  if (refInputEl && methodInfo.requiresRef) {
    refInputEl.placeholder =
      methodInfo.id === 'binance_pay'
        ? 'Ej. últimos dígitos u orden Binance'
        : 'Ej. últimos 4-8 dígitos Pago Móvil';
    refInputEl.classList.toggle('is-valid', refLen >= MIN_PAYMENT_REF_LENGTH);
    refInputEl.classList.toggle('is-invalid', refLen > 0 && refLen < MIN_PAYMENT_REF_LENGTH);
  }
  if (refCounterEl) {
    refCounterEl.textContent = refLen >= MIN_PAYMENT_REF_LENGTH
      ? `${refLen} caract. ✓`
      : `${refLen} / ${MIN_PAYMENT_REF_LENGTH} mín.`;
    refCounterEl.classList.toggle('is-valid', refLen >= MIN_PAYMENT_REF_LENGTH);
  }
  if (refHintEl && methodInfo.requiresRef) {
    if (refLen >= MIN_PAYMENT_REF_LENGTH) {
      refHintEl.textContent = 'Referencia lista para incluir en tu pedido de WhatsApp.';
      refHintEl.classList.add('is-valid');
    } else {
      refHintEl.textContent = `Obligatorio para ${methodInfo.shortLabel}: mínimo ${MIN_PAYMENT_REF_LENGTH} caracteres.`;
      refHintEl.classList.remove('is-valid');
    }
  }

  // Pinned footer total
  if (footerMethodLabelEl) {
    footerMethodLabelEl.textContent =
      methodInfo.id === 'pago_movil'
        ? 'Estimado Pago Móvil'
        : methodInfo.id === 'binance_pay'
        ? 'Total Binance Pay'
        : 'Total USDT Efectivo';
  }
  if (footerTotalEl) {
    footerTotalEl.textContent =
      methodInfo.id === 'pago_movil'
        ? `Bs. ${formatBs(totals.totalBs)}`
        : `${formatUsd(totals.totalUsdt)} USDT`;
  }
  if (footerSubEl) {
    if (totals.totalQty === 0) {
      footerSubEl.textContent = 'Agrega productos para continuar';
    } else if (methodInfo.id === 'pago_movil') {
      footerSubEl.textContent = `Ref. BCV ${formatUsd(totals.totalEuro)} · Tasa Bs. ${formatRate(totals.effectiveEuroRate)}`;
    } else {
      footerSubEl.textContent = `${totals.totalQty} ${totals.totalQty === 1 ? 'fragancia' : 'fragancias'} · Ahorras ${formatUsd(totals.totalSavings)}`;
    }
  }

  const hasOutOfStock = items.some((it) => it.issue === 'out_of_stock');
  const hasPriceChange = items.some((it) => it.issue === 'price_changed');
  const canSubmit = totals.totalQty > 0 && isRefValid && !hasOutOfStock && !hasPriceChange;
  if (checkoutBtn) {
    checkoutBtn.disabled = !canSubmit;
    checkoutBtn.setAttribute('aria-disabled', String(!canSubmit));
  }
  if (checkoutBtnLabelEl) {
    if (totals.totalQty === 0) {
      checkoutBtnLabelEl.textContent = 'Bolsa vacía';
    } else if (hasOutOfStock) {
      checkoutBtnLabelEl.textContent = 'Revisa ítems agotados';
    } else if (hasPriceChange) {
      checkoutBtnLabelEl.textContent = 'Confirma cambios de precio';
    } else if (!isRefValid) {
      checkoutBtnLabelEl.textContent = `Ingresa referencia (mín. ${MIN_PAYMENT_REF_LENGTH})`;
    } else {
      checkoutBtnLabelEl.textContent = 'Pedir por WhatsApp';
    }
  }
}

export function renderBagDrawer(elements, items, meta, checkout, handlers) {
  const {
    listEl,
    issuesBannerEl,
    savingsTextEl,
    savingsValEl,
    savingsFillEl,
    navBadgeEl,
    checkoutPanelEl,
    detailsEl,
    refInputEl,
    clearBtn,
  } = elements;

  const methodInfo = getPaymentMethodInfo(checkout?.method);
  const totals = computeTotals(items, meta, checkout);

  if (navBadgeEl) navBadgeEl.textContent = String(totals.totalQty);

  const outOfStockCount = items.filter((it) => it.issue === 'out_of_stock').length;
  const priceChangedCount = items.filter((it) => it.issue === 'price_changed').length;

  if (issuesBannerEl) {
    if (outOfStockCount > 0 || priceChangedCount > 0) {
      const parts = [];
      if (outOfStockCount > 0) {
        parts.push(
          outOfStockCount === 1
            ? '1 perfume está agotado'
            : `${outOfStockCount} perfumes están agotados`
        );
      }
      if (priceChangedCount > 0) {
        parts.push(
          priceChangedCount === 1
            ? '1 perfume cambió de precio'
            : `${priceChangedCount} perfumes cambiaron de precio`
        );
      }
      issuesBannerEl.hidden = false;
      issuesBannerEl.innerHTML = `
        <div class="bag-issues-text">
          <strong>Actualización de catálogo</strong>
          <span>${escapeHtml(parts.join(' · '))}. Revisa tu bolsa antes de enviar a WhatsApp.</span>
        </div>
        ${
          priceChangedCount > 0
            ? `<button type="button" class="bag-confirm-all-btn" id="btnConfirmAllPrices">Confirmar ${priceChangedCount === 1 ? 'nuevo precio' : 'precios'}</button>`
            : ''
        }
      `;
      const confirmAllBtn = issuesBannerEl.querySelector('#btnConfirmAllPrices');
      if (confirmAllBtn) {
        confirmAllBtn.addEventListener('click', () => handlers?.onConfirmAllPrices?.());
      }
    } else {
      issuesBannerEl.hidden = true;
      issuesBannerEl.innerHTML = '';
    }
  }

  const pct = Math.min(100, Math.round((totals.totalSavings / SAVINGS_GOAL_USD) * 100));
  if (savingsFillEl) savingsFillEl.style.width = `${pct}%`;
  if (savingsValEl) savingsValEl.textContent = totals.totalSavings > 0 ? `-${formatUsd(totals.totalSavings)}` : '$0';
  if (savingsTextEl) {
    if (totals.totalQty === 0) {
      savingsTextEl.textContent = 'Agrega una fragancia para activar tu ahorro en USDT';
    } else if (totals.totalSavings >= SAVINGS_GOAL_USD) {
      savingsTextEl.textContent = 'Ahorro máximo editorial alcanzado pagando en USDT';
    } else {
      savingsTextEl.textContent = `Ahorro acumulado en USDT · meta ${formatUsd(SAVINGS_GOAL_USD)}`;
    }
  }

  if (clearBtn) {
    clearBtn.hidden = totals.totalQty === 0;
  }
  if (checkoutPanelEl) {
    checkoutPanelEl.hidden = totals.totalQty === 0;
  }

  if (refInputEl && document.activeElement !== refInputEl) {
    refInputEl.value = String(checkout?.reference ?? '');
  }

  if (totals.totalQty > 0) {
    renderPaymentDetails(detailsEl, methodInfo, totals, handlers);
  } else if (detailsEl) {
    detailsEl.innerHTML = '';
  }

  updateCheckoutSummary(elements, items, meta, checkout);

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
    .map(({ product, qty, issue, previousPrice, currentPrice }) => {
      const price = resolvePricing(product, meta);
      const subUsdt = price.precio_usdt_efectivo * qty;
      const subEuro = price.precio_euro_bcv * qty;
      const itemSavings = price.ahorro_usdt * qty;

      const isOut = issue === 'out_of_stock';
      const isPriceChanged = issue === 'price_changed';
      const statusClass = isOut ? ' is-out-of-stock' : isPriceChanged ? ' is-price-changed' : '';

      const alertHtml = isOut
        ? `
          <div class="bag-item-alert is-danger">
            <span>Agotado o no disponible actualmente. Quítalo para continuar.</span>
          </div>
        `
        : isPriceChanged
        ? `
          <div class="bag-item-alert is-warn">
            <span class="tabular">Precio actualizado: ${formatUsd(previousPrice)} → ${formatUsd(currentPrice)} USDT</span>
            <button type="button" class="bag-confirm-btn" data-confirm-price="${escapeHtml(product.id)}">Confirmar</button>
          </div>
        `
        : '';

      return `
        <article class="bag-item${statusClass}" data-id="${escapeHtml(product.id)}" data-issue="${escapeHtml(issue || 'ok')}">
          <div class="bag-item-thumb">
            <img
              class="bag-item-img"
              src="${escapeHtml(product.imagen || '')}"
              alt="${escapeHtml(product.nombre)}"
              loading="lazy"
            />
          </div>
          <div class="bag-item-info">
            <div class="bag-item-top">
              <div class="bag-item-meta">
                <div class="bag-item-brand">${escapeHtml(product.marca)} · ${escapeHtml(product.volumen)}</div>
                <div class="bag-item-name">${escapeHtml(product.nombre)}</div>
              </div>
              <button type="button" class="bag-remove" data-remove="${escapeHtml(product.id)}" aria-label="Eliminar ${escapeHtml(product.nombre)}">Quitar</button>
            </div>

            ${alertHtml}

            <div class="bag-item-bottom">
              <div class="qty-stepper" aria-label="Cantidad">
                <button type="button" data-dec="${escapeHtml(product.id)}" aria-label="Reducir cantidad">−</button>
                <span class="tabular">${qty}</span>
                <button type="button" data-inc="${escapeHtml(product.id)}" aria-label="Aumentar cantidad"${isOut ? ' disabled' : ''}>+</button>
              </div>
              <div class="bag-item-prices tabular">
                <strong>${formatUsd(subUsdt)} <span style="font-size:0.65rem;color:var(--text-muted);font-weight:400;">USDT</span></strong>
                <small>Tasa BCV Euro ${formatUsd(subEuro)} · Ahorras ${formatUsd(itemSavings)}</small>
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
  listEl.querySelectorAll('[data-confirm-price]').forEach((btn) => {
    btn.addEventListener('click', () => handlers?.onConfirmPrice?.(btn.dataset.confirmPrice));
  });
}
