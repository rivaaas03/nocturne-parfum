/**
 * NOCTURNE PARFUM — Flagship Storefront Controller
 * Brand-grouped default catalog (alphabetical by house & fragrance),
 * flat view when sorting by price/projection, smart-contrast sticky navbar,
 * native <dialog> side bag drawer, bottom-sheet/slide-over filter drawer,
 * and GSAP + ScrollTrigger editorial motion respecting prefers-reduced-motion.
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

const BAG_SNAPSHOTS_KEY = 'nocturne_parfum_bag_snapshots_v1';

function loadBagSnapshots() {
  try {
    const raw = localStorage.getItem(BAG_SNAPSHOTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveBagSnapshots(map) {
  try {
    localStorage.setItem(BAG_SNAPSHOTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

const state = {
  meta: null,
  allProducts: [],
  products: [],
  bag: loadBag(),
  bagSnapshots: loadBagSnapshots(),
  checkout: {
    method: 'usdt_cash',
    reference: '',
    customEuroRate: '',
  },
  filters: {
    family: 'Todas',
    gender: 'Todos',
    brand: 'Todas',
    maxPrice: 550,
    search: '',
    sort: 'featured',
  },
  priceCap: 550,
};

const dom = {
  ratesStrip: document.getElementById('ratesStrip'),
  btnCloseRatesStrip: document.getElementById('btnCloseRatesStrip'),
  errorBoundary: document.getElementById('appErrorBoundary'),
  siteNav: document.getElementById('siteNav'),
  stripUsdtRate: document.getElementById('stripUsdtRate'),
  stripEuroRate: document.getElementById('stripEuroRate'),
  stripTotalCount: document.getElementById('stripTotalCount'),
  stripUpdatedAt: document.getElementById('stripUpdatedAt'),
  heroStatCount: document.getElementById('heroStatCount'),
  heroStatFactor: document.getElementById('heroStatFactor'),
  heroBottleImg: document.getElementById('heroBottleImg'),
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
  catalogListing: document.getElementById('catalogListing'),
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
  issuesBannerEl: document.getElementById('bagIssuesBanner'),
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

let isBagClosing = false;
let ruleTriggers = [];
let aiController = null;

/* ---------- Motion Helpers (fail-open, prefers-reduced-motion aware) ---------- */
function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function getGsap() {
  if (typeof window === 'undefined' || !window.gsap) return null;
  if (prefersReducedMotion()) return null;
  return window.gsap;
}

function getScrollTrigger() {
  const gsap = getGsap();
  if (!gsap || !window.ScrollTrigger) return null;
  return window.ScrollTrigger;
}

function initGsapPlugins() {
  const gsap = getGsap();
  if (gsap && window.ScrollTrigger) {
    gsap.registerPlugin(window.ScrollTrigger);
  }
}

/* ---------- Hero Choreography & Scroll Parallax ---------- */
function animateHeroEntrance() {
  const gsap = getGsap();
  if (!gsap) return;

  const lines = document.querySelectorAll('.hero-line');
  const kicker = document.querySelector('.hero-kicker');
  const subtitle = document.querySelector('.hero-subtitle');
  const ctas = document.querySelector('.hero-ctas');
  const footnote = document.querySelector('.hero-footnote');
  const bottle = dom.heroBottleImg;

  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });

  if (kicker) {
    tl.from(kicker, { opacity: 0, y: 8, duration: 0.45, clearProps: 'transform,opacity' }, 0);
  }
  if (lines.length) {
    tl.from(
      lines,
      {
        yPercent: 108,
        duration: 0.72,
        stagger: { amount: 0.18, from: 'start', ease: 'power2.out' },
        clearProps: 'transform',
      },
      0.04
    );
  }
  if (bottle) {
    tl.from(
      bottle,
      { opacity: 0, scale: 1.06, duration: 0.9, clearProps: 'transform,opacity' },
      0.08
    );
  }
  if (subtitle) {
    tl.from(subtitle, { opacity: 0, y: 12, duration: 0.52, clearProps: 'transform,opacity' }, 0.28);
  }
  if (ctas) {
    tl.from(ctas, { opacity: 0, y: 10, duration: 0.48, clearProps: 'transform,opacity' }, 0.36);
  }
  if (footnote) {
    tl.from(footnote, { opacity: 0, duration: 0.45, clearProps: 'opacity' }, 0.46);
  }
}

