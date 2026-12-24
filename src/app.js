/**
 * NOCTURNE PARFUM — Main Storefront Controller
 * Loads public/catalog.json, drives skeleton loaders, sticky filter bar,
 * editorial product cards, Quick View modal, Bag Drawer, Quiz & AI Advisor.
 */

import {
  escapeHtml,
  formatUsd,
  formatRate,
  resolvePricing,
  bindImageFallbacks,
  loadBag,
  saveBag,
  buildWhatsAppOrderUrl,
  isPaymentReferenceRequired,
  MIN_PAYMENT_REF_LENGTH,
  showToast,
} from './utils.js';
import { renderQuickViewContent } from './components/quickView.js';
import { renderBagDrawer, updateCheckoutSummary } from './components/bagDrawer.js';
import { initOlfactoryQuiz } from './components/quiz.js';
import { initAiAdvisor } from './components/aiAdvisor.js';

const state = {
  meta: null,
  products: [],
  bag: loadBag(),
  checkout: {
    method: 'usdt_cash',
    reference: '',
    customEuroRate: '',
  },
  filters: {
    family: 'Todas',
    gender: 'Todos',
    brand: 'Todas',
    maxPrice: 100,
    search: '',
    sort: 'featured',
  },
  priceCap: 100,
};

const dom = {
  ratesStrip: document.getElementById('ratesStrip'),
  btnCloseRatesStrip: document.getElementById('btnCloseRatesStrip'),
  errorBoundary: document.getElementById('appErrorBoundary'),
  siteNav: document.getElementById('siteNav'),
  stripUsdtRate: document.getElementById('stripUsdtRate'),
  stripEuroRate: document.getElementById('stripEuroRate'),
  stripUpdatedAt: document.getElementById('stripUpdatedAt'),
  heroStatCount: document.getElementById('heroStatCount'),
  heroStatFactor: document.getElementById('heroStatFactor'),
  footerRatesLine: document.getElementById('footerRatesLine'),
  footerSyncInfo: document.getElementById('footerSyncInfo'),

  catalogCount: document.getElementById('catalogCount'),
  filterBar: document.getElementById('filterBar'),
  filtersSheet: document.getElementById('filtersSheet'),
  btnOpenFiltersSheet: document.getElementById('btnOpenFiltersSheet'),
  btnCloseFiltersSheet: document.getElementById('btnCloseFiltersSheet'),
  btnSheetClearFilters: document.getElementById('btnSheetClearFilters'),
  btnSheetApplyFilters: document.getElementById('btnSheetApplyFilters'),
  mobileFilterCount: document.getElementById('mobileFilterCount'),
  familyChips: document.getElementById('familyChips'),
  searchInput: document.getElementById('searchInput'),
  genderSelect: document.getElementById('genderSelect'),
  brandSelect: document.getElementById('brandSelect'),
  priceRange: document.getElementById('priceRange'),
  priceRangeValue: document.getElementById('priceRangeValue'),
  sortSelect: document.getElementById('sortSelect'),
  btnResetFilters: document.getElementById('btnResetFilters'),
  productGrid: document.getElementById('productGrid'),
  housesIndexTable: document.getElementById('housesIndexTable'),
  housesTotalLabel: document.getElementById('housesTotalLabel'),

  backdrop: document.getElementById('backdrop'),
  quickViewModal: document.getElementById('quickViewModal'),
  quickViewContent: document.getElementById('quickViewContent'),
  btnCloseQuickView: document.getElementById('btnCloseQuickView'),

  bagDrawer: document.getElementById('bagDrawer'),
  btnOpenBag: document.getElementById('btnOpenBag'),
  btnCloseBag: document.getElementById('btnCloseBag'),
  btnCheckoutWa: document.getElementById('btnCheckoutWa'),
  btnClearBag: document.getElementById('btnClearBag'),

  aiFab: document.getElementById('aiFab'),
  aiPanel: document.getElementById('aiPanel'),
  btnCloseAi: document.getElementById('btnCloseAi'),
  btnHeroAdvisor: document.getElementById('btnHeroAdvisor'),
  btnOpenAdvisorNav: document.getElementById('btnOpenAdvisorNav'),
  aiMessages: document.getElementById('aiMessages'),
  aiForm: document.getElementById('aiForm'),
  aiInput: document.getElementById('aiInput'),

  quizPanel: document.getElementById('quizPanel'),
};

