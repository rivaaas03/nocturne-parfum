/**
 * NOCTURNE PARFUM — Serverless AI Advisor Endpoint (/api/recommend.js)
 * Compatible with Vercel Serverless Functions.
 */

import fs from 'node:fs';
import path from 'node:path';

function loadCatalogFallback() {
  try {
    const filePath = path.join(process.cwd(), 'public', 'catalog.json');
    const raw = fs.readFileSync(filePath, 'utf-8');
    const data = JSON.parse(raw);
    return Array.isArray(data.productos) ? data.productos : [];
  } catch {
    return [];
  }
}

function isBodyMistOrSpray(p) {
  const txt = `${p.nombre || ''} ${p.tipo || ''} ${p.categoria || ''}`.toLowerCase();
  return /\b(body\s*mist|body\s*spray|hair\s*mist|bruma|splash)\b/.test(txt);
}

function extractMaxPrice(query) {
  const q = String(query || '').toLowerCase();
  const match = q.match(
    /(?:menos de|hasta|max(?:imo)?|tope|presupuesto(?:\s+de)?|usdt|usd|\$)\s*(\d{2,4})|(\d{2,4})\s*(?:usdt|usd|\$)/i
  );
  const raw = match?.[1] || match?.[2];
  return raw ? Number(raw) : null;
}

function detectFamilies(q) {
  const familyRules = [
    { terms: ['dulce', 'vainilla', 'café', 'cafe', 'caramelo', 'gourmand', 'khamrah', 'cacao', 'miel'], family: 'Dulces/Gourmand' },
    { terms: ['fresco', 'calor', 'cítrico', 'citrico', 'marino', 'oficina', 'diario', 'limpio', 'aqua', 'bergamota'], family: 'Frescos/Cítricos' },
    { terms: ['oud', 'madera', 'amaderado', 'resina', 'cedro', 'sándalo', 'sandalo'], family: 'Amaderados' },
    { terms: ['cuero', 'humo', 'ahumado', 'incienso', 'oscuro', 'tabaco', 'noche'], family: 'Cuero/Humo' },
    { terms: ['especia', 'canela', 'azafrán', 'azafran', 'pimienta', 'picante', 'cardamomo'], family: 'Especiados' },
  ];

  return familyRules
    .filter((r) => r.terms.some((t) => q.includes(t)))
    .map((r) => r.family);
}

function deterministicRecommend(query, catalog) {
  const q = String(query || '').toLowerCase();
  const maxPrice = extractMaxPrice(q);
  const matchedFamilies = detectFamilies(q);
  const wantsStrongOrDark = /(oud|cuero|humo|tabaco|incienso|proyecci[oó]n|potente|intenso|noche)/.test(q);
  const wantsMist = /(mist|bruma|splash|spray)/.test(q);

  const stopWords = new Set([
    'para', 'con', 'sin', 'que', 'una', 'uno', 'unos', 'unas',
    'por', 'del', 'las', 'los', 'muy', 'algo', 'quiero', 'perfume', 'fragancia', 'gran',
  ]);

  const tokens = q
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  let pool = catalog;

  if (wantsStrongOrDark && !wantsMist) {
    const noMists = pool.filter((p) => !isBodyMistOrSpray(p));
    if (noMists.length >= 3) pool = noMists;
  }

  if (maxPrice !== null) {
    const withinBudget = pool.filter((p) => {
      const price = Number(p.precio_usdt_efectivo);
      return Number.isFinite(price) && price <= maxPrice;
    });
    if (withinBudget.length >= 3) pool = withinBudget;
  }

  const scored = pool
    .map((p) => {
      let score = p.destacado ? 2 : 0;
      const hay = `${p.nombre || ''} ${p.marca || ''} ${p.familia || ''} ${p.genero || ''} ${(p.notas_resumen || []).join(' ')} ${(p.ocasiones || []).join(' ')}`.toLowerCase();

      for (const w of tokens) {
        if (hay.includes(w)) score += 4;
      }

      if (matchedFamilies.includes(p.familia)) score += 10;
      if (wantsStrongOrDark && isBodyMistOrSpray(p)) score -= 50;

      if (q.includes('noche') && Array.isArray(p.ocasiones) && p.ocasiones.includes('noche')) score += 6;
      if (q.includes('cita') && Array.isArray(p.ocasiones) && p.ocasiones.includes('cita')) score += 6;
      if ((q.includes('oficina') || q.includes('diario') || q.includes('calor')) && Array.isArray(p.ocasiones) && p.ocasiones.includes('dia')) score += 6;

      if (q.includes('mujer') || q.includes('femenino')) {
        if (/femenino|mujer/i.test(p.genero || '')) score += 6;
        if (/masculino|hombre/i.test(p.genero || '')) score -= 8;
      }
      if (q.includes('hombre') || q.includes('masculino')) {
        if (/masculino|hombre/i.test(p.genero || '')) score += 6;
        if (/femenino|mujer/i.test(p.genero || '')) score -= 8;
      }

      if (maxPrice !== null) {
        const price = Number(p.precio_usdt_efectivo);
        score += Number.isFinite(price) && price <= maxPrice ? 15 : -30;
      }

      score += (Number(p.proyeccion) || 8) * 0.4;
      return { id: String(p.id), score };
    })
    .sort((a, b) => b.score - a.score);

  const ids = scored.slice(0, 3).map((x) => x.id);

  const reply = matchedFamilies.length
    ? `Para un perfil ${matchedFamilies.join(' / ')}${maxPrice ? ` hasta $${maxPrice} USDT` : ''}, estas tres opciones de Nocturne Parfum encajan mejor con lo que buscas:`
    : `Según notas, ocasión y rendimiento${maxPrice ? ` hasta $${maxPrice} USDT` : ''}, estas son mis tres recomendaciones de la curaduría actual:`;

  return { reply, ids };
}

