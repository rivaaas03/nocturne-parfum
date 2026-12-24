/**
 * NOCTURNE PARFUM — Interactive 3-Step Olfactory Quiz / Match Olfativo
 * Computes a ranked Top 3 instantly from the loaded catalog.
 */

import { escapeHtml, formatUsd, resolvePricing, bindImageFallbacks } from '../utils.js';

const QUIZ_STEPS = [
  {
    key: 'occasion',
    question: '¿Para qué momento buscas tu próxima firma?',
    options: [
      { value: 'noche', title: 'Noche & Madrugada', sub: 'Estela densa, magnética e inolvidable' },
      { value: 'cita', title: 'Citas & Cercanía', sub: 'Calidez envolvente que invita a acercarse' },
      { value: 'oficina', title: 'Oficina & Firma Diaria', sub: 'Elegancia limpia, tensa y profesional' },
      { value: 'calor', title: 'Clima Cálido & Día', sub: 'Frescura luminosa de alta duración' },
    ],
  },
  {
    key: 'family',
    question: '¿Qué vibra o familia olfativa te representa mejor?',
    options: [
      { value: 'Dulces/Gourmand', title: 'Dulce & Gourmand', sub: 'Vainilla, café, praliné, especias tibias' },
      { value: 'Amaderados', title: 'Amaderado & Oud', sub: 'Resinas nobles, azafrán y profundidad' },
      { value: 'Frescos/Cítricos', title: 'Fresco & Mineral', sub: 'Bergamota, brisa marina y almizcle limpio' },
      { value: 'Cuero/Humo', title: 'Cuero, Especias & Humo', sub: 'Incienso oscuro, abedul y carácter seco' },
    ],
  },
  {
    key: 'budget',
    question: '¿Cuál es tu presupuesto estimado en USDT / Efectivo?',
    options: [
      { value: 'low', title: 'Hasta $38', sub: 'Hallazgos de autor de alto impacto' },
      { value: 'mid', title: '$39 – $55', sub: 'El equilibrio ideal en perfumería árabe' },
      { value: 'high', title: '$56 o más', sub: 'Extraits y colecciones reservadas' },
      { value: 'any', title: 'Sin límite', sub: 'Muéstrame el Top 3 sin restricción' },
    ],
  },
];