const bagElements = {
  listEl: document.getElementById('bagItemsList'),
  totalUsdtEl: document.getElementById('bagTotalUsdt'),
  totalEuroEl: document.getElementById('bagTotalEuro'),
  totalBsEl: document.getElementById('bagTotalBs'),
  totalSavingsEl: document.getElementById('bagTotalSavings'),
  savingsTextEl: document.getElementById('savingsBarText'),
  savingsValEl: document.getElementById('savingsBarValue'),
  savingsFillEl: document.getElementById('savingsBarFill'),
  disclaimerEl: document.getElementById('bagRateDisclaimer'),
  navBadgeEl: document.getElementById('navBagCount'),
  checkoutPanelEl: document.getElementById('bagCheckoutPanel'),
  activeMethodBadgeEl: document.getElementById('bagActiveMethodBadge'),
  paymentTabsEl: document.getElementById('bagPaymentTabs'),
  detailsEl: document.getElementById('bagPaymentDetails'),
  refFieldEl: document.getElementById('bagRefField'),
  refInputEl: document.getElementById('bagPaymentRef'),
  refCounterEl: document.getElementById('bagRefCounter'),
  refHintEl: document.getElementById('bagRefHint'),
  footerMethodLabelEl: document.getElementById('bagFooterMethodLabel'),
  footerSubEl: document.getElementById('bagFooterSub'),
  footerTotalEl: document.getElementById('bagFooterTotal'),
  checkoutBtn: dom.btnCheckoutWa,
  checkoutBtnLabelEl: document.getElementById('btnCheckoutWaLabel'),
  clearBtn: dom.btnClearBag,
};

/* ---------- Skeleton Loaders ---------- */
function renderSkeletons(count = 6) {
  dom.productGrid.innerHTML = Array.from({ length: count })
    .map(
      () => `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton-media skeleton-shimmer"></div>
        <div class="skeleton-body">
          <div class="skeleton-line short skeleton-shimmer"></div>
          <div class="skeleton-line title skeleton-shimmer"></div>
          <div class="skeleton-line mid skeleton-shimmer"></div>
          <div class="skeleton-line price skeleton-shimmer"></div>
        </div>
      </div>
    `
    )
    .join('');
}

/* ---------- Meta Hydration ---------- */
function hydrateMeta(meta, count) {
  const tasaUsdt = Number(meta?.tasa_usdt) || 1100;
  const tasaEuro = Number(meta?.tasa_euro_bcv) || 1015.76;
  const factor = Number(meta?.factor_reposicion) || tasaUsdt / tasaEuro;

  if (dom.stripUsdtRate) dom.stripUsdtRate.textContent = `Bs. ${formatRate(tasaUsdt)}`;
  if (dom.stripEuroRate) dom.stripEuroRate.textContent = `Bs. ${formatRate(tasaEuro)}`;
  if (dom.heroStatCount) dom.heroStatCount.textContent = String(count);
  if (dom.heroStatFactor) dom.heroStatFactor.textContent = `${factor.toFixed(2)}×`;
  if (dom.footerRatesLine) {
    dom.footerRatesLine.textContent = `USDT: ${formatRate(tasaUsdt)} · Euro BCV: ${formatRate(tasaEuro)} · Factor reposición: ${factor.toFixed(4)}`;
  }

  if (meta?.actualizado_en && dom.stripUpdatedAt) {
    const dt = new Date(meta.actualizado_en);
    if (!Number.isNaN(dt.getTime())) {
      dom.stripUpdatedAt.textContent = `Actualizado · ${dt.toLocaleDateString('es-VE', {
        day: '2-digit',
        month: 'short',
      })}`;
    }
  }
  if (dom.footerSyncInfo && meta?.fuente) {
    dom.footerSyncInfo.textContent = `Fuente: ${meta.fuente.replace(/^https?:\/\//, '')}`;
  }
}

/* ---------- Filters Setup ---------- */
function renderFamilyChips(familias) {
  dom.familyChips.innerHTML = familias
    .map(
      (fam) => `
      <button
        type="button"
        class="chip ${state.filters.family === fam ? 'is-active' : ''}"
        data-family="${escapeHtml(fam)}"
      >${escapeHtml(fam)}</button>
    `
    )
    .join('');

  dom.familyChips.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.filters.family = chip.dataset.family;
      dom.familyChips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('is-active', c === chip));
      renderProducts();
    });
  });
}

