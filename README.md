# NOCTURNE PARFUM

Tienda editorial de perfumería árabe y de autor (estética *Dark Industrial*, inspirada en casas de nicho como Byredo y Le Labo), con motor de precios en doble referencia (`USDT/Efectivo` vs. `Ref. Euro BCV`), Match Olfativo interactivo, Asesor IA conectado al catálogo y checkout directo por WhatsApp (`+584244940653`).

## Estructura

```text
nocturne-parfum/
├── index.html                        # Landing + catálogo editorial
├── styles/
│   ├── tokens.css                    # Paleta #09090B / #111114 / #27272A / #D4AF37 / #34D399
│   ├── base.css                      # Tipografía Cormorant Garamond + Plus Jakarta Sans + grain
│   └── components.css                # Navbar, Hero, Sticky Filters, Cards, Quiz, Modal, Drawer, IA
├── src/
│   ├── app.js                        # Orquestador principal y carga con skeletons
│   ├── utils.js                      # Formato tabular, localStorage y builder de WhatsApp
│   └── components/
│       ├── quickView.js              # Vista rápida con pirámide olfativa y selector USDT vs BCV
│       ├── bagDrawer.js              # Bolsa lateral con barra de ahorro y factor de reposición
│       ├── quiz.js                   # Match Olfativo de 3 pasos → Top 3 instantáneo
│       └── aiAdvisor.js              # Chat flotante conectado a /api/recommend.js + fallback local
├── api/
│   └── recommend.js                  # Función serverless Vercel (compatible con GEMINI_API_KEY)
├── public/
│   └── catalog.json                  # Catálogo curado de preview (actualizado por sync_catalog.py)
├── assets/                           # Fotografía editorial oscura local
├── sync_catalog.py                   # Scraper Python + Playwright para https://rotmi-parfum.com/
├── requirements.txt                  # Dependencias Python
├── vercel.json                       # Headers de caché y rutas limpias
└── .github/workflows/sync_catalog.yml # Sincronización automática cada 12 horas
```

## Fórmula de precios (`sync_catalog.py`)

```python
MARGEN_GANANCIA = 1.25
TASA_USDT = 1100
TASA_EURO_BCV = 1015.76
FACTOR_REPOSICION = TASA_USDT / TASA_EURO_BCV

precio_usdt_efectivo = round(costo_base * MARGEN_GANANCIA)
precio_euro_bcv = round(costo_base * MARGEN_GANANCIA * FACTOR_REPOSICION)
```

## Uso rápido

### 1. Previsualizar localmente
```bash
python3 -m http.server 4173
```

### 2. Sincronizar con Rotmi Parfum
```bash
pip install -r requirements.txt
playwright install chromium
python3 sync_catalog.py --only-arabic
```

> Puedes ajustar `MARGEN_GANANCIA`, `TASA_USDT` y `TASA_EURO_BCV` como **GitHub Actions Variables** sin tocar el código, y añadir `GEMINI_API_KEY` en Vercel para activar respuestas generativas en `/api/recommend.js`.