function initScrollAnimations() {
  const gsap = getGsap();
  const ScrollTrigger = getScrollTrigger();
  if (!gsap || !ScrollTrigger) return;

  // Hero bottle parallax on scroll exit
  if (dom.heroBottleImg) {
    gsap.to(dom.heroBottleImg, {
      yPercent: 9,
      scale: 1.05,
      ease: 'none',
      scrollTrigger: {
        trigger: '#inicio',
        start: 'top top',
        end: 'bottom top',
        scrub: true,
      },
    });
  }

  // Ritual 2px horizontal rule reveals
  document.querySelectorAll('.ritual-rule').forEach((rule) => {
    gsap.fromTo(
      rule,
      { scaleX: 0 },
      {
        scaleX: 1,
        duration: 0.75,
        ease: 'expo.out',
        clearProps: 'transform',
        scrollTrigger: {
          trigger: rule.closest('.ritual-step') || rule,
          start: 'top 86%',
          once: true,
        },
      }
    );
  });

  // Ritual step copy gentle settle
  document.querySelectorAll('.ritual-step-body, .ritual-num').forEach((el) => {
    gsap.from(el, {
      opacity: 0,
      y: 14,
      duration: 0.6,
      ease: 'expo.out',
      clearProps: 'transform,opacity',
      scrollTrigger: {
        trigger: el.closest('.ritual-step') || el,
        start: 'top 85%',
        once: true,
      },
    });
  });
}

function initCatalogScrollReveals() {
  const gsap = getGsap();
  const ScrollTrigger = getScrollTrigger();

  // Clean previous dynamic catalog triggers before re-rendering
  ruleTriggers.forEach((st) => st.kill());
  ruleTriggers = [];

  if (!gsap || !ScrollTrigger || !dom.catalogListing) return;

  // Reveal brand group 2px rules from left (first 16 groups immediately / on scroll)
  const rules = Array.from(dom.catalogListing.querySelectorAll('.brand-group-rule'));
  rules.forEach((rule) => {
    const rect = rule.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) return; // already visible on screen, keep settled
    const tween = gsap.fromTo(
      rule,
      { scaleX: 0 },
      {
        scaleX: 1,
        duration: 0.65,
        ease: 'expo.out',
        clearProps: 'transform',
        scrollTrigger: {
          trigger: rule,
          start: 'top 90%',
          once: true,
        },
      }
    );
    if (tween.scrollTrigger) ruleTriggers.push(tween.scrollTrigger);
  });
}

/* ---------- Smart Contrast Navbar ---------- */
function initSmartNavbar() {
  if (!dom.siteNav) return;
  const themedBands = Array.from(document.querySelectorAll('[data-nav-theme]'));
  let ticking = false;

  const updateTheme = () => {
    ticking = false;
    const navRect = dom.siteNav.getBoundingClientRect();
    const probeY = navRect.bottom + 4;
    let activeTheme = 'dark';

    for (const band of themedBands) {
      const r = band.getBoundingClientRect();
      if (r.top <= probeY && r.bottom >= probeY) {
        activeTheme = band.dataset.navTheme || 'dark';
        break;
      }
    }

    if (dom.siteNav.dataset.theme !== activeTheme) {
      dom.siteNav.dataset.theme = activeTheme;
    }
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateTheme);
      }
    },
    { passive: true }
  );
  window.addEventListener('resize', updateTheme, { passive: true });
  updateTheme();
}

