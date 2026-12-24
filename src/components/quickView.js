/**
 * NOCTURNE PARFUM — Quick View Modal Component
 * Renders fragrance details, olfactory pyramid, performance metrics,
 * and interactive payment method selector (USDT/Efectivo vs. Ref. Euro BCV).
 */

import { escapeHtml, formatUsd, formatBs, resolvePricing, bindImageFallbacks } from '../utils.js';

export function renderQuickViewContent(container, product, meta, selectedMethod = 'usdt', handlers) {
  const { precio_usdt_efectivo, precio_euro_bcv, ahorro_usdt: savings, tasaEuro: tasaEuroBcv } = resolvePricing(product, meta);
  const bcvBs = precio_euro_bcv * tasaEuroBcv;

  const piramide = product.piramide || { salida: [], corazon: [], fondo: [] };
  const salidaText = (piramide.salida || []).join(' · ') || 'Cítricos y acordes aromáticos';
  const corazonText = (piramide.corazon || []).join(' · ') || 'Especias nobles y corazón resinoso';
  const fondoText = (piramide.fondo || []).join(' · ') || 'Maderas, ámbar y almizcle';

  container.innerHTML = `
    <div class="modal-grid">
      <div class="modal-media">
        <img
          src="${escapeHtml(product.imagen || '')}"
          alt="${escapeHtml(product.nombre_completo || product.nombre)}"
        />
      </div>

      <div class="modal-body">
        <div class="modal-brand-row">
          <span>${escapeHtml(product.marca)}</span>
          <span style="color:var(--border-hover);">•</span>
          <span style="color:var(--text-muted);">${escapeHtml(product.genero)}</span>
          <span style="color:var(--border-hover);">•</span>
          <span style="color:var(--text-muted);">${escapeHtml(product.volumen)}</span>
        </div>

        <h2 class="modal-title" id="qvTitle">${escapeHtml(product.nombre)}</h2>

        <p class="modal-desc">${escapeHtml(product.descripcion || `${product.concentracion || 'Eau de Parfum'} de la familia ${product.familia}.`)}</p>

        <div class="modal-metrics">
          <div class="metric-chip">
            <span>Familia</span>
            <strong>${escapeHtml(product.familia)}</strong>
          </div>
          <div class="metric-chip">
            <span>Proyección</span>
            <strong class="tabular">${Number(product.proyeccion || 8.8).toFixed(1)} / 10</strong>
          </div>
          <div class="metric-chip">
            <span>Longevidad</span>
            <strong class="tabular">${product.longevidad_horas || 10}h aprox.</strong>
          </div>
        </div>

        <div class="pyramid-box" aria-label="Pirámide olfativa">
          <div class="pyramid-row">
            <span class="pyramid-label">Salida</span>
            <span class="pyramid-notes">${escapeHtml(salidaText)}</span>
          </div>
          <div class="pyramid-row">
            <span class="pyramid-label">Corazón</span>
            <span class="pyramid-notes">${escapeHtml(corazonText)}</span>
          </div>
          <div class="pyramid-row">
            <span class="pyramid-label">Fondo</span>
            <span class="pyramid-notes">${escapeHtml(fondoText)}</span>
          </div>
        </div>

        <div>
          <div class="pyramid-label" style="margin-bottom:0.5rem;">Selector de método de pago</div>
          <div class="pay-selector" role="radiogroup" aria-label="Método de pago">
            <button
              type="button"
              class="pay-option ${selectedMethod === 'usdt' ? 'is-active' : ''}"
              data-pay-method="usdt"
              role="radio"
              aria-checked="${selectedMethod === 'usdt'}"
            >
              <span class="pay-option-label">USDT / Efectivo USD</span>
              <span class="pay-option-price tabular">${formatUsd(precio_usdt_efectivo)}</span>
            </button>
            <button
              type="button"
              class="pay-option is-bcv ${selectedMethod === 'bcv' ? 'is-active' : ''}"
              data-pay-method="bcv"
              role="radio"
              aria-checked="${selectedMethod === 'bcv'}"
            >
              <span class="pay-option-label">Ref. Euro BCV</span>
              <span class="pay-option-price tabular">${formatUsd(precio_euro_bcv)}</span>
            </button>
          </div>
        </div>

        <div class="pay-savings-note ${selectedMethod === 'bcv' ? 'is-bcv' : ''}">
          ${
            selectedMethod === 'usdt'
              ? `Ahorras <strong class="tabular">${formatUsd(savings)} USD</strong> pagando en USDT o Efectivo frente a la referencia Euro BCV (${formatUsd(precio_euro_bcv)}).`
              : `Equivalente estimado en Bs.: <strong class="tabular">Bs. ${formatBs(bcvBs)}</strong>. Al pagar en USDT / Efectivo bajas a <strong class="tabular">${formatUsd(precio_usdt_efectivo)}</strong> (ahorras <strong class="tabular">${formatUsd(savings)}</strong>).`
          }
        </div>

        <button type="button" class="btn btn-primary btn-full" id="btnQvAddToBag">
          ${product.ultimas_unidades ? 'Agregar a la bolsa · Últimas unds.' : 'Agregar a la bolsa'}
        </button>

        <div class="qv-ai-optional">
          <button type="button" class="qv-ai-link" id="btnQvAskAi">Consultar con IA (opcional)</button>
        </div>
      </div>
    </div>
  `;

  bindImageFallbacks(container);

  container.querySelectorAll('[data-pay-method]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMethod = btn.getAttribute('data-pay-method');
      renderQuickViewContent(container, product, meta, nextMethod, handlers);
    });
  });

  const addBtn = container.querySelector('#btnQvAddToBag');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      handlers.onAdd(product);
    });
  }

  const askAiBtn = container.querySelector('#btnQvAskAi');
  if (askAiBtn) {
    askAiBtn.addEventListener('click', () => {
      handlers?.onAskAi?.(product);
    });
  }
}
