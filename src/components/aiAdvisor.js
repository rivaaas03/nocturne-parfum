/**
 * NOCTURNE PARFUM — Floating AI Advisor Chat Component
 * Connects to /api/recommend.js when deployed on Vercel,
 * with a smart local catalog scoring fallback for static previews.
 */

import { escapeHtml, formatUsd, resolvePricing, bindImageFallbacks } from '../utils.js';

function localRecommend(query, products) {
  const q = query.toLowerCase();
  const wantsBudget = q.match(/(\d{2,3})/);
  const maxPrice = wantsBudget ? Number(wantsBudget[1]) : null;

  const keywords = [
    { terms: ['dulce', 'vainilla', 'café', 'cafe', 'caramelo', 'gourmand', 'khamrah', 'cacao'], family: 'Dulces/Gourmand' },
    { terms: ['fresco', 'calor', 'cítrico', 'citrico', 'marino', 'oficina', 'diario', 'limpio', 'aqua'], family: 'Frescos/Cítricos' },
    { terms: ['oud', 'madera', 'amaderado', 'resina', 'cedro', 'elegante'], family: 'Amaderados' },
    { terms: ['cuero', 'humo', 'ahumado', 'incienso', 'oscuro', 'tabaco'], family: 'Cuero/Humo' },
    { terms: ['especia', 'canela', 'azafrán', 'azafran', 'pimienta', 'picante'], family: 'Especiados' },
  ];

  const matchedFamilies = keywords
    .filter((k) => k.terms.some((t) => q.includes(t)))
    .map((k) => k.family);

  const scored = products
    .map((p) => {
      let score = 0;
      const haystack = `${p.nombre} ${p.marca} ${p.familia} ${p.genero} ${(p.notas_resumen || []).join(' ')} ${(p.ocasiones || []).join(' ')} ${p.descripcion || ''}`.toLowerCase();

      q.split(/\s+/).forEach((word) => {
        if (word.length >= 3 && haystack.includes(word)) score += 3;
      });

      if (matchedFamilies.includes(p.familia)) score += 10;
      if (Array.isArray(p.familias_secundarias) && p.familias_secundarias.some((f) => matchedFamilies.includes(f))) {
        score += 5;
      }

      if (q.includes('noche') && p.ocasiones?.includes('noche')) score += 6;
      if (q.includes('cita') && p.ocasiones?.includes('cita')) score += 6;
      if (q.includes('proyecc') || q.includes('fuerte') || q.includes('dura')) score += (p.proyeccion || 8) * 0.7;
      if (q.includes('dama') || q.includes('mujer') || q.includes('femenin')) score += p.genero === 'Femenino' ? 8 : p.genero === 'Unisex' ? 3 : -4;
      if (q.includes('hombre') || q.includes('caballero') || q.includes('masculin')) score += p.genero === 'Masculino' ? 8 : p.genero === 'Unisex' ? 3 : -4;

      if (maxPrice !== null) {
        score += p.precio_usdt_efectivo <= maxPrice ? 12 : -15;
      }

      if (p.destacado) score += 1.5;
      return { p, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.p);

  const intro = matchedFamilies.length
    ? `Para tu búsqueda en clave ${matchedFamilies.join(' / ')}${maxPrice ? ` (presupuesto máx. $${maxPrice} USDT)` : ''}, estas son mis tres curadurías inmediatas:`
    : maxPrice
      ? `Dentro de un rango cercano a $${maxPrice} USDT, te recomiendo comenzar por estas referencias:`
      : 'Basándome en estela, fijación y disponibilidad actual, seleccioné estas tres opciones de la casa:';

  return { reply: intro, recommendations: scored };
}

export function initAiAdvisor(elements, getCatalog, onInspectProduct) {
  const {
    panel,
    messagesEl,
    form,
    input,
    promptChips,
    promptsEl,
    contextBarEl,
    contextCheckboxEl,
    contextLabelEl,
    removeContextBtn,
  } = elements;
  if (!panel || !messagesEl || !form || !input) {
    return { setContextProduct() {}, clearContextProduct() {}, getContextState: () => null };
  }

  let contextProduct = null;

  function syncContextBar() {
    if (!contextBarEl) return;
    if (!contextProduct) {
      contextBarEl.hidden = true;
      if (contextCheckboxEl) contextCheckboxEl.checked = false;
      if (promptsEl) promptsEl.hidden = false;
      return;
    }
    if (contextLabelEl) {
      contextLabelEl.textContent = `Incluir contexto de ${contextProduct.nombre}`;
    }
    if (removeContextBtn) {
      removeContextBtn.setAttribute('aria-label', `Quitar contexto de ${contextProduct.nombre}`);
    }
    contextBarEl.hidden = false;
    // Never show pre-made prompt chips when opening from a product detail modal
    if (promptsEl) promptsEl.hidden = true;
  }

  function setContextProduct(product) {
    contextProduct = product || null;
    if (contextCheckboxEl) {
      // Unchecked by default — user explicitly opts in
      contextCheckboxEl.checked = false;
    }
    syncContextBar();
  }

  function clearContextProduct() {
    contextProduct = null;
    if (contextCheckboxEl) {
      contextCheckboxEl.checked = false;
    }
    syncContextBar();
  }

  function appendMessage(role, text, recs = [], contextMeta = '') {
    const bubble = document.createElement('div');
    bubble.className = `ai-msg ${role}`;
    bubble.innerHTML = `<p>${escapeHtml(text)}</p>`;

    if (contextMeta) {
      const tag = document.createElement('small');
      tag.className = 'ai-msg-context';
      tag.textContent = contextMeta;
      bubble.appendChild(tag);
    }

    if (Array.isArray(recs) && recs.length > 0) {
      const list = document.createElement('div');
      list.className = 'ai-rec-list';
      recs.forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ai-rec-item';
        const price = resolvePricing(p);
        btn.innerHTML = `
          <div class="ai-rec-thumb">
            <img src="${escapeHtml(p.imagen || '')}" alt="${escapeHtml(p.nombre)}" loading="lazy" />
          </div>
          <div>
            <strong>${escapeHtml(p.marca)} · ${escapeHtml(p.nombre)}</strong>
            <small>${escapeHtml((p.notas_resumen || []).slice(0, 2).join(', ') || p.familia)}</small>
          </div>
          <span class="ai-rec-price tabular">${formatUsd(price.precio_usdt_efectivo)}</span>
        `;
        btn.addEventListener('click', () => onInspectProduct(p));
        list.appendChild(btn);
      });
      bubble.appendChild(list);
      bindImageFallbacks(list);
    }

    messagesEl.appendChild(bubble);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return bubble;
  }

  // Initial editorial greeting (never sends any user query automatically)
  appendMessage(
    'bot',
    'Bienvenido a Nocturne Parfum. Escribe qué notas, ocasión o presupuesto buscas y consultaré el catálogo para sugerirte las mejores piezas.'
  );

  async function askAdvisor(question) {
    const trimmed = question.trim();
    if (!trimmed) return;

    const useContext = Boolean(contextProduct && contextCheckboxEl?.checked);
    const contextSnapshot = useContext ? contextProduct : null;
    const apiQuery = contextSnapshot
      ? `${trimmed} [Contexto opcional del usuario: ${contextSnapshot.marca} — ${contextSnapshot.nombre}, familia ${contextSnapshot.familia}, notas: ${(contextSnapshot.notas_resumen || []).join(', ')}, precio $${contextSnapshot.precio_usdt_efectivo} USDT]`
      : trimmed;

    appendMessage(
      'user',
      trimmed,
      [],
      contextSnapshot ? `Con contexto: ${contextSnapshot.nombre}` : ''
    );
    input.value = '';
    const loadingBubble = appendMessage('bot', 'Consultando el archivo olfativo…');

    const catalog = getCatalog();
    try {
      const response = await fetch('/api/recommend.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: apiQuery,
          catalog: catalog.map((p) => ({
            id: p.id,
            marca: p.marca,
            nombre: p.nombre,
            familia: p.familia,
            genero: p.genero,
            notas_resumen: p.notas_resumen,
            ocasiones: p.ocasiones,
            proyeccion: p.proyeccion,
            precio_usdt_efectivo: p.precio_usdt_efectivo,
            precio_euro_bcv: p.precio_euro_bcv,
          })),
        }),
      });

      if (!response.ok) throw new Error('Static preview fallback');
      const data = await response.json();
      loadingBubble.remove();

      const ids = Array.isArray(data.ids) ? data.ids : [];
      const recs = ids
        .map((id) => catalog.find((p) => p.id === id))
        .filter(Boolean)
        .slice(0, 3);

      appendMessage(
        'bot',
        data.reply || 'Aquí tienes mis recomendaciones del catálogo actual:',
        recs.length ? recs : localRecommend(apiQuery, catalog).recommendations
      );
    } catch {
      loadingBubble.remove();
      const fallback = localRecommend(apiQuery, catalog);
      appendMessage('bot', fallback.reply, fallback.recommendations);
    }
  }

  removeContextBtn?.addEventListener('click', () => {
    clearContextProduct();
    input.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    askAdvisor(input.value);
  });

  (promptChips || []).forEach((chip) => {
    chip.addEventListener('click', () => {
      askAdvisor(chip.dataset.prompt || chip.textContent || '');
    });
  });

  return {
    setContextProduct,
    clearContextProduct,
    getContextState: () =>
      contextProduct
        ? { id: contextProduct.id, nombre: contextProduct.nombre, enabled: Boolean(contextCheckboxEl?.checked) }
        : null,
  };
}