function populateBrands() {
  const brands = [...new Set(state.products.map((p) => p.marca).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es')
  );
  dom.brandSelect.innerHTML = `<option value="Todas">Marca: Todas</option>` +
    brands.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
}

function renderHousesIndex() {
  if (!dom.housesIndexTable) return;
  const counts = new Map();
  const familiesByBrand = new Map();

  state.products.forEach((p) => {
    const brand = (p.marca || '').trim();
    if (!brand) return;
    counts.set(brand, (counts.get(brand) || 0) + 1);
    if (!familiesByBrand.has(brand)) familiesByBrand.set(brand, new Map());
    const famMap = familiesByBrand.get(brand);
    if (p.familia) famMap.set(p.familia, (famMap.get(p.familia) || 0) + 1);
  });

  if (dom.housesTotalLabel) {
    dom.housesTotalLabel.textContent = `${counts.size} casas · ${state.products.length} ref.`;
  }

  const topHouses = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .slice(0, 10);

  dom.housesIndexTable.innerHTML = topHouses
    .map(([brand, count], idx) => {
      const famEntries = [...(familiesByBrand.get(brand)?.entries() || [])].sort((a, b) => b[1] - a[1]);
      const dominantFam = famEntries[0]?.[0] || 'Curaduría';
      const indexStr = String(idx + 1).padStart(2, '0');
      return `
        <button type="button" class="house-row" role="listitem" data-house="${escapeHtml(brand)}" aria-label="Filtrar catálogo por ${escapeHtml(brand)} (${count} referencias)">
          <span class="house-idx tabular">${indexStr}</span>
          <span class="house-info">
            <span class="house-name">${escapeHtml(brand)}</span>
            <span class="house-fam">${escapeHtml(dominantFam)}</span>
          </span>
          <span class="house-count tabular">${count} ref.</span>
          <span class="house-arrow" aria-hidden="true">→</span>
        </button>
      `;
    })
    .join('');

  dom.housesIndexTable.querySelectorAll('[data-house]').forEach((row) => {
    row.addEventListener('click', () => {
      const brand = row.dataset.house;
      state.filters.brand = brand;
      if (dom.brandSelect) dom.brandSelect.value = brand;
      renderProducts();
      const catalogEl = document.getElementById('catalogo');
      if (catalogEl) catalogEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function setupPriceRange() {
  const maxVal = Math.max(
    60,
    Math.ceil(Math.max(...state.products.map((p) => Number(p.precio_usdt_efectivo) || 0), 60) / 5) * 5
  );
  state.priceCap = maxVal;
  state.filters.maxPrice = maxVal;
  dom.priceRange.max = String(maxVal);
  dom.priceRange.value = String(maxVal);
  dom.priceRangeValue.textContent = `$${maxVal}`;
}

function getFilteredProducts() {
  const { family, gender, brand, maxPrice, search, sort } = state.filters;
  const q = search.trim().toLowerCase();

  let list = state.products.filter((p) => {
    if (family !== 'Todas') {
      const inPrimary = p.familia === family;
      const inSecondary = Array.isArray(p.familias_secundarias) && p.familias_secundarias.includes(family);
      if (!inPrimary && !inSecondary) return false;
    }
    if (gender !== 'Todos' && p.genero !== gender) return false;
    if (brand !== 'Todas' && p.marca !== brand) return false;
    if (Number(p.precio_usdt_efectivo) > maxPrice) return false;
    if (q) {
      const hay = `${p.nombre} ${p.marca} ${p.familia} ${p.genero} ${(p.notas_resumen || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sort === 'price-asc') {
    list = [...list].sort((a, b) => a.precio_usdt_efectivo - b.precio_usdt_efectivo);
  } else if (sort === 'price-desc') {
    list = [...list].sort((a, b) => b.precio_usdt_efectivo - a.precio_usdt_efectivo);
  } else if (sort === 'projection') {
    list = [...list].sort(
      (a, b) =>
        (Number(b.proyeccion) || 0) - (Number(a.proyeccion) || 0) ||
        (Number(b.longevidad_horas) || 0) - (Number(a.longevidad_horas) || 0)
    );
  } else {
    list = [...list].sort(
      (a, b) => Number(Boolean(b.destacado)) - Number(Boolean(a.destacado)) || (b.proyeccion || 0) - (a.proyeccion || 0)
    );
  }

  return list;
}

function getActiveSheetFilterCount() {
  const { family, gender, brand, maxPrice, sort } = state.filters;
  let count = 0;
  if (family !== 'Todas') count += 1;
  if (gender !== 'Todos') count += 1;
  if (brand !== 'Todas') count += 1;
  if (maxPrice < state.priceCap) count += 1;
  if (sort !== 'featured') count += 1;
  return count;
}

function updateResetButton() {
  const { family, gender, brand, maxPrice, search, sort } = state.filters;
  const dirty =
    family !== 'Todas' ||
    gender !== 'Todos' ||
    brand !== 'Todas' ||
    maxPrice < state.priceCap ||
    search.trim() !== '' ||
    sort !== 'featured';
  if (dom.btnResetFilters) dom.btnResetFilters.hidden = !dirty;

  const sheetCount = getActiveSheetFilterCount();
  if (dom.mobileFilterCount) {
    dom.mobileFilterCount.textContent = String(sheetCount);
    dom.mobileFilterCount.hidden = sheetCount === 0;
  }
  if (dom.btnOpenFiltersSheet) {
    dom.btnOpenFiltersSheet.classList.toggle('has-active', sheetCount > 0);
  }
  if (dom.btnSheetClearFilters) {
    dom.btnSheetClearFilters.disabled = !dirty;
  }
}

/* ---------- Product Card Rendering ---------- */
function renderProducts() {
  updateResetButton();
  const filtered = getFilteredProducts();
  dom.catalogCount.innerHTML = `<strong>${filtered.length}</strong> de ${state.products.length} fragancias`;
  if (dom.btnSheetApplyFilters) {
    dom.btnSheetApplyFilters.textContent = `Aplicar (${filtered.length})`;
  }

  if (filtered.length === 0) {
    dom.productGrid.innerHTML = `
      <div class="empty-state">
        <h3>Sin coincidencias en este filtro</h3>
        <p>Ajusta el rango de precio, la familia olfativa o prueba con otra búsqueda.</p>
        <button type="button" class="btn btn-outline" id="emptyResetBtn">Restablecer filtros</button>
      </div>
    `;
    const btn = document.getElementById('emptyResetBtn');
    if (btn) btn.addEventListener('click', resetFilters);
    return;
  }

  dom.productGrid.innerHTML = filtered
    .map((p) => {
      const price = resolvePricing(p, state.meta);
      const savings = price.ahorro_usdt;
      const notesText = (p.notas_resumen || [])
        .slice(0, 3)
        .map((n) => escapeHtml(n))
        .join('<span class="note-dot">·</span>');

      return `
        <article class="product-card" data-product-id="${escapeHtml(p.id)}">
          <div class="card-media" data-inspect="${escapeHtml(p.id)}" role="button" tabindex="0" aria-label="Vista rápida de ${escapeHtml(p.nombre)}">
            <img class="img-main" src="${escapeHtml(p.imagen || '')}" alt="${escapeHtml(p.nombre_completo || p.nombre)}" loading="lazy" />
            <div class="card-media-vignette" aria-hidden="true"></div>
            <div class="card-badges">
              <span class="badge badge-family">${escapeHtml(p.familia)}</span>
              ${p.ultimas_unidades ? '<span class="badge badge-stock">Últimas unds.</span>' : ''}
            </div>
            <div class="card-quick-overlay">
              <span class="quick-view-pill">Vista rápida &amp; notas</span>
            </div>
          </div>

          <div class="card-body">
            <div class="card-meta-row">
              <span class="card-brand">${escapeHtml(p.marca)}</span>
              <span class="card-vol">${escapeHtml(p.volumen)}</span>
            </div>

            <h3 class="card-title" data-inspect="${escapeHtml(p.id)}">${escapeHtml(p.nombre)}</h3>

            <div class="card-notes">${notesText}</div>

            <div class="card-pricing">
              <div class="price-block">
                <div class="price-usdt tabular">
                  ${formatUsd(price.precio_usdt_efectivo)} <small>USDT</small>
                </div>
                <div class="price-ref-row tabular">
                  <span>BCV ${formatUsd(price.precio_euro_bcv)}</span>
                  ${savings > 0 ? `<span class="savings-inline">-${formatUsd(savings)}</span>` : ''}
                </div>
              </div>
              <button type="button" class="card-add-btn" data-add="${escapeHtml(p.id)}" aria-label="Agregar ${escapeHtml(p.nombre)} a la bolsa">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  bindImageFallbacks(dom.productGrid);
  animateCatalogStagger();

  dom.productGrid.querySelectorAll('[data-inspect]').forEach((el) => {
    const handler = () => {
      const product = state.products.find((p) => p.id === el.dataset.inspect);
      if (product) openQuickView(product);
    };
    el.addEventListener('click', handler);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handler();
      }
    });
  });

  dom.productGrid.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const product = state.products.find((p) => p.id === btn.dataset.add);
      if (product) addToBag(product);
    });
  });
}

function resetFilters() {
  state.filters = {
    family: 'Todas',
    gender: 'Todos',
    brand: 'Todas',
    maxPrice: state.priceCap,
    search: '',
    sort: 'featured',
  };
  dom.searchInput.value = '';
  dom.genderSelect.value = 'Todos';
  dom.brandSelect.value = 'Todas';
  dom.priceRange.value = String(state.priceCap);
  dom.priceRangeValue.textContent = `$${state.priceCap}`;
  dom.sortSelect.value = 'featured';
  dom.familyChips.querySelectorAll('.chip').forEach((c) => {
    c.classList.toggle('is-active', c.dataset.family === 'Todas');
  });
  renderProducts();
}

/* ---------- Light GSAP Micro-Interactions (fail-open, no Lenis) ---------- */
function getGsap() {
  if (typeof window === 'undefined' || !window.gsap) return null;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return window.gsap;
}

function initGsapFlag() {
  if (getGsap()) {
    document.documentElement.classList.add('has-gsap');
  }
}

function animateHeroEntrance() {
  const gsap = getGsap();
  if (!gsap) return;
  const targets = document.querySelectorAll('.hero-copy .eyebrow, .hero-title, .hero-subtitle, .hero-actions, .hero-meta-panel');
  if (!targets.length) return;
  gsap.fromTo(
    targets,
    { y: 16, opacity: 0 },
    {
      y: 0,
      opacity: 1,
      duration: 0.62,
      stagger: 0.06,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
    }
  );
}

function animateCatalogStagger() {
  const gsap = getGsap();
  if (!gsap || !dom.productGrid) return;
  const cards = Array.from(dom.productGrid.querySelectorAll('.product-card')).slice(0, 12);
  if (!cards.length) return;
  gsap.killTweensOf(cards);
  gsap.fromTo(
    cards,
    { y: 14, opacity: 0 },
    {
      y: 0,
      opacity: 1,
      duration: 0.42,
      stagger: 0.032,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
    }
  );
}

/* ---------- Overlay / Modal / Drawer Management ---------- */
function syncBackdrop() {
  const qvOpen = dom.quickViewModal.classList.contains('is-open');
  const bagOpen = dom.bagDrawer.classList.contains('is-open');
  const sheetOpen = Boolean(dom.filtersSheet?.classList.contains('is-open'));
  const anyOpen = qvOpen || bagOpen || sheetOpen;

  dom.backdrop.classList.toggle('is-open', anyOpen);
  dom.backdrop.setAttribute('aria-hidden', String(!anyOpen));
  if (dom.filterBar) dom.filterBar.classList.toggle('is-sheet-open', sheetOpen);

  // Keep mobile touch scroll unblocked for drawers/sheets; lock body only for centered modal or desktop overlay
  const isMobile = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
  const shouldLockBody = qvOpen || (bagOpen && !isMobile);
  document.body.classList.toggle('no-scroll', shouldLockBody);

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.backdrop);
    if (anyOpen) {
      gsap.to(dom.backdrop, { opacity: 1, duration: 0.24, ease: 'power2.out', pointerEvents: 'auto' });
    } else {
      gsap.to(dom.backdrop, { opacity: 0, duration: 0.2, ease: 'power2.in', pointerEvents: 'none' });
    }
  }
}

