#!/usr/bin/env node
/**
 * NOCTURNE PARFUM — Bidirectional Mirror Sync with Rotmi Parfum
 *
 * Syncs public/catalog.json against ROTMI_URL (default: https://rotmi-parfum.com/)
 * with strict guardrails:
 *   - 20s timeout (AbortController / Playwright navigation timeout)
 *   - Bot/CAPTCHA detection (aborts immediately; never bypasses protections)
 *   - Stable merge key: normalized(marca) + '::' + normalized(nombre)
 *   - Never deletes historical records (marks missing/sold-out as in_stock: false)
 *   - Tracks price increases & drops via previous_price & price_delta
 *   - Reactivates returning items (in_stock: true) when available with price > 0
 *   - Never overwrites real remote photos with placeholders
 *   - Anti-crash guardrail: aborts with exit code != 0 if empty or <80% active coverage
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROTMI_URL = 'https://rotmi-parfum.com/';
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MIN_COVERAGE = 0.80;
const PLACEHOLDER_IMAGE_RE = /^\/?assets\/perfume-/i;
const BOT_BLOCK_RE = /(cf-turnstile|captcha|verify you are human|attention required! \| cloudflare|checking your browser|just a moment\.\.\.)/i;
const OUT_OF_STOCK_RE = /(agotado|sin stock|out of stock|sold out|no disponible|unavailable)/i;

export class SyncGuardrailError extends Error {
  constructor(message, code = 'GUARDRAIL_ABORT') {
    super(message);
    this.name = 'SyncGuardrailError';
    this.code = code;
  }
}

export function normalizeText(value = '') {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeKey(marca, nombre) {
  return `${normalizeText(marca)}::${normalizeText(nombre)}`;
}

export function isRealRemoteImage(url) {
  const s = String(url ?? '').trim();
  if (!s) return false;
  if (PLACEHOLDER_IMAGE_RE.test(s)) return false;
  return /^https?:\/\//i.test(s);
}

function parsePriceNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const cleaned = String(raw ?? '')
    .replace(/[^\d.,-]/g, '')
    .trim();
  if (!cleaned) return NaN;
  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    normalized = lastComma > lastDot
      ? cleaned.replaceAll('.', '').replace(',', '.')
      : cleaned.replaceAll(',', '');
  } else if (lastComma > -1) {
    normalized = /,\d{1,2}$/.test(cleaned)
      ? cleaned.replace(',', '.')
      : cleaned.replaceAll(',', '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

function stripTags(html = '') {
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferBrandAndName(title, explicitBrand = '') {
  const cleanTitle = String(title ?? '').trim();
  const cleanBrand = String(explicitBrand ?? '').trim();
  if (cleanBrand) {
    return { marca: cleanBrand, nombre: cleanTitle };
  }
  const dashSplit = cleanTitle.split(/\s+[—–-]\s+/);
  if (dashSplit.length >= 2 && dashSplit[0].length <= 28) {
    return {
      marca: dashSplit[0].trim(),
      nombre: dashSplit.slice(1).join(' - ').trim(),
    };
  }
  const words = cleanTitle.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return { marca: words[0], nombre: words.slice(1).join(' ') };
  }
  return { marca: 'Otras casas', nombre: cleanTitle };
}

function normalizeScrapedItem(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const rawTitle = raw.nombre || raw.title || raw.name || raw.nombre_completo || '';
  const rawBrand = raw.marca || raw.brand?.name || raw.brand || raw.vendor || '';
  const { marca, nombre } = inferBrandAndName(rawTitle, rawBrand);
  if (!nombre) return null;

  const rawCost = raw.costo_base ?? raw.price ?? raw.offers?.price ?? raw.variants?.[0]?.price;
  const costo_base = parsePriceNumber(rawCost);

  const availRaw = String(raw.availability ?? raw.offers?.availability ?? raw.stock_status ?? raw.status ?? '').toLowerCase();
  let in_stock = true;
  if (raw.in_stock === false || raw.available === false || raw.variants?.[0]?.available === false) {
    in_stock = false;
  } else if (availRaw && (OUT_OF_STOCK_RE.test(availRaw) || availRaw.includes('outofstock'))) {
    in_stock = false;
  } else if (Number.isFinite(costo_base) && costo_base <= 0) {
    in_stock = false;
  }

  const rawImg =
    (Array.isArray(raw.image) ? raw.image[0] : raw.image?.src || raw.image) ||
    raw.imagen ||
    raw.images?.[0]?.src ||
    raw.images?.[0] ||
    '';

  return {
    sku: String(raw.sku || raw.variants?.[0]?.sku || '').trim(),
    marca: marca.trim(),
    nombre: nombre.trim(),
    nombre_completo: String(raw.nombre_completo || rawTitle).trim(),
    volumen: String(raw.volumen || '').trim(),
    concentracion: String(raw.concentracion || '').trim(),
    genero: String(raw.genero || '').trim(),
    familia: String(raw.familia || '').trim(),
    costo_base: Number.isFinite(costo_base) && costo_base > 0 ? Number(costo_base.toFixed(2)) : 0,
    in_stock,
    imagen: String(rawImg || '').trim(),
    descripcion: String(raw.descripcion || raw.description || '').trim(),
    notas_resumen: Array.isArray(raw.notas_resumen) ? raw.notas_resumen : [],
  };
}

/**
 * Extracts products from JSON payloads (array, { productos }, Shopify { products }).
 */