/* ---------- Skeleton Loaders ---------- */
function renderSkeletons(count = 8) {
  if (!dom.catalogListing) return;
  dom.catalogListing.innerHTML = `
    <div class="product-grid" aria-hidden="true">
      ${Array.from({ length: count })
        .map(
          () => `
        <div class="skeleton-card">
          <div class="skeleton-media skeleton-shimmer"></div>
          <div class="skeleton-line title skeleton-shimmer"></div>
          <div class="skeleton-line notes skeleton-shimmer"></div>
          <div class="skeleton-line price skeleton-shimmer"></div>
          <div class="skeleton-line btn skeleton-shimmer"></div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

/* ---------- Meta Hydration ---------- */
function hydrateMeta(meta, count) {
  const tasaUsdt = Number(meta?.tasa_usdt) || 1100;
  const tasaEuro = Number(meta?.tasa_euro_bcv) || 1015.76;
  const factor = Number(meta?.factor_reposicion) || tasaUsdt / tasaEuro;

  if (dom.stripUsdtRate) dom.stripUsdtRate.textContent = `Bs. ${formatRate(tasaUsdt)}`;
  if (dom.stripEuroRate) dom.stripEuroRate.textContent = `Bs. ${formatRate(tasaEuro)}`;
  if (dom.stripTotalCount) dom.stripTotalCount.textContent = String(count);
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
  if (!dom.familyChips) return;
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
  if (!dom.brandSelect) return;
  const brands = [...new Set(state.products.map((p) => p.marca).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es')
  );
  dom.brandSelect.innerHTML =
    `<option value="Todas">Todas las casas</option>` +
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
    dom.housesTotalLabel.textContent = `${counts.size} casas · ${state.products.length} referencias`;
  }

  const topHouses = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .slice(0, 10);

  dom.housesIndexTable.innerHTML = topHouses
    .map(([brand, count], idx) => {
      const famEntries = [...(familiesByBrand.get(brand)?.entries() || [])].sort((a, b) => b[1] - a[1]);
      const dominantFam = famEntries[0]?.[0] || 'Curaduría';
      const indexStr = String(idx + 1).padStart(2, '0');
      const refWord = count === 1 ? 'referencia' : 'referencias';
      return `
        <button type="button" class="house-row" role="listitem" data-house="${escapeHtml(brand)}" aria-label="Filtrar catálogo por ${escapeHtml(brand)} (${count} ${refWord})">
          <span class="house-idx tabular">${indexStr}</span>
          <span class="house-info">
            <span class="house-name">${escapeHtml(brand)}</span>
            <span class="house-fam">${escapeHtml(dominantFam)}</span>
          </span>
          <span class="house-count tabular">${count} ${refWord}</span>
          <span class="house-arrow" aria-hidden="true">→</span>
        </button>
      `;
    })
    .join('');

  dom.housesIndexTable.querySelectorAll('[data-house]').forEach((row) => {
    row.addEventListener('click', () => {
      const brand = row.dataset.house;
      state.filters.brand = brand;
      state.filters.sort = 'featured';
      if (dom.brandSelect) dom.brandSelect.value = brand;
      if (dom.sortSelect) dom.sortSelect.value = 'featured';
      renderProducts();
      const catalogEl = document.getElementById('catalogo');
      if (catalogEl) catalogEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    });
  });
}

function setupPriceRange() {
  if (!dom.priceRange || !dom.priceRangeValue) return;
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

  const list = state.products.filter((p) => {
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
    return [...list].sort((a, b) => a.precio_usdt_efectivo - b.precio_usdt_efectivo);
  }
  if (sort === 'price-desc') {
    return [...list].sort((a, b) => b.precio_usdt_efectivo - a.precio_usdt_efectivo);
  }
  if (sort === 'projection') {
    return [...list].sort(
      (a, b) =>
        (Number(b.proyeccion) || 0) - (Number(a.proyeccion) || 0) ||
        (Number(b.longevidad_horas) || 0) - (Number(a.longevidad_horas) || 0)
    );
  }

  // Default: alphabetical by house (marca), then alphabetical by fragrance name
  return [...list].sort(
    (a, b) =>
      String(a.marca || '').localeCompare(String(b.marca || ''), 'es') ||
      String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es')
  );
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

/* ---------- Card Template (boxless on alabaster, zero .img-alt swap) ---------- */
function buildProductCardHtml(p, showBrandLabel = false) {
  const price = resolvePricing(p, state.meta);
  const notesText = (p.notas_resumen || [])
    .slice(0, 3)
    .map((n) => escapeHtml(n))
    .join(' · ');

  return `
    <article class="product-card" data-product-id="${escapeHtml(p.id)}">
      <div class="card-media" data-inspect="${escapeHtml(p.id)}" role="button" tabindex="0" aria-label="Vista rápida de ${escapeHtml(p.nombre)}">
        <img class="img-main" src="${escapeHtml(p.imagen || '')}" alt="${escapeHtml(p.nombre_completo || p.nombre)}" loading="lazy" />
        ${p.ultimas_unidades ? '<span class="card-stock-tag">Últimas unds.</span>' : ''}
      </div>

      <div class="card-body">
        ${showBrandLabel ? `<span class="card-brand-flat">${escapeHtml(p.marca)}</span>` : ''}
        <h3 class="card-title" data-inspect="${escapeHtml(p.id)}">${escapeHtml(p.nombre)}</h3>
        <div class="card-notes">${notesText || escapeHtml(p.familia || '')}</div>

        <div class="card-price-row">
          <div class="card-price-usdt tabular">
            ${formatUsd(price.precio_usdt_efectivo)}<small>USDT</small>
          </div>
          <div class="card-price-bcv tabular">
            Tasa BCV Euro ${formatUsd(price.precio_euro_bcv)}
          </div>
        </div>

        <button type="button" class="card-add-btn" data-add="${escapeHtml(p.id)}" aria-label="Agregar ${escapeHtml(p.nombre)} a la bolsa">
          Agregar
        </button>
      </div>
    </article>
  `;
}

/* ---------- Catalog Rendering (Brand-Grouped default vs Flat on Sort) ---------- */
function renderProducts() {
  if (!dom.catalogListing) return;
  updateResetButton();
  const filtered = getFilteredProducts();
  const isGrouped = state.filters.sort === 'featured';

  if (dom.catalogCount) {
    dom.catalogCount.innerHTML = `<strong>${filtered.length}</strong> de ${state.products.length} fragancias`;
  }
  if (dom.btnSheetApplyFilters) {
    dom.btnSheetApplyFilters.textContent = `Aplicar (${filtered.length})`;
  }

  if (filtered.length === 0) {
    dom.catalogListing.innerHTML = `
      <div class="empty-state">
        <h3>Sin coincidencias en este filtro</h3>
        <p>Ajusta el rango de precio, la familia olfativa o prueba con otra búsqueda.</p>
        <button type="button" class="btn btn-outline-dark btn-sm" id="emptyResetBtn">Restablecer filtros</button>
      </div>
    `;
    const btn = document.getElementById('emptyResetBtn');
    if (btn) btn.addEventListener('click', resetFilters);
    return;
  }

  if (isGrouped) {
    const groups = new Map();
    filtered.forEach((p) => {
      const brand = (p.marca || 'Otras casas').trim();
      if (!groups.has(brand)) groups.set(brand, []);
      groups.get(brand).push(p);
    });

    const sortedBrands = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'es'));

    dom.catalogListing.innerHTML = sortedBrands
      .map((brand) => {
        const items = groups.get(brand);
        const refLabel = items.length === 1 ? '1 referencia' : `${items.length} referencias`;
        return `
          <section class="brand-group" data-brand-group="${escapeHtml(brand)}" aria-label="${escapeHtml(brand)}">
            <div>
              <span class="brand-group-rule" aria-hidden="true"></span>
              <div class="brand-group-head">
                <h3 class="brand-group-title">${escapeHtml(brand)}</h3>
                <span class="brand-group-count tabular">${refLabel}</span>
              </div>
            </div>
            <div class="product-grid">
              ${items.map((p) => buildProductCardHtml(p, false)).join('')}
            </div>
          </section>
        `;
      })
      .join('');
    dom.catalogListing.dataset.view = 'grouped';
  } else {
    dom.catalogListing.innerHTML = `
      <div class="product-grid" id="productGrid">
        ${filtered.map((p) => buildProductCardHtml(p, true)).join('')}
      </div>
    `;
    dom.catalogListing.dataset.view = 'flat';
  }

  bindImageFallbacks(dom.catalogListing);

  dom.catalogListing.querySelectorAll('[data-inspect]').forEach((el) => {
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

  dom.catalogListing.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const product = state.products.find((p) => p.id === btn.dataset.add);
      if (product) addToBag(product);
    });
  });

  initCatalogScrollReveals();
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
  if (dom.searchInput) dom.searchInput.value = '';
  if (dom.genderSelect) dom.genderSelect.value = 'Todos';
  if (dom.brandSelect) dom.brandSelect.value = 'Todas';
  if (dom.priceRange) dom.priceRange.value = String(state.priceCap);
  if (dom.priceRangeValue) dom.priceRangeValue.textContent = `$${state.priceCap}`;
  if (dom.sortSelect) dom.sortSelect.value = 'featured';
  if (dom.familyChips) {
    dom.familyChips.querySelectorAll('.chip').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.family === 'Todas');
    });
  }
  renderProducts();
}