function openFiltersSheet() {
  if (!dom.filtersSheet) return;
  closeQuickView();
  closeBag();
  dom.filtersSheet.classList.add('is-open');
  dom.filtersSheet.setAttribute('aria-hidden', 'false');
  dom.btnOpenFiltersSheet?.setAttribute('aria-expanded', 'true');
  syncBackdrop();

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.filtersSheet);
    gsap.fromTo(
      dom.filtersSheet,
      { y: '100%' },
      { y: 0, duration: 0.32, ease: 'power3.out' }
    );
  }
}

function closeFiltersSheet() {
  if (!dom.filtersSheet || !dom.filtersSheet.classList.contains('is-open')) return;
  dom.filtersSheet.classList.remove('is-open');
  dom.filtersSheet.setAttribute('aria-hidden', 'true');
  dom.btnOpenFiltersSheet?.setAttribute('aria-expanded', 'false');
  syncBackdrop();

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.filtersSheet);
    gsap.to(dom.filtersSheet, {
      y: '105%',
      duration: 0.22,
      ease: 'power2.in',
      onComplete: () => {
        if (!dom.filtersSheet.classList.contains('is-open')) {
          gsap.set(dom.filtersSheet, { clearProps: 'transform' });
        }
      },
    });
  }
}

function openQuickView(product) {
  closeFiltersSheet();
  closeBag();
  renderQuickViewContent(dom.quickViewContent, product, state.meta, 'usdt', {
    onAdd: (p) => {
      addToBag(p);
      closeQuickView();
      openBag();
    },
  });
  dom.quickViewModal.classList.add('is-open');
  dom.quickViewModal.setAttribute('aria-hidden', 'false');
  syncBackdrop();

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.quickViewModal);
    gsap.fromTo(
      dom.quickViewModal,
      { opacity: 0, y: 12, scale: 0.985 },
      { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power2.out', pointerEvents: 'auto' }
    );
  }
}