export function extractProductsFromJson(payload) {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.productos)
    ? payload.productos
    : Array.isArray(payload?.products)
    ? payload.products
    : Array.isArray(payload?.items)
    ? payload.items
    : null;
  if (!list) return [];
  return list.map(normalizeScrapedItem).filter(Boolean);
}

/**
 * Extracts products from HTML (JSON-LD Product / ItemList, embedded JSON, or product cards).
 */
export function extractProductsFromHtml(html) {
  const content = String(html ?? '');
  if (!content.trim()) {
    throw new SyncGuardrailError('El HTML recibido está vacío.', 'EMPTY_HTML');
  }
  if (BOT_BLOCK_RE.test(content)) {
    throw new SyncGuardrailError(
      'La fuente devolvió una página de bloqueo/CAPTCHA. Se aborta sin modificar el catálogo.',
      'BOT_BLOCKED'
    );
  }

  const found = [];

  // 1. JSON-LD <script type="application/ld+json">
  const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = ldRe.exec(content)) !== null) {
    const rawJson = match[1].trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (node?.['@type'] === 'ItemList' && Array.isArray(node.itemListElement)) {
          for (const el of node.itemListElement) {
            const item = el?.item || el;
            const norm = normalizeScrapedItem(item);
            if (norm) found.push(norm);
          }
        } else if (node?.['@type'] === 'Product') {
          const norm = normalizeScrapedItem(node);
          if (norm) found.push(norm);
        } else if (Array.isArray(node?.['@graph'])) {
          for (const g of node['@graph']) {
            if (g?.['@type'] === 'Product') {
              const norm = normalizeScrapedItem(g);
              if (norm) found.push(norm);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  if (found.length > 0) return deduplicateScraped(found);

  // 2. HTML Product Cards (data-price / data-product / article.product-card / .product)
  const cardRe = /<(article|div|li)[^>]*(?:class=["'][^"']*(?:product-card|product-item|wc-block-grid__product|type-product|catalog-card)[^"']*["']|data-product-name=)[^>]*>([\s\S]*?)<\/\1>/gi;
  while ((match = cardRe.exec(content)) !== null) {
    const attrs = match[0].slice(0, match[0].indexOf('>') + 1);
    const body = match[2];

    const attrBrand = (attrs.match(/data-brand=["']([^"']+)["']/i) || [])[1] || '';
    const attrName = (attrs.match(/data-(?:product-name|name|title)=["']([^"']+)["']/i) || [])[1] || '';
    const attrPrice = (attrs.match(/data-price=["']([^"']+)["']/i) || [])[1] || '';
    const attrStock = (attrs.match(/data-(?:in-stock|stock|availability)=["']([^"']+)["']/i) || [])[1] || '';
    const attrImg = (attrs.match(/data-image=["']([^"']+)["']/i) || [])[1] || '';

    const titleMatch =
      attrName ||
      stripTags((body.match(/<(?:h2|h3|h4|a)[^>]*class=["'][^"']*(?:title|name)[^"']*["'][^>]*>([\s\S]*?)<\/(?:h2|h3|h4|a)>/i) || [])[1] || '');
    const brandMatch =
      attrBrand ||
      stripTags((body.match(/<[^>]*class=["'][^"']*(?:brand|vendor|marca)[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i) || [])[1] || '');
    const priceMatch =
      attrPrice ||
      stripTags((body.match(/<[^>]*class=["'][^"']*(?:price|precio)[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i) || [])[1] || '') ||
      ((stripTags(body).match(/\$\s*(\d{1,4}(?:[.,]\d{1,2})?)/) || [])[1] || '');
    const imgMatch =
      attrImg ||
      (body.match(/<img[^>]*src=["']([^"']+)["']/i) || [])[1] ||
      '';
    const textAll = `${attrStock} ${stripTags(body)}`.toLowerCase();
    const outOfStock =
      attrStock === 'false' ||
      attrStock === '0' ||
      OUT_OF_STOCK_RE.test(textAll);

    const norm = normalizeScrapedItem({
      marca: brandMatch,
      nombre: titleMatch,
      costo_base: priceMatch,
      in_stock: !outOfStock,
      imagen: imgMatch,
    });
    if (norm) found.push(norm);
  }

  return deduplicateScraped(found);
}

function deduplicateScraped(items) {
  const byKey = new Map();
  for (const item of items) {
    const key = normalizeKey(item.marca, item.nombre);
    if (!key || key === '::') continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
      continue;
    }
    // Prefer entry with valid price and real remote image
    byKey.set(key, {
      ...prev,
      ...item,
      costo_base: item.costo_base > 0 ? item.costo_base : prev.costo_base,
      imagen: isRealRemoteImage(item.imagen) ? item.imagen : prev.imagen,
      in_stock: prev.in_stock || item.in_stock,
    });
  }
  return [...byKey.values()];
}

function computePricing(costoBase, meta) {
  const margen = Number(meta?.margen_ganancia) || 1.25;
  const tasaUsdt = Number(meta?.tasa_usdt) || 1100;
  const tasaEuro = Number(meta?.tasa_euro_bcv) || 1015.76;
  const factor = Number(meta?.factor_reposicion) || tasaUsdt / tasaEuro;
  const precio_usdt_efectivo = Math.round(costoBase * margen);
  const precio_euro_bcv = Math.round(precio_usdt_efectivo * factor);
  const ahorro_usdt = Math.max(0, precio_euro_bcv - precio_usdt_efectivo);
  return { precio_usdt_efectivo, precio_euro_bcv, ahorro_usdt };
}

function nextSequentialId(existingProducts) {
  let maxNum = 0;
  for (const p of existingProducts) {
    const m = String(p?.id || '').match(/^noc-(\d+)$/i);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return () => {
    maxNum += 1;
    return `noc-${String(maxNum).padStart(3, '0')}`;
  };
}

/**
 * Pure bidirectional merge between existing catalog and freshly fetched Rotmi items.
 * Never deletes historical records and aborts on empty / <minCoverage runs.
 */
export function mergeCatalog(existingCatalog, scrapedItems, options = {}) {
  const nowIso = options.nowIso || new Date().toISOString();
  const minCoverage = Number.isFinite(options.minCoverage) ? options.minCoverage : DEFAULT_MIN_COVERAGE;

  if (!existingCatalog || !Array.isArray(existingCatalog.productos)) {
    throw new SyncGuardrailError('El archivo catalog.json actual no tiene un arreglo productos válido.', 'INVALID_CATALOG');
  }
  if (!Array.isArray(scrapedItems) || scrapedItems.length === 0) {
    throw new SyncGuardrailError('La fuente no devolvió productos válidos (lista vacía). Se aborta sin modificar el catálogo.', 'EMPTY_SOURCE');
  }

  const existingProducts = existingCatalog.productos;
  const previousActiveCount = existingProducts.filter((p) => p.in_stock !== false).length;
  const minRequired = Math.ceil(previousActiveCount * minCoverage);

  if (previousActiveCount > 0 && scrapedItems.length < minRequired) {
    throw new SyncGuardrailError(
      `Guardrail anti-caída: se recibieron ${scrapedItems.length} productos, menos del ${Math.round(minCoverage * 100)}% requerido (${minRequired} de ${previousActiveCount} activos). Se aborta sin modificar precios ni stock.`,
      'LOW_COVERAGE'
    );
  }

  const meta = { ...(existingCatalog.meta || {}) };
  const byKey = new Map();
  const bySku = new Map();
  for (const p of existingProducts) {
    const key = normalizeKey(p.marca, p.nombre);
    if (key) byKey.set(key, p);
    if (p.sku) bySku.set(String(p.sku).trim(), p);
  }

  const allocId = nextSequentialId(existingProducts);
  const matchedIds = new Set();

  const report = {
    timestamp: nowIso,
    source_count: scrapedItems.length,
    previous_total: existingProducts.length,
    previous_active: previousActiveCount,
    added: [],
    price_changed: [],
    out_of_stock: [],
    missing_from_source: [],
    reactivated: [],
    images_updated: [],
    unchanged: 0,
  };

  const mergedProducts = existingProducts.map((p) => ({ ...p }));
  const mergedById = new Map(mergedProducts.map((p) => [p.id, p]));

  for (const incoming of scrapedItems) {
    const key = normalizeKey(incoming.marca, incoming.nombre);
    const existingRef = (incoming.sku && bySku.get(incoming.sku)) || byKey.get(key);

    if (!existingRef) {
      // Alta: new fragrance from Rotmi
      if (incoming.costo_base <= 0) continue;
      const pricing = computePricing(incoming.costo_base, meta);
      const id = allocId();
      const newProduct = {
        id,
        sku: incoming.sku || '',
        nombre: incoming.nombre,
        nombre_completo: incoming.nombre_completo || `${incoming.marca} ${incoming.nombre}`,
        marca: incoming.marca,
        volumen: incoming.volumen || '100 ml',
        concentracion: incoming.concentracion || 'Eau de Parfum',
        genero: incoming.genero || 'Unisex',
        familia: incoming.familia || 'Amaderados',
        familias_secundarias: [],
        destacado: false,
        ultimas_unidades: false,
        in_stock: incoming.in_stock !== false,
        stock_status: incoming.in_stock !== false ? 'in_stock' : 'out_of_stock',
        costo_base: incoming.costo_base,
        ...pricing,
        proyeccion: 7.5,
        longevidad_horas: 8,
        ocasiones: ['dia', 'noche'],
        notas_resumen: Array.isArray(incoming.notas_resumen) && incoming.notas_resumen.length ? incoming.notas_resumen : [],
        piramide: { salida: [], corazon: [], fondo: [] },
        descripcion: incoming.descripcion || `${incoming.concentracion || 'Eau de Parfum'} de la casa ${incoming.marca}.`,
        imagen: isRealRemoteImage(incoming.imagen) ? incoming.imagen : '',
        added_at: nowIso,
      };
      mergedProducts.push(newProduct);
      mergedById.set(id, newProduct);
      matchedIds.add(id);
      report.added.push({
        id,
        marca: newProduct.marca,
        nombre: newProduct.nombre,
        precio_usdt_efectivo: newProduct.precio_usdt_efectivo,
        in_stock: newProduct.in_stock,
      });
      continue;
    }

    const target = mergedById.get(existingRef.id);
    matchedIds.add(target.id);
    let touched = false;

    // 1. Photo preservation: never overwrite a real remote photo with placeholder/empty
    if (!isRealRemoteImage(target.imagen) && isRealRemoteImage(incoming.imagen)) {
      target.imagen = incoming.imagen;
      touched = true;
      report.images_updated.push({ id: target.id, marca: target.marca, nombre: target.nombre });
    }

    // 2. Price increases & drops
    if (incoming.costo_base > 0) {
      const nextPricing = computePricing(incoming.costo_base, meta);
      const prevUsdt = Number(target.precio_usdt_efectivo) || 0;
      const prevCost = Number(target.costo_base) || 0;
      if (nextPricing.precio_usdt_efectivo !== prevUsdt || Math.abs(incoming.costo_base - prevCost) >= 0.01) {
        const delta = nextPricing.precio_usdt_efectivo - prevUsdt;
        target.previous_price = prevUsdt;
        target.price_delta = delta;
        target.previous_costo_base = prevCost;
        target.price_updated_at = nowIso;
        target.costo_base = incoming.costo_base;
        target.precio_usdt_efectivo = nextPricing.precio_usdt_efectivo;
        target.precio_euro_bcv = nextPricing.precio_euro_bcv;
        target.ahorro_usdt = nextPricing.ahorro_usdt;
        touched = true;
        report.price_changed.push({
          id: target.id,
          marca: target.marca,
          nombre: target.nombre,
          previous_price: prevUsdt,
          new_price: nextPricing.precio_usdt_efectivo,
          price_delta: delta,
        });
      }
    }

    // 3. Stock status & reactivations
    const wasOut = target.in_stock === false;
    const isNowIn = incoming.in_stock !== false && (incoming.costo_base > 0 || Number(target.precio_usdt_efectivo) > 0);
    if (wasOut && isNowIn) {
      target.in_stock = true;
      target.stock_status = 'in_stock';
      target.stock_updated_at = nowIso;
      touched = true;
      report.reactivated.push({ id: target.id, marca: target.marca, nombre: target.nombre });
    } else if (!isNowIn && !wasOut) {
      target.in_stock = false;
      target.stock_status = 'out_of_stock';
      target.ultimas_unidades = false;
      target.stock_updated_at = nowIso;
      touched = true;
      report.out_of_stock.push({ id: target.id, marca: target.marca, nombre: target.nombre });
    } else if (target.in_stock === undefined) {
      target.in_stock = isNowIn;
      target.stock_status = isNowIn ? 'in_stock' : 'out_of_stock';
    }

    if (!touched) report.unchanged += 1;
  }

  // 4. Historical items missing from valid Rotmi listing -> in_stock: false, NEVER deleted
  for (const target of mergedProducts) {
    if (matchedIds.has(target.id)) continue;
    if (target.in_stock !== false) {
      target.in_stock = false;
      target.stock_status = 'missing_from_source';
      target.ultimas_unidades = false;
      target.stock_updated_at = nowIso;
      report.missing_from_source.push({ id: target.id, marca: target.marca, nombre: target.nombre });
    }
  }

  const changedCount =
    report.added.length +
    report.price_changed.length +
    report.out_of_stock.length +
    report.missing_from_source.length +
    report.reactivated.length +
    report.images_updated.length;

  report.active_after = mergedProducts.filter((p) => p.in_stock !== false).length;
  report.total_after = mergedProducts.length;
  report.has_changes = changedCount > 0;

  if (report.has_changes) {
    meta.actualizado_en = nowIso;
    meta.total_productos = mergedProducts.length;
    meta.productos_en_stock = report.active_after;
  }

  return {
    catalog: {
      ...existingCatalog,
      meta,
      productos: mergedProducts,
    },
    report,
  };
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Timeout después de ${timeoutMs}ms`)), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'NocturneParfumCatalogSync/1.0 (+https://github.com/rivaaas03/nocturne-parfum)',
        Accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      throw new SyncGuardrailError(`HTTP ${res.status} al consultar ${url}`, 'HTTP_ERROR');
    }
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    return { contentType, text };
  } finally {
    clearTimeout(timer);
  }
}

async function renderWithPlaywrightFallback(url, timeoutMs) {
  let pw;
  try {
    pw = await import('playwright');
  } catch {
    try {
      pw = await import('@playwright/test');
    } catch {
      return [];
    }
  }
  const chromium = pw?.chromium;
  if (!chromium) return [];

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    await page.waitForTimeout(1500);
    const html = await page.content();
    return extractProductsFromHtml(html);
  } finally {
    await browser.close();
  }
}

async function loadScrapedItems(url, timeoutMs) {
  const fixturePath = process.env.ROTMI_FIXTURE_FILE;
  if (fixturePath) {
    const raw = await fs.readFile(fixturePath, 'utf8');
    if (fixturePath.endsWith('.json')) {
      return extractProductsFromJson(JSON.parse(raw));
    }
    return extractProductsFromHtml(raw);
  }

  const { contentType, text } = await fetchWithTimeout(url, timeoutMs);
  if (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
    const parsed = JSON.parse(text);
    return extractProductsFromJson(parsed);
  }

  const htmlItems = extractProductsFromHtml(text);
  if (htmlItems.length > 0) return htmlItems;

  if (process.env.PLAYWRIGHT_FALLBACK !== '0') {
    return await renderWithPlaywrightFallback(url, timeoutMs);
  }
  return [];
}

async function main() {
  const catalogPath = path.resolve(process.cwd(), process.env.CATALOG_PATH || 'public/catalog.json');
  const rawCatalog = await fs.readFile(catalogPath, 'utf8');
  const existingCatalog = JSON.parse(rawCatalog);

  const rotmiUrl = process.env.ROTMI_URL || existingCatalog?.meta?.fuente || DEFAULT_ROTMI_URL;
  const timeoutMs = Number(process.env.ROTMI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  const minCoverage = Number(process.env.MIN_COVERAGE_RATIO) || DEFAULT_MIN_COVERAGE;
  const dryRun = process.env.DRY_RUN === '1';

  const scrapedItems = await loadScrapedItems(rotmiUrl, timeoutMs);
  const { catalog, report } = mergeCatalog(existingCatalog, scrapedItems, { minCoverage });

  if (process.env.SYNC_REPORT_PATH) {
    const reportPath = path.resolve(process.cwd(), process.env.SYNC_REPORT_PATH);
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  if (report.has_changes && !dryRun) {
    await fs.writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  }

  console.log(JSON.stringify({ dryRun, catalogPath, rotmiUrl, ...report }, null, 2));
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error(`[sync-catalog] ABORTADO (${err?.code || 'ERROR'}): ${err?.message || err}`);
    process.exitCode = 1;
  });
}