/* ---------- Overlay / Modal / Drawer / Native <dialog> Management ---------- */
function syncBackdrop() {
  const qvOpen = Boolean(dom.quickViewModal?.classList.contains('is-open'));
  const sheetOpen = Boolean(dom.filtersSheet?.classList.contains('is-open'));
  const anyOpen = qvOpen || sheetOpen;

  if (dom.backdrop) {
    dom.backdrop.classList.toggle('is-open', anyOpen);
    dom.backdrop.setAttribute('aria-hidden', String(!anyOpen));
  }

  const isMobile = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
  document.body.classList.toggle('no-scroll', qvOpen || (sheetOpen && !isMobile));
}

function openFiltersSheet() {
  if (!dom.filtersSheet) return;
  closeQuickView();
  if (dom.bagDrawer?.open) closeBag();

  dom.filtersSheet.classList.add('is-open');
  dom.filtersSheet.setAttribute('aria-hidden', 'false');
  dom.btnOpenFiltersSheet?.setAttribute('aria-expanded', 'true');
  syncBackdrop();
}

function closeFiltersSheet() {
  if (!dom.filtersSheet || !dom.filtersSheet.classList.contains('is-open')) return;
  dom.filtersSheet.classList.remove('is-open');
  dom.filtersSheet.setAttribute('aria-hidden', 'true');
  dom.btnOpenFiltersSheet?.setAttribute('aria-expanded', 'false');
  syncBackdrop();
}