function closeQuickView() {
  if (!dom.quickViewModal.classList.contains('is-open')) return;
  dom.quickViewModal.classList.remove('is-open');
  dom.quickViewModal.setAttribute('aria-hidden', 'true');
  syncBackdrop();

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.quickViewModal);
    gsap.to(dom.quickViewModal, { opacity: 0, y: 10, scale: 0.985, duration: 0.2, ease: 'power2.in', pointerEvents: 'none' });
  }
}

function openBag() {
  closeFiltersSheet();
  closeQuickView();
  dom.bagDrawer.classList.add('is-open');
  dom.bagDrawer.setAttribute('aria-hidden', 'false');
  syncBackdrop();

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.bagDrawer);
    gsap.to(dom.bagDrawer, { x: 0, duration: 0.34, ease: 'power3.out' });
  }
}

function closeBag() {
  if (!dom.bagDrawer.classList.contains('is-open')) return;
  dom.bagDrawer.classList.remove('is-open');
  dom.bagDrawer.setAttribute('aria-hidden', 'true');
  syncBackdrop();

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.bagDrawer);
    gsap.to(dom.bagDrawer, { x: '100%', duration: 0.24, ease: 'power2.in' });
  }
}

function toggleAiPanel(forceOpen) {
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !dom.aiPanel.classList.contains('is-open');
  dom.aiPanel.classList.toggle('is-open', shouldOpen);
  dom.aiPanel.setAttribute('aria-hidden', String(!shouldOpen));

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.aiPanel);
    if (shouldOpen) {
      gsap.fromTo(
        dom.aiPanel,
        { opacity: 0, y: 16, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power2.out', pointerEvents: 'auto' }
      );
    } else {
      gsap.to(dom.aiPanel, { opacity: 0, y: 12, scale: 0.97, duration: 0.18, ease: 'power2.in', pointerEvents: 'none' });
    }
  }

  if (shouldOpen) {
    setTimeout(() => dom.aiInput.focus(), 160);
  }
}

