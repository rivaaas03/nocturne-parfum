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

export const PAYMENT_METHODS = [
  { id: 'usdt_cash', label: 'USDT Efectivo', shortLabel: 'USDT Efectivo', badge: 'Mejor precio', requiresRef: false },
  { id: 'binance_pay', label: 'Binance Pay (USDT)', shortLabel: 'Binance Pay', badge: 'USDT', requiresRef: true },
  { id: 'pago_movil', label: 'Pago Móvil (Bs)', shortLabel: 'Pago Móvil', badge: 'Bs.', requiresRef: true },
];

export const PAYMENT_DATA = {
  binance_pay: {
    alias: 'Rivasph',
    userId: '1200269609',
    email: 'pintolisbeth20@hotmail.com',
  },
  pago_movil: {
    bank: '0134 - Banesco',
    phone: '0426-9395485',
    idNumber: 'V-11811274',
    holder: 'Nocturne Parfum',
  },
};

export const MIN_PAYMENT_REF_LENGTH = 4;

export function getPaymentMethodInfo(methodId) {
  return PAYMENT_METHODS.find((m) => m.id === methodId) || PAYMENT_METHODS[0];
}

export function isPaymentReferenceRequired(methodId) {
  return getPaymentMethodInfo(methodId).requiresRef;
}

export function parseLocalizedNumber(rawValue) {
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) && rawValue > 0 ? rawValue : null;
  }
  const cleaned = String(rawValue ?? '').trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  let normalized = cleaned;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Assume whichever separator appears last is the decimal separator.
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replaceAll('.', '').replace(',', '.');
    } else {
      normalized = cleaned.replaceAll(',', '');
    }
  } else if (hasComma) {
    normalized = cleaned.replace(',', '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall back to hidden textarea copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    textarea.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function buildWhatsAppOrderUrl(items, meta, payment = {}) {
  const tasaUsdt = Number(meta?.tasa_usdt) || DEFAULT_RATES.tasa_usdt;
  const defaultEuroRate = Number(meta?.tasa_euro_bcv) || DEFAULT_RATES.tasa_euro_bcv;
  const customEuroRate = parseLocalizedNumber(payment?.customEuroRate);
  const tasaEuroBcv = customEuroRate || defaultEuroRate;
  const factor = Number(meta?.factor_reposicion) || (tasaUsdt / defaultEuroRate);

  const methodInfo = getPaymentMethodInfo(payment?.method);
  const reference = String(payment?.reference ?? '').trim();

  let totalUsdt = 0;
  let totalEuro = 0;

  const lines = items.map(({ product, qty }) => {
    const price = resolvePricing(product, meta);
    const subUsdt = price.precio_usdt_efectivo * qty;
    const subEuro = price.precio_euro_bcv * qty;
    totalUsdt += subUsdt;
    totalEuro += subEuro;
    const bcvPart = methodInfo.id === 'pago_movil' ? ` | Ref. BCV: $${subEuro}` : '';
    return `• ${qty}x ${product.marca} — ${product.nombre} (${product.volumen})\n  Subtotal USDT: $${subUsdt}${bcvPart}`;
  });

  const ahorro = Math.max(0, totalEuro - totalUsdt);
  const totalBs = totalEuro * tasaEuroBcv;

  const summaryLines = [
    `Método de pago: *${methodInfo.label}*`,
    `Subtotal USDT: *$${totalUsdt}*`,
  ];

  if (methodInfo.id === 'pago_movil') {
    summaryLines.push(
      `Equivalente Ref. Euro BCV: *$${totalEuro} USD*`,
      `Monto estimado Pago Móvil (Bs.): *Bs. ${formatBs(totalBs)}* (tasa Bs. ${formatRate(tasaEuroBcv)})`,
      `Banco destino: *${PAYMENT_DATA.pago_movil.bank}* · ${PAYMENT_DATA.pago_movil.phone}`
    );
  } else if (methodInfo.id === 'binance_pay') {
    summaryLines.push(
      `Total a transferir (Binance Pay): *$${totalUsdt} USDT*`,
      `Pay ID: *${PAYMENT_DATA.binance_pay.userId}* (Alias: ${PAYMENT_DATA.binance_pay.alias})`,
      `Referencia BCV: $${totalEuro} USD (Ahorro: -$${ahorro})`
    );
  } else {
    summaryLines.push(
      `Total a pagar (USDT Efectivo): *$${totalUsdt}*`,
      `Referencia Euro BCV: $${totalEuro} USD (≈ Bs. ${formatBs(totalBs)}) · Ahorro: *-$${ahorro}*`
    );
  }

  if (methodInfo.requiresRef && reference) {
    summaryLines.push(`Referencia / Comprobante: *${reference}*`);
  }

  const footerNote =
    methodInfo.id === 'pago_movil'
      ? `_Nota: El monto en Bs. se estima con tasa Bs. ${formatRate(tasaEuroBcv)}/USD Ref. Euro BCV (tasa de reposición del día: USDT ${formatRate(tasaUsdt)} / Euro BCV ${formatRate(defaultEuroRate)} · factor ${factor.toFixed(4)})._`
      : `_Nota: Los pagos en USDT o efectivo acceden al precio especial directo. Para pagos en Bs. se aplica tasa de reposición del día (USDT ${formatRate(tasaUsdt)} / Euro BCV ${formatRate(defaultEuroRate)} · factor ${factor.toFixed(4)})._`;

  const message = [
    'Hola *NOCTURNE PARFUM*, deseo confirmar disponibilidad y coordinar este pedido:',
    '',
    ...lines,
    '',
    ...summaryLines,
    '',
    footerNote,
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