function openQuickView(product) {
  closeFiltersSheet();
  if (dom.bagDrawer?.open) closeBag();
  renderQuickViewContent(dom.quickViewContent, product, state.meta, 'usdt', {
    onAdd: (p) => {
      addToBag(p);
      closeQuickView();
      openBag();
    },
    onAskAi: (p) => {
      closeQuickView();
      aiController?.setContextProduct(p);
      toggleAiPanel(true);
    },
  });
  dom.quickViewModal.classList.add('is-open');
  dom.quickViewModal.setAttribute('aria-hidden', 'false');
  syncBackdrop();
}

function closeQuickView() {
  if (!dom.quickViewModal || !dom.quickViewModal.classList.contains('is-open')) return;
  dom.quickViewModal.classList.remove('is-open');
  dom.quickViewModal.setAttribute('aria-hidden', 'true');
  syncBackdrop();
}

function openBag() {
  if (!dom.bagDrawer || dom.bagDrawer.open) return;
  closeFiltersSheet();
  closeQuickView();
  syncBagUI();
  isBagClosing = false;

  if (typeof dom.bagDrawer.showModal === 'function') {
    dom.bagDrawer.showModal();
  } else {
    dom.bagDrawer.setAttribute('open', '');
  }

  const gsap = getGsap();
  if (gsap) {
    gsap.killTweensOf(dom.bagDrawer);
    gsap.fromTo(
      dom.bagDrawer,
      { xPercent: 100 },
      { xPercent: 0, duration: 0.36, ease: 'expo.out', clearProps: 'transform' }
    );
  }
}