/* ---------- Bag State Actions ---------- */
function getBagItems() {
  return Object.entries(state.bag)
    .map(([id, qty]) => {
      const product = state.products.find((p) => p.id === id);
      return product && qty > 0 ? { product, qty } : null;
    })
    .filter(Boolean);
}

function syncBagUI() {
  renderBagDrawer(bagElements, getBagItems(), state.meta, state.checkout, {
    onChangeQty: (id, delta) => {
      const next = (state.bag[id] || 0) + delta;
      if (next <= 0) delete state.bag[id];
      else state.bag[id] = next;
      saveBag(state.bag);
      syncBagUI();
    },
    onRemove: (id) => {
      delete state.bag[id];
      saveBag(state.bag);
      syncBagUI();
    },
    onChangeEuroRate: (rawRate) => {
      state.checkout.customEuroRate = rawRate;
      updateCheckoutSummary(bagElements, getBagItems(), state.meta, state.checkout);
    },
  });
}

function addToBag(product) {
  state.bag[product.id] = (state.bag[product.id] || 0) + 1;
  saveBag(state.bag);
  syncBagUI();
  showToast(`Agregado: ${product.marca} · ${product.nombre}`);
}

/* ---------- Events ---------- */
function bindEvents() {
  // Navbar scroll blur (sticky positioning handles offset automatically)
  const onScroll = () => {
    const scrolled = window.scrollY > 36;
    dom.siteNav.classList.toggle('is-scrolled', scrolled);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (dom.btnCloseRatesStrip && dom.ratesStrip) {
    dom.btnCloseRatesStrip.addEventListener('click', () => {
      dom.ratesStrip.hidden = true;
    });
  }

  // Filters
  dom.searchInput?.addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    renderProducts();
  });
  dom.genderSelect?.addEventListener('change', (e) => {
    state.filters.gender = e.target.value;
    renderProducts();
  });
  dom.brandSelect?.addEventListener('change', (e) => {
    state.filters.brand = e.target.value;
    renderProducts();
  });
  dom.priceRange?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    state.filters.maxPrice = val;
    if (dom.priceRangeValue) dom.priceRangeValue.textContent = `$${val}`;
    renderProducts();
  });
  dom.sortSelect?.addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    renderProducts();
  });
  dom.btnResetFilters?.addEventListener('click', resetFilters);

  // Mobile Filter Bottom-Sheet
  dom.btnOpenFiltersSheet?.addEventListener('click', openFiltersSheet);
  dom.btnCloseFiltersSheet?.addEventListener('click', closeFiltersSheet);
  dom.btnSheetApplyFilters?.addEventListener('click', closeFiltersSheet);
  dom.btnSheetClearFilters?.addEventListener('click', () => {
    resetFilters();
    showToast('Filtros restablecidos');
  });

  if (window.matchMedia) {
    const desktopMq = window.matchMedia('(min-width: 769px)');
    const onMqChange = (e) => {
      if (e.matches && dom.filtersSheet) {
        dom.filtersSheet.classList.remove('is-open');
        dom.filtersSheet.setAttribute('aria-hidden', 'false');
        dom.btnOpenFiltersSheet?.setAttribute('aria-expanded', 'false');
        const gsap = getGsap();
        if (gsap) gsap.set(dom.filtersSheet, { clearProps: 'transform' });
        syncBackdrop();
      }
    };
    if (desktopMq.addEventListener) desktopMq.addEventListener('change', onMqChange);
  }

  // Overlays
  dom.backdrop?.addEventListener('click', () => {
    closeQuickView();
    closeBag();
    closeFiltersSheet();
  });
  dom.btnCloseQuickView?.addEventListener('click', closeQuickView);
  dom.btnOpenBag?.addEventListener('click', openBag);
  dom.btnCloseBag?.addEventListener('click', closeBag);

  // AI Advisor
  dom.aiFab.addEventListener('click', () => toggleAiPanel());
  dom.btnCloseAi.addEventListener('click', () => toggleAiPanel(false));
  dom.btnHeroAdvisor.addEventListener('click', () => toggleAiPanel(true));
  dom.btnOpenAdvisorNav.addEventListener('click', () => toggleAiPanel(true));

  // Payment method selector
  bagElements.paymentTabsEl?.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-method]');
    if (!tab) return;
    const nextMethod = tab.dataset.method;
    if (!nextMethod || nextMethod === state.checkout.method) return;
    state.checkout.method = nextMethod;
    syncBagUI();
  });

  // Payment reference / comprobante
  bagElements.refInputEl?.addEventListener('input', (e) => {
    state.checkout.reference = e.target.value;
    updateCheckoutSummary(bagElements, getBagItems(), state.meta, state.checkout);
  });

  // Checkout WhatsApp
  dom.btnCheckoutWa?.addEventListener('click', () => {
    const items = getBagItems();
    if (!items.length) {
      showToast('Tu bolsa está vacía');
      return;
    }
    const requiresRef = isPaymentReferenceRequired(state.checkout.method);
    const trimmedRef = String(state.checkout.reference || '').trim();
    if (requiresRef && trimmedRef.length < MIN_PAYMENT_REF_LENGTH) {
      showToast(`Ingresa tu referencia (mínimo ${MIN_PAYMENT_REF_LENGTH} caracteres)`);
      bagElements.refInputEl?.focus();
      return;
    }
    const url = buildWhatsAppOrderUrl(items, state.meta, state.checkout);
    window.open(url, '_blank', 'noopener,noreferrer');
  });

  dom.btnClearBag?.addEventListener('click', () => {
    state.bag = {};
    state.checkout.reference = '';
    saveBag(state.bag);
    syncBagUI();
    showToast('Bolsa vaciada');
  });

  // Escape key closes open panels
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeQuickView();
      closeBag();
      closeFiltersSheet();
      toggleAiPanel(false);
    }
  });

  // Reveal on scroll observer (fail-open so sections never remain hidden)
  if ('IntersectionObserver' in window) {
    document.documentElement.classList.add('js-anim');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
    // Safety fallback: ensure all reveal elements are visible shortly after load
    setTimeout(() => {
      document.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => el.classList.add('is-visible'));
    }, 1200);
  }
}

