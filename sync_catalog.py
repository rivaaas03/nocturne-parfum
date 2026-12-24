#!/usr/bin/env python3
"""
NOCTURNE PARFUM — Motor de Sincronización de Catálogo y Precios
Fuente: https://rotmi-parfum.com/ (API en vivo + fallback DOM con Playwright)

Ejecución manual:
    python3 sync_catalog.py
    python3 sync_catalog.py --only-arabic
    python3 sync_catalog.py --limit 60
"""

from __future__ import annotations

import argparse
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# =============================================================================
# CONFIGURACIÓN FINANCIERA (VARIABLES EDITABLES)
# =============================================================================
MARGEN_GANANCIA = float(os.getenv("MARGEN_GANANCIA", "1.25"))
TASA_USDT = float(os.getenv("TASA_USDT", "1100"))
TASA_EURO_BCV = float(os.getenv("TASA_EURO_BCV", "1015.76"))
FACTOR_REPOSICION = TASA_USDT / TASA_EURO_BCV

ROTMI_URL = "https://rotmi-parfum.com/"
ROTMI_API_URL = "https://api.rotmi-parfum.com/api/catalogo"
WHATSAPP_NOCTURNE = "584244940653"
OUTPUT_PATH = Path(__file__).resolve().parent / "public" / "catalog.json"

# Casas árabes principales para curaduría prioritaria
ARABIC_HOUSES = {
    "lattafa": "Lattafa",
    "armaf": "Armaf",
    "rasasi": "Rasasi",
    "al haramain": "Al Haramain",
    "afnan": "Afnan",
    "bharara": "Bharara",
    "fragrance world": "Fragrance World",
    "maison alhambra": "Maison Alhambra",
    "french avenue": "French Avenue",
    "orientica": "Orientica",
    "paris corner": "Paris Corner",
    "zimaya": "Zimaya",
    "rayhaan": "Rayhaan",
    "arabiyat": "Arabiyat",
    "dumont": "Dumont",
    "khadlaj": "Khadlaj",
    "swiss arabian": "Swiss Arabian",
    "ard al zaafaran": "Ard Al Zaafaran",
    "ahli": "Ahli",
}

KNOWN_DESIGNER_HOUSES = {
    "carolina herrera": "Carolina Herrera",
    "dior": "Dior",
    "paco rabanne": "Paco Rabanne",
    "yves saint laurent": "Yves Saint Laurent",
    "creed": "Creed",
    "jean paul gaultier": "Jean Paul Gaultier",
    "prada": "Prada",
    "valentino": "Valentino",
    "versace": "Versace",
    "xerjoff": "Xerjoff",
    "giorgio armani": "Giorgio Armani",
    "jo milano": "Jo Milano",
    "montblanc": "Montblanc",
    "mont blanc": "Montblanc",
    "azzaro": "Azzaro",
    "gucci": "Gucci",
    "lancome": "Lancôme",
    "parfums de marly": "Parfums de Marly",
}

FAMILY_FALLBACK_IMAGES = {
    "Amaderados": "assets/perfume-oud.jpg",
    "Dulces/Gourmand": "assets/perfume-gourmand.jpg",
    "Frescos/Cítricos": "assets/perfume-mineral.jpg",
    "Especiados": "assets/perfume-spiced.jpg",
    "Cuero/Humo": "assets/perfume-leather.jpg",
}


from decimal import Decimal, ROUND_HALF_UP