function closeBag() {
  if (!dom.bagDrawer || !dom.bagDrawer.open || isBagClosing) return;
  const gsap = getGsap();

  if (gsap) {
    isBagClosing = true;
    gsap.killTweensOf(dom.bagDrawer);
    gsap.to(dom.bagDrawer, {
      xPercent: 102,
      duration: 0.22,
      ease: 'power2.in',
      onComplete: () => {
        if (typeof dom.bagDrawer.close === 'function') dom.bagDrawer.close();
        else dom.bagDrawer.removeAttribute('open');
        gsap.set(dom.bagDrawer, { clearProps: 'transform' });
        isBagClosing = false;
      },
    });
  } else {
    if (typeof dom.bagDrawer.close === 'function') dom.bagDrawer.close();
    else dom.bagDrawer.removeAttribute('open');
  }
}

function toggleAiPanel(forceOpen) {
  if (!dom.aiPanel) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !dom.aiPanel.classList.contains('is-open');
  dom.aiPanel.classList.toggle('is-open', shouldOpen);
  dom.aiPanel.setAttribute('aria-hidden', String(!shouldOpen));

  if (shouldOpen) {
    setTimeout(() => dom.aiInput?.focus(), 140);
  }
}

/* ---------- Bag State Actions (with live stock & price change protection) ---------- */
function snapshotProductPrice(product) {
  const price = resolvePricing(product, state.meta);
  return {
    precio_usdt_efectivo: price.precio_usdt_efectivo,
    precio_euro_bcv: price.precio_euro_bcv,
  };
}

function getBagItems() {
  const lookup = state.allProducts.length ? state.allProducts : state.products;
  let snapshotsDirty = false;

  const items = Object.entries(state.bag)
    .map(([id, qty]) => {
      if (qty <= 0) return null;
      const product = lookup.find((p) => p.id === id);
      if (!product) {
        return {
          product: { id, marca: 'Archivo', nombre: id, volumen: '', imagen: '', in_stock: false, precio_usdt_efectivo: 0, precio_euro_bcv: 0 },
          qty,
          issue: 'out_of_stock',
          previousPrice: 0,
          currentPrice: 0,
        };
      }

      const current = snapshotProductPrice(product);
      if (!state.bagSnapshots[id]) {
        state.bagSnapshots[id] = current;
        snapshotsDirty = true;
      }
      const snap = state.bagSnapshots[id];
      const isOutOfStock = product.in_stock === false;
      const priceChanged =
        !isOutOfStock &&
        (Number(snap.precio_usdt_efectivo) !== current.precio_usdt_efectivo ||
          Number(snap.precio_euro_bcv) !== current.precio_euro_bcv);

      return {
        product,
        qty,
        issue: isOutOfStock ? 'out_of_stock' : priceChanged ? 'price_changed' : null,
        previousPrice: Number(snap.precio_usdt_efectivo) || current.precio_usdt_efectivo,
        currentPrice: current.precio_usdt_efectivo,
      };
    })
    .filter(Boolean);

  if (snapshotsDirty) saveBagSnapshots(state.bagSnapshots);
  return items;
}

