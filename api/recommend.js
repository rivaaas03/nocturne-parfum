/**
 * NOCTURNE PARFUM — Serverless AI Advisor Endpoint (/api/recommend.js)
 * Compatible with Vercel Serverless Functions.
 *
 * Uses GEMINI_API_KEY (or OPENAI_API_KEY) if configured to generate
 * tailored editorial recommendations strictly from public/catalog.json.
 * Falls back cleanly to deterministic scoring if no API key is present.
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

function deterministicRecommend(query, catalog) {
  const q = String(query || '').toLowerCase();
  const numMatch = q.match(/(\d{2,3})/);
  const maxPrice = numMatch ? Number(numMatch[1]) : null;

  const familyRules = [
    { terms: ['dulce', 'vainilla', 'café', 'cafe', 'caramelo', 'gourmand', 'khamrah', 'cacao'], family: 'Dulces/Gourmand' },
    { terms: ['fresco', 'calor', 'cítrico', 'citrico', 'marino', 'oficina', 'diario', 'limpio', 'aqua'], family: 'Frescos/Cítricos' },
    { terms: ['oud', 'madera', 'amaderado', 'resina', 'cedro', 'elegante'], family: 'Amaderados' },
    { terms: ['cuero', 'humo', 'ahumado', 'incienso', 'oscuro', 'tabaco'], family: 'Cuero/Humo' },
    { terms: ['especia', 'canela', 'azafrán', 'azafran', 'pimienta', 'picante'], family: 'Especiados' },
  ];

  const matched = familyRules
    .filter((r) => r.terms.some((t) => q.includes(t)))
    .map((r) => r.family);

  const ranked = catalog
    .map((p) => {
      let score = p.destacado ? 2 : 0;
      const hay = `${p.nombre} ${p.marca} ${p.familia} ${p.genero} ${(p.notas_resumen || []).join(' ')} ${(p.ocasiones || []).join(' ')}`.toLowerCase();
      q.split(/\s+/).forEach((w) => {
        if (w.length >= 3 && hay.includes(w)) score += 3;
      });
      if (matched.includes(p.familia)) score += 10;
      if (q.includes('noche') && p.ocasiones?.includes('noche')) score += 6;
      if (q.includes('cita') && p.ocasiones?.includes('cita')) score += 6;
      if (maxPrice !== null) score += Number(p.precio_usdt_efectivo) <= maxPrice ? 12 : -15;
      score += (Number(p.proyeccion) || 8) * 0.4;
      return { id: p.id, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.id);

  const reply = matched.length
    ? `Para tu perfil ${matched.join(' / ')}${maxPrice ? ` dentro de $${maxPrice} USDT` : ''}, seleccioné estas tres fragancias destacadas de Nocturne Parfum:`
    : 'Según disponibilidad, proyección y carácter olfativo, estas son mis tres recomendaciones de la curaduría actual:';

  return { reply, ids: ranked };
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

    // Optional Gemini API integration when GEMINI_API_KEY is configured in Vercel
    if (process.env.GEMINI_API_KEY) {
      const compact = catalog.slice(0, 60).map((p) => ({
        id: p.id,
        marca: p.marca,
        nombre: p.nombre,
        familia: p.familia,
        genero: p.genero,
        notas: p.notas_resumen,
        precio_usdt: p.precio_usdt_efectivo,
        precio_bcv: p.precio_euro_bcv,
      }));

      const prompt = `Eres el Asesor Olfativo de NOCTURNE PARFUM, una boutique editorial de perfumería árabe.
Responde en español elegante y conciso (máximo 2 oraciones) recomendando EXACTAMENTE 3 perfumes del catálogo JSON.
Devuelve SOLO JSON válido con formato: {"reply":"...","ids":["id1","id2","id3"]}.
Consulta del cliente: "${query}"
Catálogo: ${JSON.stringify(compact)}`;

      const apiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
          }),
        }
      );

      if (apiRes.ok) {
        const data = await apiRes.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(text);
        if (parsed?.reply && Array.isArray(parsed?.ids)) {
          return res.status(200).json({
            reply: parsed.reply,
            ids: parsed.ids.slice(0, 3),
          });
        }
      }
    }

    return res.status(200).json(deterministicRecommend(query, catalog));
  } catch (err) {
    console.error('Error en /api/recommend.js:', err);
    return res.status(500).json({ error: 'Internal advisor error' });
  }
}