def _round_half_up(value: float) -> int:
    return int(Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def calcular_precios(costo_base: float) -> dict[str, int]:
    """Calcula precios redondeados al entero más cercano (half-up) con margen y factor de reposición."""
    precio_usdt_efectivo = _round_half_up(float(costo_base) * MARGEN_GANANCIA)
    precio_euro_bcv = _round_half_up(precio_usdt_efectivo * FACTOR_REPOSICION)
    ahorro_usdt = max(0, precio_euro_bcv - precio_usdt_efectivo)
    return {
        "precio_usdt_efectivo": precio_usdt_efectivo,
        "precio_euro_bcv": precio_euro_bcv,
        "ahorro_usdt": ahorro_usdt,
    }


def detectar_marca(nombre: str) -> tuple[str, bool]:
    low = nombre.lower()
    for key, display in ARABIC_HOUSES.items():
        if key in low:
            return display, True
    for key, display in KNOWN_DESIGNER_HOUSES.items():
        if key in low:
            return display, False
    # Fallback: primera palabra capitalizada
    first = re.split(r"\s+", nombre.strip())[0] if nombre.strip() else "Nocturne"
    return first.capitalize(), False


def detectar_volumen(nombre: str) -> str:
    match = re.search(r"(\d{2,3})\s*ml", nombre, re.IGNORECASE)
    return f"{match.group(1)} ml" if match else "100 ml"


def detectar_concentracion(nombre: str) -> str:
    low = nombre.lower()
    if "extrait" in low or "ext de parfum" in low:
        return "Extrait de Parfum"
    if "elixir" in low:
        return "Elixir de Parfum"
    if "parfum" in low and "eau de parfum" not in low and "edp" not in low:
        return "Parfum"
    if "edt" in low or "toilette" in low:
        return "Eau de Toilette"
    return "Eau de Parfum"


def normalizar_genero(raw_genero: str | None, nombre: str) -> str:
    text = f"{raw_genero or ''} {nombre}".lower()
    if any(k in text for k in ["dama", "women", "woman", "ella", "ladies", "femenin"]):
        return "Dama"
    if any(k in text for k in ["unisex", " u ", "unixes"]):
        return "Unisex"
    if any(k in text for k in ["caballero", "men", "man", "él", "hombre", "masculin", "uomo"]):
        return "Caballero"
    return "Unisex"


def limpiar_nombre_corto(nombre: str, marca: str) -> str:
    clean = re.sub(re.escape(marca), "", nombre, flags=re.IGNORECASE)
    clean = re.sub(
        r"\b(edp|edt|extrait de parfum|ext de parfum|eau de parfum|parfum|men|man|women|woman|ladies|unisex|unixes|caballero|dama|tester|u|\d{2,3}\s*ml)\b",
        "",
        clean,
        flags=re.IGNORECASE,
    )
    clean = re.sub(r"\s+", " ", clean).strip(" -·,")
    return clean.title() if clean else nombre.strip().title()


def clasificar_familia(nombre: str, notas_texto: str = "") -> tuple[str, list[str], list[str], list[str]]:
    """Asigna familia olfativa, secundarias, notas resumidas y ocasiones."""
    hay = f"{nombre} {notas_texto}".lower()

    if any(w in hay for w in ["khamrah", "eclaire", "vainilla", "vanilla", "caramel", "sweet", "dulce", "cacao", "qahwa", "café", "cafe", "mandarin sky", "9 pm", "yara", "king"]):
        return (
            "Dulces/Gourmand",
            ["Especiados"],
            ["Vainilla", "Ámbar dulce", "Especias cálidas"],
            ["noche", "cita", "evento"],
        )
    if any(w in hay for w in ["cuero", "leather", "smoke", "ahumad", "intense", "symphony", "incienso", "tabaco", "nitro black"]):
        return (
            "Cuero/Humo",
            ["Amaderados", "Especiados"],
            ["Abedul ahumado", "Cuero fino", "Almizcle"],
            ["noche", "evento", "oficina"],
        )
    if any(w in hay for w in ["asad", "azafr", "saffron", "especi", "spicy", "fuego", "mahd", "magnetiq", "elixir", "cardamomo"]):
        return (
            "Especiados",
            ["Amaderados"],
            ["Azafrán", "Pimienta negra", "Ámbar"],
            ["noche", "cita", "evento"],
        )
    if any(w in hay for w in ["aqua", "ice", "blue", "azul", "sillage", "marine", "marin", "atlantis", "milestone", "green", "fresco", "cítric", "citric", "dive"]):
        return (
            "Frescos/Cítricos",
            ["Amaderados"],
            ["Bergamota", "Brisa marina", "Almizcle blanco"],
            ["diario", "oficina", "calor"],
        )
    return (
        "Amaderados",
        ["Especiados"],
        ["Oud suave", "Cedro", "Ámbar gris"],
        ["evento", "noche", "oficina"],
    )


def extraer_desde_rotmi_playwright() -> list[dict[str, Any]]:
    """
    Usa Playwright para abrir https://rotmi-parfum.com/:
    1. Intercepta en vivo la respuesta JSON de https://api.rotmi-parfum.com/api/catalogo
       (fuente oficial del catálogo de Rotmi).
    2. Si la API no responde, realiza scraping de respaldo sobre el DOM renderizado
       (pulsando 'Mostrar 50 más' para cargar todas las tarjetas y usando selectores reales
       de catalogApp.js: .price-stack, .card-cta-slot, etc.).
    """
    from playwright.sync_api import sync_playwright

    api_products: list[dict[str, Any]] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            user_agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        )
        page = context.new_page()

        def handle_response(response):
            if "api.rotmi-parfum.com/api/catalogo" in response.url and response.status == 200:
                try:
                    payload = response.json()
                    if isinstance(payload, dict) and isinstance(payload.get("productos"), list):
                        api_products.extend(payload["productos"])
                except Exception as exc:
                    print(f"[warn] No se pudo parsear JSON de API Rotmi: {exc}")

        page.on("response", handle_response)
        print(f"[sync] Abriendo {ROTMI_URL} con Playwright...")
        page.goto(ROTMI_URL, wait_until="networkidle", timeout=60000)
        page.wait_for_timeout(1500)

        if api_products:
            print(f"[sync] API interceptada con éxito: {len(api_products)} productos crudos.")
            browser.close()
            return api_products

        # Fallback: Scraping DOM real (clic en "Mostrar 50 más" hasta cargar todo)
        print("[sync] API no interceptada; iniciando fallback DOM con selectores reales de Rotmi...")
        for _ in range(10):
            more_btn = page.locator("button:has-text('Mostrar 50 más')")
            if more_btn.count() > 0 and more_btn.first.is_visible():
                more_btn.first.click()
                page.wait_for_timeout(900)
            else:
                break

        dom_items = page.evaluate(
            """() => {
                const cards = Array.from(document.querySelectorAll('article, .post-card, .catalog-card'));
                return cards.map((card) => {
                    const img = card.querySelector('img');
                    const text = (card.innerText || '').trim();
                    const lines = text.split('\\n').map(l => l.trim()).filter(Boolean);
                    const priceEl = card.querySelector('.price-stack') || card;
                    const priceMatch = (priceEl.innerText || '').match(/\\$\\s*(\\d+(?:[.,]\\d+)?)/);
                    const precio = priceMatch ? parseFloat(priceMatch[1].replace(',', '.')) : 0;
                    const low = text.toLowerCase();
                    return {
                        nombre: lines[1] || lines[0] || '',
                        precio,
                        foto: img ? img.src : '',
                        ultimasUnidades: low.includes('últimas unds') || low.includes('ultimas unds'),
                        notasTexto: lines.slice(2).join(' · ')
                    };
                }).filter(item => item.nombre && item.precio > 0);
            }"""
        )
        browser.close()
        print(f"[sync] Fallback DOM extrajo {len(dom_items)} productos.")
        return dom_items