function syncBagUI() {
  renderBagDrawer(bagElements, getBagItems(), state.meta, state.checkout, {
    onChangeQty: (id, delta) => {
      const next = (state.bag[id] || 0) + delta;
      if (next <= 0) {
        delete state.bag[id];
        delete state.bagSnapshots[id];
        saveBagSnapshots(state.bagSnapshots);
      } else {
        state.bag[id] = next;
      }
      saveBag(state.bag);
      syncBagUI();
    },
    onRemove: (id) => {
      delete state.bag[id];
      delete state.bagSnapshots[id];
      saveBag(state.bag);
      saveBagSnapshots(state.bagSnapshots);
      syncBagUI();
    },
    onConfirmPrice: (id) => {
      const lookup = state.allProducts.length ? state.allProducts : state.products;
      const product = lookup.find((p) => p.id === id);
      if (product) {
        state.bagSnapshots[id] = snapshotProductPrice(product);
        saveBagSnapshots(state.bagSnapshots);
        showToast(`Precio confirmado: ${product.nombre}`);
      }
      syncBagUI();
    },
    onConfirmAllPrices: () => {
      const items = getBagItems();
      items.forEach((it) => {
        if (it.issue === 'price_changed') {
          state.bagSnapshots[it.product.id] = snapshotProductPrice(it.product);
        }
      });
      saveBagSnapshots(state.bagSnapshots);
      showToast('Nuevos precios confirmados');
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
  state.bagSnapshots[product.id] = snapshotProductPrice(product);
  saveBag(state.bag);
  saveBagSnapshots(state.bagSnapshots);
  syncBagUI();
  showToast(`Agregado: ${product.marca} · ${product.nombre}`);
}

/* ---------- Events ---------- */
function bindEvents() {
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

  // Filter Drawer / Bottom-Sheet
  dom.btnOpenFiltersSheet?.addEventListener('click', openFiltersSheet);
  dom.btnCloseFiltersSheet?.addEventListener('click', closeFiltersSheet);
  dom.btnSheetApplyFilters?.addEventListener('click', closeFiltersSheet);
  dom.btnSheetClearFilters?.addEventListener('click', () => {
    resetFilters();
    showToast('Filtros restablecidos');
  });

  // Shared backdrop
  dom.backdrop?.addEventListener('click', () => {
    closeQuickView();
    closeFiltersSheet();
  });
  dom.btnCloseQuickView?.addEventListener('click', closeQuickView);

  // Native <dialog> Bag Events
  dom.btnOpenBag?.addEventListener('click', openBag);
  dom.btnCloseBag?.addEventListener('click', closeBag);
  dom.bagDrawer?.addEventListener('click', (e) => {
    // Click outside dialog content box (on ::backdrop)
    if (e.target === dom.bagDrawer) {
      const rect = dom.bagDrawer.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) closeBag();
    }
  });
  dom.bagDrawer?.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeBag();
  });

  // AI Advisor (global triggers never attach a perfume context)
  dom.aiFab?.addEventListener('click', () => {
    const isOpening = !dom.aiPanel?.classList.contains('is-open');
    if (isOpening) aiController?.clearContextProduct();
    toggleAiPanel();
  });
  dom.btnCloseAi?.addEventListener('click', () => toggleAiPanel(false));
  dom.btnHeroAdvisor?.addEventListener('click', () => {
    aiController?.clearContextProduct();
    toggleAiPanel(true);
  });
  dom.btnOpenAdvisorNav?.addEventListener('click', () => {
    aiController?.clearContextProduct();
    toggleAiPanel(true);
  });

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
    if (items.some((it) => it.issue === 'out_of_stock')) {
      showToast('Quita los perfumes agotados antes de enviar por WhatsApp');
      return;
    }
    if (items.some((it) => it.issue === 'price_changed')) {
      showToast('Confirma los nuevos precios antes de enviar por WhatsApp');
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
    state.bagSnapshots = {};
    state.checkout.reference = '';
    saveBag(state.bag);
    saveBagSnapshots(state.bagSnapshots);
    syncBagUI();
    showToast('Bolsa vaciada');
  });

  // Escape closes non-dialog overlays
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeQuickView();
      closeFiltersSheet();
      toggleAiPanel(false);
    }
  });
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
        <button type="button" class="btn btn-champagne btn-sm" id="btnErrorRetry">Reintentar carga</button>
        <a href="https://wa.me/584244940653" target="_blank" rel="noopener" class="btn btn-outline-light btn-sm">Abrir WhatsApp</a>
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

