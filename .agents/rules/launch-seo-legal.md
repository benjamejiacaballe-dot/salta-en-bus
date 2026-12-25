---
trigger: manual
description: Checklist previo a publicación en GitHub Pages: CWV 2026, SEO/GEO, Open Graph < 300 KB, atribución de mapa y seguridad frontend.
---

# Checklist de Lanzamiento SEO, Rendimiento y Seguridad (Salta en Bus)

1. **Core Web Vitals 2026:** Fuentes autoalojadas (cero `<link>` a Google Fonts), code splitting (`react-vendor` y `map-vendor`), sin `opacity: 0` dependiente de JS en contenido inicial.
2. **Open Graph y WhatsApp:** `public/og-salta-en-bus-v2.png` de `1200×630 px` (zona segura `1080×600`), formato PNG `< 300 KB`, URL absoluta HTTPS en `og:image`, `twitter:card="summary_large_image"`.
3. **SEO y Agentic Browsing:** `<link rel="canonical">`, `robots.txt`, `sitemap.xml`, JSON-LD válido (`WebApplication` + `FAQPage` con respuestas factuales de 40–60 palabras, sin `AggregateRating` inventado) y `<noscript>` semántico.
4. **Seguridad y licencias:** Cero `innerHTML` en popups o plantillas con texto dinámico, cero secretos/tokens en el bundle, `<meta name="referrer" content="strict-origin-when-cross-origin" />` y atribución `OpenMapTiles · © OpenStreetMap` siempre visible.
5. **Auditoría real:** `impeccable detect` = `0`, `visual_audit.py --min-target 48` = `TOTAL_ERRORS=0`, Playwright `0` errores consola/red y Auditor Visual `>= 92/100`.
