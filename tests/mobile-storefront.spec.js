// @ts-check
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOTS_DIR = path.resolve(process.cwd(), 'tests', 'screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
});

/**
 * Attaches pageerror and console.error collectors and checks zero critical local errors.
 * @param {import('@playwright/test').Page} page
 */
function trackErrors(page) {
  /** @type {string[]} */
  const pageErrors = [];
  /** @type {{ text: string, url: string }[]} */
  const consoleErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push({ text: msg.text(), url: msg.location()?.url || '' });
    }
  });

  return {
    assertClean() {
      const localConsoleErrors = consoleErrors.filter(
        (e) => !e.url || e.url.startsWith('http://127.0.0.1:4178')
      );
      expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(
        localConsoleErrors,
        `Same-origin console errors: ${localConsoleErrors.map((e) => `${e.text} (${e.url})`).join(' | ')}`
      ).toEqual([]);
    },
  };
}

test.describe('NOCTURNE PARFUM — Flagship Verification (390×844 & 1440×900)', () => {
  test('Móvil 390×844: header completo, catálogo agrupado 2 cols, filtros bottom-sheet, ritual, bolsa <dialog>', async ({ page }) => {
    const errors = trackErrors(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const firstCard = page.locator('#catalogListing .product-card').first();
    await expect(firstCard).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(950);

    // 1. Mobile Hero screenshot + copy & fold check
    const heroCheckMobile = await page.evaluate(() => {
      const kicker = document.querySelector('.hero-kicker')?.textContent?.trim() || '';
      const sub = document.querySelector('.hero-subtitle')?.textContent?.trim() || '';
      const footnote = document.querySelector('.hero-footnote')?.textContent?.trim() || '';
      const countEl = document.getElementById('heroStatCount');
      const countText = countEl?.textContent?.trim() || '';
      const fnRect = document.querySelector('.hero-footnote')?.getBoundingClientRect();
      return {
        kicker,
        sub,
        footnote,
        countText,
        fnBottom: fnRect ? Math.round(fnRect.bottom) : 9999,
      };
    });
    expect(heroCheckMobile.kicker.toLowerCase()).toBe('curaduría de perfumería');
    expect(heroCheckMobile.sub.toLowerCase()).not.toContain('doble tarifa');
    expect(heroCheckMobile.footnote.toLowerCase()).not.toContain('factor reposición');
    expect(heroCheckMobile.countText).toBe('365');
    expect(heroCheckMobile.fnBottom, 'referencias activas must fit completely inside 390x844 fold').toBeLessThanOrEqual(844);

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-mobile-hero-390x844.png'), fullPage: false });

    // Header overflow & full Bolsa button check
    const navMetrics = await page.evaluate(() => {
      const docEl = document.documentElement;
      const nav = document.getElementById('siteNav');
      const brand = document.querySelector('.brand-mark');
      const advisor = document.getElementById('btnOpenAdvisorNav');
      const bag = document.getElementById('btnOpenBag');
      const brandR = brand?.getBoundingClientRect();
      const advR = advisor?.getBoundingClientRect();
      const bagR = bag?.getBoundingClientRect();
      return {
        innerWidth: window.innerWidth,
        docScrollWidth: docEl.scrollWidth,
        navScrollWidth: nav?.scrollWidth ?? 0,
        navClientWidth: nav?.clientWidth ?? 0,
        brandRight: brandR?.right ?? 0,
        advLeft: advR?.left ?? 0,
        advRight: advR?.right ?? 0,
        bagLeft: bagR?.left ?? 0,
        bagRight: bagR?.right ?? 0,
        bagScrollWidth: bag?.scrollWidth ?? 0,
        bagClientWidth: bag?.clientWidth ?? 0,
        bagText: bag?.innerText.replace(/\s+/g, ' ').trim() || '',
        navTheme: nav?.getAttribute('data-theme'),
      };
    });

    expect(navMetrics.docScrollWidth, 'No horizontal overflow at 390px').toBeLessThanOrEqual(navMetrics.innerWidth + 1);
    expect(navMetrics.navScrollWidth, 'Navbar must not overflow horizontally').toBeLessThanOrEqual(navMetrics.navClientWidth + 1);
    expect(navMetrics.bagRight, 'Bolsa button must fit completely inside 390px').toBeLessThanOrEqual(390);
    expect(navMetrics.bagLeft, 'Bolsa must not overlap Asesor').toBeGreaterThanOrEqual(navMetrics.advRight - 1);
    expect(navMetrics.advLeft, 'Asesor must not overlap brand wordmark').toBeGreaterThanOrEqual(navMetrics.brandRight - 1);
    expect(navMetrics.bagScrollWidth, 'Bolsa text must not clip').toBeLessThanOrEqual(navMetrics.bagClientWidth + 1);
    expect(navMetrics.bagText.toLowerCase()).toContain('bolsa');
    expect(navMetrics.navTheme).toBe('dark');

    // Scroll to Catalog (bone band) -> smart navbar should flip to light
    await page.evaluate(() => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await page.waitForTimeout(700);

    const catalogMetrics = await page.evaluate(() => {
      const navTheme = document.getElementById('siteNav')?.getAttribute('data-theme');
      const listingView = document.getElementById('catalogListing')?.getAttribute('data-view');
      const brandGroups = document.querySelectorAll('.brand-group').length;
      const firstGrid = document.querySelector('.brand-group .product-grid');
      const cols = firstGrid ? window.getComputedStyle(firstGrid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
      const altImgs = document.querySelectorAll('.img-alt').length;
      const placeholderImgs = Array.from(document.querySelectorAll('#catalogListing img')).filter((img) =>
        /assets\/perfume-/i.test(img.getAttribute('src') || '')
      ).length;
      const totalCards = document.querySelectorAll('#catalogListing .product-card').length;
      const refBcvLeft = Array.from(document.querySelectorAll('#catalogListing .card-price-bcv')).filter((el) =>
        el.textContent?.includes('Ref. BCV')
      ).length;
      const tasaBcvCount = Array.from(document.querySelectorAll('#catalogListing .card-price-bcv')).filter((el) =>
        el.textContent?.includes('Tasa BCV Euro')
      ).length;
      const gucciCount = document.querySelector('.brand-group[data-brand-group="Gucci"] .brand-group-count')?.textContent?.trim() || '';
      const chCount = document.querySelector('.brand-group[data-brand-group="Carolina Herrera"] .brand-group-count')?.textContent?.trim() || '';
      const miniGroup = document.querySelector('.brand-group[data-brand-group="Mini"]');
      const cards = firstGrid ? Array.from(firstGrid.querySelectorAll('.product-card')) : [];
      const r0 = cards[0]?.getBoundingClientRect();
      const r1 = cards[1]?.getBoundingClientRect();
      return {
        navTheme,
        listingView,
        brandGroups,
        cols,
        altImgs,
        placeholderImgs,
        totalCards,
        refBcvLeft,
        tasaBcvCount,
        gucciCount,
        chCount,
        hasMiniGroup: Boolean(miniGroup),
        sameRow: r0 && r1 ? Math.abs(r0.top - r1.top) <= 2 : false,
        equalHeight: r0 && r1 ? Math.abs(r0.height - r1.height) <= 2 : false,
        rightEdge: r1 ? Math.round(r1.right) : 0,
      };
    });

    expect(catalogMetrics.navTheme, 'Navbar must flip to light theme over bone catalog band').toBe('light');
    expect(catalogMetrics.listingView, 'Default catalog view must be grouped by brand').toBe('grouped');
    expect(catalogMetrics.brandGroups).toBe(92);
    expect(catalogMetrics.totalCards).toBe(365);
    expect(catalogMetrics.placeholderImgs, 'Zero local placeholder assets/perfume-*.jpg photos in grid').toBe(0);
    expect(catalogMetrics.hasMiniGroup, 'Empty Mini house must be hidden').toBe(false);
    expect(catalogMetrics.gucciCount).toBe('1 referencia');
    expect(catalogMetrics.chCount).toBe('23 referencias');
    expect(catalogMetrics.refBcvLeft).toBe(0);
    expect(catalogMetrics.tasaBcvCount).toBe(365);
    expect(catalogMetrics.cols, 'Mobile catalog grid must show 2 columns').toBe(2);
    expect(catalogMetrics.altImgs, 'Zero secondary .img-alt images allowed').toBe(0);
    expect(catalogMetrics.sameRow).toBe(true);
    expect(catalogMetrics.equalHeight).toBe(true);
    expect(catalogMetrics.rightEdge).toBeLessThanOrEqual(390);

    // Also scroll Gucci into view for screenshot 02 to visually confirm zero black placeholder squares
    await page.evaluate(() => document.querySelector('.brand-group[data-brand-group="Gucci"]')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '02-mobile-catalog-390x844.png'), fullPage: false });

    // Filters collapsed by default & bottom-sheet opens cleanly
    const filterSheet = page.locator('#filtersSheet');
    await expect(filterSheet).toHaveAttribute('aria-hidden', 'true');
    await page.locator('#btnOpenFiltersSheet').click();
    await page.waitForTimeout(450);
    await expect(filterSheet).toHaveAttribute('aria-hidden', 'false');
    await expect(filterSheet).toHaveClass(/is-open/);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '03-mobile-filters-sheet-390x844.png'), fullPage: false });
    await page.locator('#btnSheetApplyFilters').click();
    await page.waitForTimeout(300);
    await expect(filterSheet).toHaveAttribute('aria-hidden', 'true');

    // Scroll to Ritual 4-step band -> navbar returns to dark
    await page.locator('#ritual').scrollIntoViewIfNeeded();
    await page.waitForTimeout(750);
    expect(await page.locator('#siteNav').getAttribute('data-theme')).toBe('dark');
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '04-mobile-ritual-390x844.png'), fullPage: false });

    // Add first product & open native <dialog> Bag Drawer
    await page.locator('#catalogo').scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.locator('[data-add]').first().click();
    await expect(page.locator('#navBagCount')).toHaveText('1');

    await page.locator('#btnOpenBag').click();
    await page.waitForTimeout(500);
    const bagState = await page.evaluate(() => {
      const dlg = /** @type {HTMLDialogElement|null} */ (document.getElementById('bagDrawer'));
      const qtyBtn = document.querySelector('.qty-stepper button')?.getBoundingClientRect();
      return {
        tagName: dlg?.tagName,
        isOpen: Boolean(dlg?.open),
        qtyBtnWidth: qtyBtn ? Math.round(qtyBtn.width) : 0,
        qtyBtnHeight: qtyBtn ? Math.round(qtyBtn.height) : 0,
      };
    });
    expect(bagState.tagName).toBe('DIALOG');
    expect(bagState.isOpen).toBe(true);
    expect(bagState.qtyBtnWidth, 'Qty stepper buttons must be >=44px').toBeGreaterThanOrEqual(44);
    expect(bagState.qtyBtnHeight, 'Qty stepper buttons must be >=44px').toBeGreaterThanOrEqual(44);

    // Switch to Binance Pay and verify reference gating
    await page.locator('.payment-tab[data-method="binance_pay"]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('#btnCheckoutWa')).toBeDisabled();
    await page.fill('#bagPaymentRef', '98421');
    await expect(page.locator('#btnCheckoutWa')).toBeEnabled();

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '05-mobile-bag-390x844.png'), fullPage: false });

    // Close bag via close button
    await page.locator('#btnCloseBag').click();
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => /** @type {HTMLDialogElement} */ (document.getElementById('bagDrawer')).open)).toBe(false);

    // Also quick 360px narrow header check
    await page.setViewportSize({ width: 360, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const narrow = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      bagRight: document.getElementById('btnOpenBag')?.getBoundingClientRect().right ?? 999,
    }));
    expect(narrow.overflow).toBe(false);
    expect(narrow.bagRight).toBeLessThanOrEqual(360);

    errors.assertClean();
  });

  test('Escritorio 1440×900: hero diagonal, 4 columnas agrupadas, vista plana al ordenar, ritual sticky y bolsa <dialog>', async ({ page }) => {
    const errors = trackErrors(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const firstCard = page.locator('#catalogListing .product-card').first();
    await expect(firstCard).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1050);

    // Desktop Hero
    const deskHero = await page.evaluate(() => {
      const fnRect = document.querySelector('.hero-footnote')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        countText: document.getElementById('heroStatCount')?.textContent?.trim() || '',
        fnBottom: fnRect ? Math.round(fnRect.bottom) : 9999,
      };
    });
    expect(deskHero.overflow, 'No horizontal overflow at 1440px').toBe(false);
    expect(deskHero.countText).toBe('365');
    expect(deskHero.fnBottom, 'referencias activas must fit completely above 1440x900 fold').toBeLessThanOrEqual(900);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '06-desktop-hero-1440x900.png'), fullPage: false });

    // Desktop Catalog (scroll straight to top of band to inspect heading + brand group + 4 cols)
    await page.evaluate(() => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await page.waitForTimeout(800);
    const deskCatalog = await page.evaluate(() => {
      const firstGrid = document.querySelector('.brand-group .product-grid');
      const cols = firstGrid ? window.getComputedStyle(firstGrid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
      return {
        view: document.getElementById('catalogListing')?.getAttribute('data-view'),
        cols,
        navTheme: document.getElementById('siteNav')?.getAttribute('data-theme'),
      };
    });
    expect(deskCatalog.view).toBe('grouped');
    expect(deskCatalog.cols).toBe(4);
    expect(deskCatalog.navTheme).toBe('light');
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '07-desktop-catalog-1440x900.png'), fullPage: false });

    // Verify flat view when sorting by price
    await page.locator('#btnOpenFiltersSheet').click();
    await page.waitForTimeout(420);
    await page.selectOption('#sortSelect', 'price-asc');
    await page.locator('#btnSheetApplyFilters').click();
    await page.waitForTimeout(350);
    expect(await page.locator('#catalogListing').getAttribute('data-view')).toBe('flat');

    // Scroll to Ritual 4-step section (top aligned)
    await page.evaluate(() => document.getElementById('ritual')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await page.waitForTimeout(850);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '08-desktop-ritual-1440x900.png'), fullPage: false });

    // Add item & open desktop <dialog> bag (Pago Móvil check)
    await page.evaluate(() => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await page.waitForTimeout(250);
    await page.locator('[data-add]').first().click();
    await page.locator('#btnOpenBag').click();
    await page.waitForTimeout(500);
    await page.locator('.payment-tab[data-method="pago_movil"]').click();
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '09-desktop-bag-1440x900.png'), fullPage: false });

    errors.assertClean();
  });

  for (const vp of [
    { width: 390, height: 844, tag: 'mobile' },
    { width: 1440, height: 900, tag: 'desktop' },
  ]) {
    test(`IA opcional desde modal (${vp.width}×${vp.height}): jerarquía, sin autoenvío, toggle removible y apertura limpia`, async ({ page }) => {
      const errors = trackErrors(page);

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const firstCardMedia = page.locator('#catalogListing .card-media').first();
      await expect(firstCardMedia).toBeVisible({ timeout: 15000 });
      await page.evaluate(() => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
      await page.waitForTimeout(300);

      // Open Quick View modal
      await firstCardMedia.click();
      const modal = page.locator('#quickViewModal');
      await expect(modal).toHaveAttribute('aria-hidden', 'false');
      await page.waitForTimeout(350);

      const qvName = (await page.locator('#qvTitle').textContent())?.trim() || '';
      expect(qvName.length).toBeGreaterThan(0);

      // Verify primary CTA hierarchy: "Agregar a la bolsa" above subtle "Consultar con IA (opcional)"
      const hierarchy = await page.evaluate(() => {
        const addBtn = document.getElementById('btnQvAddToBag');
        const aiBtn = document.getElementById('btnQvAskAi');
        const addRect = addBtn?.getBoundingClientRect();
        const aiRect = aiBtn?.getBoundingClientRect();
        const addBg = addBtn ? window.getComputedStyle(addBtn).backgroundColor : '';
        const aiBg = aiBtn ? window.getComputedStyle(aiBtn).backgroundColor : '';
        return {
          addBelowOk: Boolean(addRect && aiRect && aiRect.top >= addRect.bottom - 2),
          addBg,
          aiBg,
          aiText: aiBtn?.textContent?.trim() || '',
        };
      });
      expect(hierarchy.addBelowOk, 'Optional AI link must sit below primary CTA').toBe(true);
      expect(hierarchy.addBg).toBe('rgb(198, 168, 124)');
      expect(hierarchy.aiBg).toBe('rgba(0, 0, 0, 0)');
      expect(hierarchy.aiText).toBe('Consultar con IA (opcional)');

      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, `${vp.tag === 'mobile' ? '10' : '12'}-${vp.tag}-quickview-${vp.width}x${vp.height}.png`),
        fullPage: false,
      });

      // Click optional AI link -> closes modal, opens AI panel with NO auto-sent user messages and NO prompt chips
      await page.locator('#btnQvAskAi').click();
      await page.waitForTimeout(350);
      await expect(modal).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator('#aiPanel')).toHaveAttribute('aria-hidden', 'false');
      expect(await page.locator('#aiMessages .ai-msg.user').count(), 'Must not auto-send any user message').toBe(0);
      await expect(page.locator('#aiPrompts')).toBeHidden();

      // Context bar visible, unchecked by default, exact product name
      const contextBar = page.locator('#aiContextBar');
      const contextCheckbox = page.locator('#aiContextCheckbox');
      await expect(contextBar).toBeVisible();
      await expect(page.locator('#aiContextLabel')).toHaveText(`Incluir contexto de ${qvName}`);
      await expect(contextCheckbox).not.toBeChecked();

      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, `${vp.tag === 'mobile' ? '11' : '13'}-${vp.tag}-ai-context-${vp.width}x${vp.height}.png`),
        fullPage: false,
      });

      // Remove context chip with "×"
      await page.locator('#btnRemoveAiContext').click();
      await expect(contextBar).toBeHidden();

      // Re-open from modal, then close and open from global trigger (FAB / Navbar) -> must NOT attach any perfume
      await page.locator('#btnCloseAi').click();
      await page.waitForTimeout(250);
      await firstCardMedia.click();
      await page.waitForTimeout(250);
      await page.locator('#btnQvAskAi').click();
      await expect(contextBar).toBeVisible();
      await page.locator('#btnCloseAi').click();
      await page.waitForTimeout(250);

      if (vp.tag === 'mobile') {
        await page.locator('#aiFab').click();
      } else {
        await page.locator('#btnOpenAdvisorNav').click();
      }
      await page.waitForTimeout(250);
      await expect(page.locator('#aiPanel')).toHaveAttribute('aria-hidden', 'false');
      await expect(contextBar, 'Global AI trigger must never attach a perfume').toBeHidden();

      errors.assertClean();
    });
  }

  test('Protección en bolsa (<dialog>) y ocultamiento de agotados (in_stock: false)', async ({ page }) => {
    const errors = trackErrors(page);

    // Intercept catalog.json in browser only (real file untouched)
    await page.route('**/public/catalog.json', async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      const products = json.productos;
      // Pick two visible products to simulate out-of-stock and price change
      const firstReal = products.find((p) => p.id === 'noc-264') || products[0]; // Lattafa Khamrah ($45)
      const secondReal = products.find((p) => p.id === 'noc-242') || products[1]; // Lattafa Asad Bourbon ($48)
      firstReal.in_stock = false;
      firstReal.stock_status = 'out_of_stock';
      secondReal.previous_price = secondReal.precio_usdt_efectivo;
      secondReal.precio_usdt_efectivo = Number(secondReal.precio_usdt_efectivo) + 6;
      secondReal.precio_euro_bcv = Math.round(secondReal.precio_usdt_efectivo * (1100 / 1015.76));
      secondReal.ahorro_usdt = secondReal.precio_euro_bcv - secondReal.precio_usdt_efectivo;

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(json),
      });
    });

    // Pre-seed bag with both items + original price snapshots before sync changed them
    await page.addInitScript(() => {
      localStorage.setItem('nocturne_parfum_bag_v1', JSON.stringify({ 'noc-264': 1, 'noc-242': 1 }));
      localStorage.setItem(
        'nocturne_parfum_bag_snapshots_v1',
        JSON.stringify({
          'noc-264': { precio_usdt_efectivo: 45, precio_euro_bcv: 49 },
          'noc-242': { precio_usdt_efectivo: 48, precio_euro_bcv: 52 },
        })
      );
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#catalogListing .product-card').first()).toBeVisible({ timeout: 15000 });

    // Out-of-stock item must be hidden from catalog grid & counter decremented (365 -> 364)
    expect(await page.locator('#heroStatCount').textContent()).toBe('364');
    expect(await page.locator('#catalogListing .product-card[data-product-id="noc-264"]').count()).toBe(0);

    // Open bag <dialog>: both warnings visible & WhatsApp blocked
    await page.locator('#btnOpenBag').click();
    await page.waitForTimeout(400);
    await expect(page.locator('#bagIssuesBanner')).toBeVisible();
    await expect(page.locator('.bag-item[data-id="noc-264"]')).toHaveClass(/is-out-of-stock/);
    await expect(page.locator('.bag-item[data-id="noc-242"]')).toHaveClass(/is-price-changed/);
    await expect(page.locator('#btnCheckoutWa')).toBeDisabled();
    await expect(page.locator('#btnCheckoutWaLabel')).toHaveText('Revisa ítems agotados');

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '14-mobile-bag-protection-390x844.png'), fullPage: false });

    // Remove out-of-stock item -> still blocked by unconfirmed price change
    await page.locator('.bag-item[data-id="noc-264"] [data-remove="noc-264"]').click();
    await expect(page.locator('#btnCheckoutWa')).toBeDisabled();
    await expect(page.locator('#btnCheckoutWaLabel')).toHaveText('Confirma cambios de precio');

    // Confirm new price -> WhatsApp unlocks!
    await page.locator('[data-confirm-price="noc-242"]').click();
    await expect(page.locator('#bagIssuesBanner')).toBeHidden();
    await expect(page.locator('#btnCheckoutWa')).toBeEnabled();
    await expect(page.locator('#btnCheckoutWaLabel')).toHaveText('Pedir por WhatsApp');

    errors.assertClean();
  });
});