const PLACEHOLDER_IMAGE_RE = /^\/?assets\/perfume-/i;
const MINI_NAME_RE = /\bmini\b/i;

function hasRealProductPhoto(product) {
  const img = String(product?.imagen || '').trim();
  if (!img || PLACEHOLDER_IMAGE_RE.test(img)) return false;
  const isRemote = /^https?:\/\//i.test(img);
  if (!isRemote) return false;
  const label = `${product?.marca || ''} ${product?.nombre || ''} ${product?.nombre_completo || ''}`;
  if (MINI_NAME_RE.test(label) && !isRemote) return false;
  return true;
}

function isCatalogProductVisible(product) {
  if (!product) return false;
  if (product.in_stock === false) return false;
  return hasRealProductPhoto(product);
}

/* ---------- Bootstrap ---------- */
async function init() {
  runStepSafely('GSAP ScrollTrigger', () => initGsapPlugins());
  runStepSafely('smart contrast navbar', () => initSmartNavbar());
  runStepSafely('animación hero', () => animateHeroEntrance());
  runStepSafely('animaciones de scroll', () => initScrollAnimations());
  runStepSafely('esqueleto de carga', () => renderSkeletons(8));
  runStepSafely('eventos de navegación y filtros', () => bindEvents());
  runStepSafely('Asesor IA', () => {
    aiController = initAiAdvisor(
      {
        panel: dom.aiPanel,
        messagesEl: dom.aiMessages,
        form: dom.aiForm,
        input: dom.aiInput,
        promptChips: Array.from(document.querySelectorAll('.ai-prompt-chip')),
        promptsEl: document.getElementById('aiPrompts'),
        contextBarEl: document.getElementById('aiContextBar'),
        contextCheckboxEl: document.getElementById('aiContextCheckbox'),
        contextLabelEl: document.getElementById('aiContextLabel'),
        removeContextBtn: document.getElementById('btnRemoveAiContext'),
      },
      () => state.products,
      (product) => {
        toggleAiPanel(false);
        openQuickView(product);
      }
    );
  });

  let data;
  try {
    data = await fetchCatalogResilient();
  } catch (err) {
    const message = err?.message ? String(err.message) : String(err || 'Error desconocido');
    showErrorBoundary('No se pudo cargar el catálogo', err);
    if (dom.catalogListing) {
      dom.catalogListing.innerHTML = `
        <div class="empty-state">
          <h3>No se pudo cargar el catálogo</h3>
          <p>${escapeHtml(message)}</p>
          <button type="button" class="btn btn-outline-dark btn-sm" onclick="location.reload()">Reintentar</button>
        </div>
      `;
    }
    return;
  }

  const rawProducts = Array.isArray(data.productos) ? data.productos : [];
  state.meta = data.meta || {};
  state.allProducts = rawProducts;
  state.products = rawProducts.filter(isCatalogProductVisible);
  const familias =
    Array.isArray(data.familias) && data.familias.length
      ? data.familias
      : ['Todas', 'Amaderados', 'Dulces/Gourmand', 'Frescos/Cítricos', 'Especiados', 'Cuero/Humo'];

  await new Promise((r) => setTimeout(r, 140));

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
    if (dom.catalogListing) {
      dom.catalogListing.innerHTML = `
        <div class="empty-state">
          <h3>No se pudieron mostrar las fragancias</h3>
          <p>${escapeHtml(message)}</p>
          <button type="button" class="btn btn-outline-dark btn-sm" onclick="location.reload()">Reintentar</button>
        </div>
      `;
    }
  }

  runStepSafely('bolsa de compras', () => syncBagUI());
  runStepSafely('Match Olfativo', () => initOlfactoryQuiz(dom.quizPanel, () => state.products, openQuickView));
}

init();
