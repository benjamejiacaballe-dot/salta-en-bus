# PRODUCT.md — Salta en Bus

## Identidad del producto
- **Nombre:** Salta en Bus
- **Arquetipo:** `software` / Modo `Operate` (herramienta operativa directa de planificación de viajes en colectivo).
- **Audiencia:** Pasajeros de Salta Capital y el Valle de Lerma (Argentina) que necesitan calcular cómo llegar de un punto A a un punto B usando colectivos SAETA desde celular o escritorio.
- **Idioma:** Español rioplatense/salteño claro y accionable.
- **URL pública (GitHub Pages HTTPS):** https://benjamejiacaballe-dot.github.io/salta-en-bus/
- **Repositorio público:** https://github.com/benjamejiacaballe-dot/salta-en-bus

## Hechos verificados (cero métricas inventadas)
- **Red incluida:** Únicamente las 3 categorías oficiales de SAETA:
  - **URBANO:** 38 ramales (corredores 1 al 8 en Salta Capital).
  - **METROPOLITANO:** 24 ramales (Valle de Lerma conectado con Salta Capital).
  - **TRONCALES:** 6 ramales rápidos y enlace directo (`TCO`, `SE`, `TNO`, `TNS`, `TR`, `ENL`).
- **Total verificado en `public/data/saeta-official.json`:** **68 ramales oficiales**, **6.075 paradas**, **22.111 vértices de trazado**.
- **Mapa base:** **1.001 baldosas vectoriales `.mvt` nativas** (`public/map-tiles/{z}/{x}/{y}.mvt`), renderizadas en Canvas HiDPI con Leaflet, 100 % sin conexión y sin dependencia de API keys de mapas.
- **Geolocalización GPS:** Solicita permiso estándar del navegador para fijar **Desde mi ubicación**, **Hasta mi ubicación** o centrar el mapa en la posición actual del usuario.
- **Favoritos e historial:** Persistidos 100 % en el navegador del usuario (`localStorage`, sin cuentas obligatorias ni costos de servidor).

## Alcance y restricciones permanentes
- No incluir categorías excluidas de SAETA en la UI ni en los datos importados.
- No agregar dependencias de backend pago ni servicios en la nube no solicitados.
- No inventar frecuencias garantizadas en tiempo real, testimonios, valoraciones ni estadísticas de usuarios.
- Preservar siempre la atribución legal `OpenMapTiles · © OpenStreetMap` visible en el mapa.
