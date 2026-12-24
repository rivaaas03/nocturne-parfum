/**
 * NOCTURNE PARFUM — Shared Utilities
 * Formatting, escaping, pricing helpers, and WhatsApp order builder.
 */

export const WHATSAPP_NUMBER = '584244940653';
export const BAG_STORAGE_KEY = 'nocturne_parfum_bag_v1';

export function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatUsd(amount) {
  const num = Number(amount) || 0;
  return `$${Math.round(num)}`;
}

export function formatBs(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatRate(amount, decimals = 2) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export const DEFAULT_RATES = {
  margen_ganancia: 1.25,
  tasa_usdt: 1100,
  tasa_euro_bcv: 1015.76,
};

export const SAFE_LOCAL_FALLBACK = 'assets/perfume-oud.jpg';

/**
 * Resolves display pricing without ever replacing calculated prices with costo_base.
 * Only falls back to calculating from costo_base when precio_usdt_efectivo is absent/invalid.
 */
export function resolvePricing(product, meta) {
  const margen = Number(meta?.margen_ganancia) || DEFAULT_RATES.margen_ganancia;
  const tasaUsdt = Number(meta?.tasa_usdt) || DEFAULT_RATES.tasa_usdt;
  const tasaEuro = Number(meta?.tasa_euro_bcv) || DEFAULT_RATES.tasa_euro_bcv;
  const factor = Number(meta?.factor_reposicion) || (tasaUsdt / tasaEuro);

  const hasUsdt = Number.isFinite(Number(product?.precio_usdt_efectivo)) && Number(product?.precio_usdt_efectivo) > 0;
  const costoBase = Number(product?.costo_base) || 0;

  const precio_usdt_efectivo = hasUsdt
    ? Math.round(Number(product.precio_usdt_efectivo))
    : Math.round(costoBase * margen);

  const hasBcv = Number.isFinite(Number(product?.precio_euro_bcv)) && Number(product?.precio_euro_bcv) > 0;
  const precio_euro_bcv = hasBcv
    ? Math.round(Number(product.precio_euro_bcv))
    : Math.round(precio_usdt_efectivo * factor);

  const ahorro_usdt = Math.max(0, precio_euro_bcv - precio_usdt_efectivo);

  return { precio_usdt_efectivo, precio_euro_bcv, ahorro_usdt, factor, tasaUsdt, tasaEuro };
}

export function computeSavings(product, meta) {
  return resolvePricing(product, meta).ahorro_usdt;
}

/**
 * Resilient multi-stage image error handler:
 * 1) Tries product-specific local fallback (data-fallback)
 * 2) Tries SAFE_LOCAL_FALLBACK (assets/perfume-oud.jpg)
 * 3) Hides broken img completely and reveals an editorial placeholder (never shows broken icon).
 */
export function bindImageFallbacks(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('img').forEach((img) => {
    if (img.dataset.fbBound === '1') return;
    img.dataset.fbBound = '1';
    img.addEventListener('error', () => {
      const stage = Number(img.dataset.fbStage || '0');
      const localFallback = img.dataset.fallback || SAFE_LOCAL_FALLBACK;
      if (stage === 0 && img.getAttribute('src') !== localFallback) {
        img.dataset.fbStage = '1';
        img.src = localFallback;
      } else if (stage < 2 && img.getAttribute('src') !== SAFE_LOCAL_FALLBACK) {
        img.dataset.fbStage = '2';
        img.src = SAFE_LOCAL_FALLBACK;
      } else {
        img.classList.add('is-img-broken');
        const parent = img.parentElement;
        if (parent) parent.classList.add('has-img-fallback');
      }
    });
  });
}

export function loadBag() {
  try {
    const raw = localStorage.getItem(BAG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBag(bag) {
  try {
    localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(bag));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function buildWhatsAppOrderUrl(items, meta) {
  const tasaUsdt = Number(meta?.tasa_usdt) || DEFAULT_RATES.tasa_usdt;
  const tasaEuroBcv = Number(meta?.tasa_euro_bcv) || DEFAULT_RATES.tasa_euro_bcv;
  const factor = Number(meta?.factor_reposicion) || (tasaUsdt / tasaEuroBcv);

  let totalUsdt = 0;
  let totalEuro = 0;

  const lines = items.map(({ product, qty }) => {
    const price = resolvePricing(product, meta);
    const subUsdt = price.precio_usdt_efectivo * qty;
    const subEuro = price.precio_euro_bcv * qty;
    totalUsdt += subUsdt;
    totalEuro += subEuro;
    return `• ${qty}x ${product.marca} — ${product.nombre} (${product.volumen})\n  USDT/Efectivo: $${subUsdt} | Ref. Euro BCV: $${subEuro}`;
  });

  const ahorro = Math.max(0, totalEuro - totalUsdt);
  const totalBs = totalEuro * tasaEuroBcv;

  const message = [
    'Hola *NOCTURNE PARFUM*, deseo confirmar disponibilidad y coordinar este pedido:',
    '',
    ...lines,
    '',
    `Subtotal USDT / Efectivo USD: *$${totalUsdt}*`,
    `Subtotal Ref. Euro BCV: *$${totalEuro}* (≈ Bs. ${formatBs(totalBs)})`,
    `Ahorro pagando en USDT/Efectivo: *-$${ahorro}*`,
    '',
    `_Nota: Para pagos en Bs., el total se calcula según la tasa de reposición del día (USDT ${formatRate(tasaUsdt)} / Euro BCV ${formatRate(tasaEuroBcv)} · factor ${factor.toFixed(4)})._`,
  ].join('\n');

  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function showToast(message) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = 'opacity 220ms ease, transform 220ms ease';
    setTimeout(() => el.remove(), 240);
  }, 2400);
}
