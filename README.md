# Salta en Bus — Planificador SAETA

Aplicación web progresiva (**PWA**) en estilo **Negro Puro OLED (`#000000`)** para calcular recorridos en colectivo por Salta Capital y el Área Metropolitana (Valle de Lerma) con las **68 líneas oficiales de SAETA** (**Urbano**, **Metropolitano** y **Troncales**), mapa vectorial nativo **100% sin conexión** y soporte de **ubicación actual por GPS** para origen y destino.

## Características principales
- **68 ramales oficiales SAETA** (`38` Urbano, `24` Metropolitano, `6` Troncales) con **6.075 paradas** y **22.111 vértices** calle por calle.
- **Mapa nativo sin conexión** (1.001 tiles OpenMapTiles `.mvt` locales en `public/map-tiles/`), con 3 estilos oscuros (`Negro puro`, `Barrios` y `Alto contraste`).
- **Ubicación actual por GPS:** botones **`Desde mi ubicación`**, **`Hasta mi ubicación`**, opción dentro del buscador y botón **`Mi ubicación`** en el mapa (solicita permiso estándar del navegador).
- **Explorador de 1 solo toque:** buscá líneas, barrios o calles, mirá paradas y recorridos completos y usá **`Salir`** o **`Llegar`** en cualquier parada.
- **Carga de datos propios:** importá archivos `.json`, `.geojson` o `.csv` guardados localmente en tu navegador.
- **PWA instalable:** incluye `manifest.webmanifest`, `icon.svg` y Service Worker (`sw.js`) para funcionar sin conexión después de la primera carga.

## Desarrollo local

```bash
npm install
npm run dev
```

Compilación de producción y verificación de tipos:

```bash
npm run typecheck
npm run build
npm run preview
```

## Cómo actualizar las rutas oficiales de SAETA

```bash
python3 scripts/fetch_saeta_official.py
node scripts/enrich_unnamed_stops.mjs
```

Ambos scripts regeneran `public/data/saeta-official.json` con protección de bucles cerrados, selección de carpeta más limpia de paradas, proyección punto-a-segmento, densificación a `<= 150 m` y normalización ortográfica en español.

## Subir a GitHub y publicar el sitio web (GitHub Pages)

1. Creá un repositorio nuevo en GitHub (por ejemplo `salta-en-bus`), vacío (sin README ni `.gitignore`).
2. Dentro de esta carpeta, conectá tu repositorio remoto y subí la rama `main`:

```bash
git remote add origin https://github.com/TU-USUARIO/salta-en-bus.git
git push -u origin main
```

3. En GitHub, entrá a **Settings → Pages → Source** y elegí **GitHub Actions**.
4. Cada `push` a `main` ejecutará `.github/workflows/deploy-pages.yml` y publicará la web automáticamente en `https://TU-USUARIO.github.io/salta-en-bus/` con **HTTPS** (necesario para que el navegador permita pedir el permiso de GPS en celulares).

> También podés desplegar la carpeta `dist/` directamente en **Vercel**, **Netlify** o **Cloudflare Pages** sin cambiar configuración (el proyecto usa `base: './'` en `vite.config.ts`).

## Estructura

- `src/components/` — Cabecera, navegación móvil, planificador con GPS, explorador de líneas, mapa vectorial e importador.
- `src/map/` — Temas Negro Puro OLED, renderer Canvas HiDPI de tiles `.mvt` y etiquetas sin solapamientos.
- `src/services/` — Geolocalización del navegador, geocodificación y ruteo online opcional con fallback offline.
- `src/engine/` — Motor de cálculo de rutas directas y con transbordo.
- `public/map-tiles/` — Cartografía vectorial offline de Salta Capital y Valle de Lerma.
- `public/data/saeta-official.json` — Red oficial SAETA optimizada.