function sanitizeIds(rawIds, catalog, fallbackIds) {
  const validSet = new Set(catalog.map((p) => String(p.id)));
  const cleaned = [];

  if (Array.isArray(rawIds)) {
    for (const id of rawIds) {
      const key = String(id || '').trim();
      if (validSet.has(key) && !cleaned.includes(key)) {
        cleaned.push(key);
      }
      if (cleaned.length === 3) break;
    }
  }

  for (const id of fallbackIds) {
    if (cleaned.length === 3) break;
    if (validSet.has(id) && !cleaned.includes(id)) {
      cleaned.push(id);
    }
  }

  return cleaned;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const query = String(body.query || '').trim();
    if (!query) {
      return res.status(400).json({ error: 'Missing query' });
    }

    const catalog =
      Array.isArray(body.catalog) && body.catalog.length > 0
        ? body.catalog
        : loadCatalogFallback();

    if (catalog.length === 0) {
      return res.status(200).json({
        reply: 'El catálogo está actualizándose. Escríbenos por WhatsApp (+58 424-4940653) para asesorarte al instante.',
        ids: [],
      });
    }

    const fallback = deterministicRecommend(query, catalog);

    if (!process.env.GEMINI_API_KEY) {
      console.warn('GEMINI_API_KEY no está definida en el entorno; usando fallback.');
      return res.status(200).json(fallback);
    }

    const compact = catalog
      .filter((p) => !isBodyMistOrSpray(p) || /(mist|bruma|splash|spray)/i.test(query))
      .slice(0, 80)
      .map((p) => ({
        id: String(p.id),
        marca: p.marca,
        nombre: p.nombre,
        familia: p.familia,
        genero: p.genero,
        ocasiones: p.ocasiones,
        proyeccion: p.proyeccion,
        notas: p.notas_resumen,
        precio_usdt: p.precio_usdt_efectivo,
        precio_bcv: p.precio_euro_bcv,
      }));

    const prompt = `Eres el Asesor Olfativo de NOCTURNE PARFUM, una boutique editorial de perfumería árabe y de autor.
Analiza la consulta del cliente (ocasión, clima, notas, género y presupuesto) y recomienda EXACTAMENTE 3 perfumes que existan en el catálogo JSON.
No inventes IDs ni perfumes fuera del catálogo. No recomiendes body mists si piden gran proyección, oud o cuero.
Responde en español elegante, claro y conciso (máximo 2 oraciones) explicando por qué encajan.
Devuelve SOLO JSON válido con este formato exacto: {"reply":"...","ids":["id1","id2","id3"]}.

Consulta del cliente: "${query}"
Catálogo: ${JSON.stringify(compact)}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
    let lastError = null;

    for (const model of models) {
      try {
        const apiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.25,
              },
            }),
          }
        );

        if (!apiRes.ok) {
          const errText = await apiRes.text();
          lastError = `${model} (${apiRes.status}): ${errText.slice(0, 180)}`;
          console.error('Gemini API error:', lastError);
          continue;
        }

        const data = await apiRes.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(text);

        if (parsed?.reply && Array.isArray(parsed?.ids)) {
          return res.status(200).json({
            reply: String(parsed.reply).trim(),
            ids: sanitizeIds(parsed.ids, catalog, fallback.ids),
          });
        }
      } catch (err) {
        lastError = `${model} exception: ${err.message}`;
        console.error('Gemini exception:', lastError);
      }
    }

    if (lastError) {
      console.error('Todos los modelos fallaron. Último error:', lastError);
    }

    return res.status(200).json(fallback);
  } catch (err) {
    console.error('Error en /api/recommend.js:', err);
    return res.status(500).json({ error: 'Internal advisor error' });
  }
}