export function initOlfactoryQuiz(panelEl, getCatalog, onInspectProduct) {
  if (!panelEl) return;

  const state = {
    step: 0,
    answers: {
      occasion: null,
      family: null,
      budget: null,
    },
  };

  function scoreProducts() {
    const products = getCatalog();
    const { occasion, family, budget } = state.answers;

    const scored = products
      .map((p) => {
        let score = 48;

        // Occasion match
        if (occasion && Array.isArray(p.ocasiones) && p.ocasiones.includes(occasion)) {
          score += 22;
        }

        // Family match (primary weighted higher than secondary)
        if (family) {
          if (p.familia === family) score += 28;
          else if (family === 'Cuero/Humo' && p.familia === 'Especiados') score += 18;
          else if (Array.isArray(p.familias_secundarias) && p.familias_secundarias.includes(family)) score += 14;
        }

        // Budget match
        const price = Number(p.precio_usdt_efectivo) || 0;
        if (budget === 'low' && price <= 38) score += 14;
        else if (budget === 'mid' && price >= 39 && price <= 55) score += 14;
        else if (budget === 'high' && price >= 56) score += 14;
        else if (budget === 'any') score += 8;
        else score -= 14;

        // Bonus for projection / curated flag
        score += Math.min(7, ((Number(p.proyeccion) || 8.5) - 8) * 3.5);
        if (p.destacado) score += 3;

        return { product: p, rawScore: score };
      })
      .sort((a, b) => b.rawScore - a.rawScore || (b.product.proyeccion || 0) - (a.product.proyeccion || 0))
      .slice(0, 3);

    return scored.map((item, idx) => {
      const ceiling = idx === 0 ? 98 : idx === 1 ? 94 : 89;
      const computed = Math.round(Math.min(ceiling, Math.max(72, item.rawScore * 0.88 - idx * 3)));
      return { product: item.product, match: computed };
    });
  }

  function render() {
    if (state.step < QUIZ_STEPS.length) {
      const current = QUIZ_STEPS[state.step];
      const progressPct = Math.round(((state.step + 1) / QUIZ_STEPS.length) * 100);
      const chosen = state.answers[current.key];

      panelEl.innerHTML = `
        <div class="quiz-progress-head">
          <span>Paso 0${state.step + 1} de 0${QUIZ_STEPS.length}</span>
          <span class="tabular">${progressPct}%</span>
        </div>
        <div class="quiz-progress-track">
          <div class="quiz-progress-fill" style="width:${progressPct}%"></div>
        </div>
        <h3 class="quiz-question">${current.question}</h3>
        <div class="quiz-options">
          ${current.options
            .map(
              (opt) => `
            <button
              type="button"
              class="quiz-option ${chosen === opt.value ? 'is-selected' : ''}"
              data-value="${escapeHtml(opt.value)}"
            >
              <span class="quiz-option-title">${escapeHtml(opt.title)}</span>
              <span class="quiz-option-sub">${escapeHtml(opt.sub)}</span>
            </button>
          `
            )
            .join('')}
        </div>
        <div class="quiz-actions">
          <button type="button" class="btn btn-ghost" id="quizBackBtn" ${state.step === 0 ? 'disabled style="opacity:0.35;cursor:default;"' : ''}>
            ← Anterior
          </button>
          <button type="button" class="btn btn-primary" id="quizNextBtn" ${!chosen ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}>
            ${state.step === QUIZ_STEPS.length - 1 ? 'Ver mi Top 3' : 'Siguiente →'}
          </button>
        </div>
      `;

      panelEl.querySelectorAll('.quiz-option').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.answers[current.key] = btn.dataset.value;
          // Smooth auto-advance after brief visual confirmation on steps 1–2
          render();
          if (state.step < QUIZ_STEPS.length - 1) {
            setTimeout(() => {
              if (state.answers[current.key] === btn.dataset.value && state.step < QUIZ_STEPS.length - 1) {
                state.step += 1;
                render();
              }
            }, 260);
          }
        });
      });

      const backBtn = panelEl.querySelector('#quizBackBtn');
      if (backBtn && state.step > 0) {
        backBtn.addEventListener('click', () => {
          state.step -= 1;
          render();
        });
      }

      const nextBtn = panelEl.querySelector('#quizNextBtn');
      if (nextBtn && chosen) {
        nextBtn.addEventListener('click', () => {
          state.step += 1;
          render();
        });
      }
      return;
    }

    // Results view
    const top3 = scoreProducts();
    panelEl.innerHTML = `
      <div class="quiz-progress-head">
        <span style="color:var(--gold);">Resultado Personalizado</span>
        <span>Top 3 Match</span>
      </div>
      <div class="quiz-progress-track">
        <div class="quiz-progress-fill" style="width:100%"></div>
      </div>
      <h3 class="quiz-question" style="margin-bottom:1.15rem;">Tu selección editorial</h3>
      <div class="quiz-results-grid">
        ${top3
          .map(({ product, match }) => {
            const price = resolvePricing(product);
            return `
          <article class="match-card" data-match-id="${escapeHtml(product.id)}" tabindex="0" role="button" aria-label="Ver detalle de ${escapeHtml(product.nombre)}">
            <div class="match-card-img">
              <img
                src="${escapeHtml(product.imagen || '')}"
                alt="${escapeHtml(product.nombre)}"
                loading="lazy"
              />
              <span class="match-score tabular">${match}% MATCH</span>
            </div>
            <div class="match-card-info">
              <span class="match-card-brand">${escapeHtml(product.marca)}</span>
              <strong class="match-card-name">${escapeHtml(product.nombre)}</strong>
              <span class="match-card-price tabular">${formatUsd(price.precio_usdt_efectivo)} USDT · <span style="font-family:var(--font-editorial);font-style:italic;color:var(--ink-on-light-dim);font-size:0.8rem;">Tasa BCV Euro ${formatUsd(price.precio_euro_bcv)}</span></span>
            </div>
          </article>
        `;
          })
          .join('')}
      </div>
      <div class="quiz-actions">
        <button type="button" class="btn btn-outline" id="quizRestartBtn">Repetir test</button>
        <span style="font-size:0.74rem; color:var(--text-muted);">Haz clic en cualquier frasco para ver notas y precios.</span>
      </div>
    `;

    bindImageFallbacks(panelEl);

    panelEl.querySelectorAll('.match-card').forEach((card) => {
      const open = () => {
        const found = getCatalog().find((p) => p.id === card.dataset.matchId);
        if (found) onInspectProduct(found);
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    });

    const restartBtn = panelEl.querySelector('#quizRestartBtn');
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        state.step = 0;
        state.answers = { occasion: null, family: null, budget: null };
        render();
      });
    }
  }

  render();
}