/* ---------- Visible ErrorBoundary ---------- */
function showErrorBoundary(title, err) {
  const message = err?.message ? String(err.message) : String(err || 'Error desconocido');
  console.error(`[NOCTURNE ErrorBoundary] ${title}:`, err);
  if (dom.errorBoundary) {
    dom.errorBoundary.hidden = false;
    dom.errorBoundary.innerHTML = `
      <h3>${escapeHtml(title)}</h3>
      <p>Ocurrió un fallo al renderizar la tienda. Puedes reintentar o continuar por WhatsApp (+58 424-4940653).</p>
      <pre>${escapeHtml(message)}</pre>
      <div style="display:flex;gap:0.75rem;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="btnErrorRetry">Reintentar carga</button>
        <a href="https://wa.me/584244940653" target="_blank" rel="noopener" class="btn btn-outline">Abrir WhatsApp</a>
      </div>
    `;
    const retryBtn = document.getElementById('btnErrorRetry');
    if (retryBtn) retryBtn.addEventListener('click', () => window.location.reload());
  }
}

window.addEventListener('error', (event) => {
  showErrorBoundary('Error inesperado en la interfaz', event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  showErrorBoundary('Error al procesar datos del catálogo', event.reason);
});

async function fetchCatalogResilient() {
  const candidates = ['./public/catalog.json', '/public/catalog.json', './catalog.json', '/catalog.json'];
  let lastError = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status} al cargar ${url}`);
        continue;
      }
      const data = await res.json();
      if (data && Array.isArray(data.productos)) {
        return data;
      }
      lastError = new Error(`Formato JSON inválido en ${url}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('No se encontró catalog.json en las rutas esperadas.');
}