def transformar_catalogo(raw_items: list[dict[str, Any]], only_arabic: bool = False, limit: int | None = None) -> dict[str, Any]:
    productos: list[dict[str, Any]] = []
    vistos: set[str] = set()

    for idx, raw in enumerate(raw_items):
        nombre_completo = str(raw.get("nombre") or "").strip()
        costo_base = float(raw.get("precio") or 0)
        if not nombre_completo or costo_base <= 0:
            continue

        dedup_key = nombre_completo.lower()
        if dedup_key in vistos:
            continue
        vistos.add(dedup_key)

        marca, es_arabe = detectar_marca(nombre_completo)
        if only_arabic and not es_arabe:
            continue

        precios = calcular_precios(costo_base)
        familia, secundarias, notas_resumen, ocasiones = clasificar_familia(
            nombre_completo, str(raw.get("notasTexto") or "")
        )
        fallback_img = FAMILY_FALLBACK_IMAGES.get(familia, "assets/perfume-oud.jpg")
        foto = str(raw.get("foto") or "").strip() or fallback_img
        ultimas = bool(raw.get("ultimasUnidades", False))

        # Destacamos fragancias árabes de marcas icónicas o recién ingresadas
        destacado = bool(
            es_arabe
            and any(k in nombre_completo.lower() for k in ["khamrah", "club de nuit", "amber oud", "hawas", "asad", "9 pm", "eclaire", "untold", "magnetiq", "mahd"])
        )

        productos.append(
            {
                "id": f"noc-{idx + 1:03d}",
                "sku": str(raw.get("sku") or f"SKU-{idx + 1:04d}"),
                "nombre": limpiar_nombre_corto(nombre_completo, marca),
                "nombre_completo": nombre_completo,
                "marca": marca,
                "volumen": detectar_volumen(nombre_completo),
                "concentracion": detectar_concentracion(nombre_completo),
                "genero": normalizar_genero(raw.get("genero"), nombre_completo),
                "familia": familia,
                "familias_secundarias": secundarias,
                "destacado": destacado,
                "ultimas_unidades": ultimas,
                "costo_base": round(costo_base, 2),
                **precios,
                "proyeccion": 9.3 if destacado else (8.8 if es_arabe else 8.4),
                "longevidad_horas": 12 if "extrait" in nombre_completo.lower() or "elixir" in nombre_completo.lower() else 10,
                "ocasiones": ocasiones,
                "notas_resumen": notas_resumen,
                "piramide": {
                    "salida": [notas_resumen[0], "Bergamota"],
                    "corazon": [notas_resumen[1], "Acordes resinosos"],
                    "fondo": [notas_resumen[2], "Almizcle y maderas nobles"],
                },
                "descripcion": f"{detectar_concentracion(nombre_completo)} de la casa {marca}. Perfil {familia.lower()} con fijación pensada para perdurar.",
                "imagen": foto,
                "imagen_alt": fallback_img,
                "imagen_fallback": fallback_img,
            }
        )

    # Orden inicial: destacados primero, luego casas árabes, luego menor precio
    productos.sort(key=lambda p: (not p["destacado"], p["precio_usdt_efectivo"]))
    if limit is not None and limit > 0:
        productos = productos[:limit]

    return {
        "meta": {
            "tienda": "NOCTURNE PARFUM",
            "subtitulo": "Curaduría de perfumería árabe · Presencia que perdura",
            "fuente": ROTMI_URL,
            "modo": "rotmi_live_sync",
            "whatsapp": WHATSAPP_NOCTURNE,
            "moneda_base": "USD",
            "margen_ganancia": MARGEN_GANANCIA,
            "tasa_usdt": TASA_USDT,
            "tasa_euro_bcv": TASA_EURO_BCV,
            "factor_reposicion": round(FACTOR_REPOSICION, 10),
            "actualizado_en": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "total_productos": len(productos),
        },
        "familias": [
            "Todas",
            "Amaderados",
            "Dulces/Gourmand",
            "Frescos/Cítricos",
            "Especiados",
            "Cuero/Humo",
        ],
        "productos": productos,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Sincroniza public/catalog.json desde Rotmi Parfum")
    parser.add_argument("--only-arabic", action="store_true", help="Filtra únicamente casas árabes")
    parser.add_argument("--limit", type=int, default=None, help="Límite máximo de fragancias en catalog.json")
    parser.add_argument("--output", type=Path, default=OUTPUT_PATH, help="Ruta de salida JSON")
    args = parser.parse_args()

    raw_items = extraer_desde_rotmi_playwright()
    if not raw_items:
        raise RuntimeError("No se obtuvieron productos desde Rotmi Parfum.")

    catalog = transformar_catalogo(raw_items, only_arabic=args.only_arabic, limit=args.limit)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"[ok] Guardado {args.output} con {catalog['meta']['total_productos']} fragancias "
        f"(margen={MARGEN_GANANCIA}, USDT={TASA_USDT}, Euro BCV={TASA_EURO_BCV}, factor={FACTOR_REPOSICION:.4f})."
    )


if __name__ == "__main__":
    main()