function runStepSafely(stepName, fn) {
  try {
    return fn();
  } catch (err) {
    showErrorBoundary(`Error en ${stepName}`, err);
    return undefined;
  }
}

/* ---------- Bootstrap ---------- */
async function init() {
  initGsapFlag();
  if (dom.filtersSheet && window.matchMedia && window.matchMedia('(min-width: 769px)').matches) {
    dom.filtersSheet.setAttribute('aria-hidden', 'false');
  }
  runStepSafely('animación hero', () => animateHeroEntrance());
  runStepSafely('esqueleto de carga', () => renderSkeletons(6));
  runStepSafely('eventos de navegación y filtros', () => bindEvents());
  runStepSafely('Asesor IA', () =>
    initAiAdvisor(
      {
        panel: dom.aiPanel,
        messagesEl: dom.aiMessages,
        form: dom.aiForm,
        input: dom.aiInput,
        promptChips: Array.from(document.querySelectorAll('.ai-prompt-chip')),
      },
      () => state.products,
      (product) => {
        toggleAiPanel(false);
        openQuickView(product);
      }
    )
  );

  let data;
  try {
    data = await fetchCatalogResilient();
  } catch (err) {
    const message = err?.message ? String(err.message) : String(err || 'Error desconocido');
    showErrorBoundary('No se pudo cargar el catálogo', err);
    if (dom.productGrid) {
      dom.productGrid.innerHTML = `
        <div class="empty-state">
          <h3>No se pudo cargar el catálogo</h3>
          <p>${escapeHtml(message)}</p>
          <button type="button" class="btn btn-outline" onclick="location.reload()">Reintentar</button>
        </div>
      `;
    }
    return;
  }

  state.meta = data.meta || {};
  state.products = Array.isArray(data.productos) ? data.productos : [];
  const familias =
    Array.isArray(data.familias) && data.familias.length
      ? data.familias
      : ['Todas', 'Amaderados', 'Dulces/Gourmand', 'Frescos/Cítricos', 'Especiados', 'Cuero/Humo'];

  // Brief editorial settle so skeleton shimmer renders cleanly without abrupt flash
  await new Promise((r) => setTimeout(r, 180));

  runStepSafely('tasas y metadatos', () => hydrateMeta(state.meta, state.products.length));
  runStepSafely('filtros de familia', () => renderFamilyChips(familias));
  runStepSafely('lista de marcas', () => populateBrands());
  runStepSafely('directorio de casas', () => renderHousesIndex());
  runStepSafely('rango de precios', () => setupPriceRange());

  try {
    renderProducts();
  } catch (err) {
    const message = err?.message ? String(err.message) : String(err || 'Error desconocido');
    showErrorBoundary('Error al renderizar las fragancias', err);
    if (dom.catalogCount) dom.catalogCount.textContent = 'Error al renderizar catálogo';
    if (dom.productGrid) {
      dom.productGrid.innerHTML = `
        <div class="empty-state">
          <h3>No se pudieron mostrar las fragancias</h3>
          <p>${escapeHtml(message)}</p>
          <button type="button" class="btn btn-outline" onclick="location.reload()">Reintentar</button>
        </div>
      `;
    }
  }

  runStepSafely('bolsa de compras', () => syncBagUI());
  runStepSafely('Match Olfativo', () => initOlfactoryQuiz(dom.quizPanel, () => state.products, openQuickView));
}

init();
