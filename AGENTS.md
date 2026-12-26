# AGENTS.md — Constitución del Proyecto Salta en Bus

## Referencias canónicas (leer antes de diseñar o editar UI)
- Hechos verificados y alcance: @PRODUCT.md
- Sistema de diseño y tokens WCAG 2.2 + APCA: @DESIGN.md

## Stack y arquitectura
- **Frontend:** React 19 + Vite 6 + TypeScript + Tailwind CSS v4.
- **Tipografía:** 100 % autoalojada (`@fontsource-variable/bricolage-grotesque` latin/latin-ext, `Figtree` OFL local en `src/assets/fonts/figtree/`, `@fontsource-variable/jetbrains-mono` latin/latin-ext).
- **Iconografía:** `@phosphor-icons/react` (familia única; no mezclar librerías).
- **Mapa:** Leaflet + motor vectorial nativo Canvas HiDPI sobre 1.001 baldosas `.mvt` locales (`public/map-tiles/`).
- **Despliegue:** GitHub Pages gratuito con HTTPS (`https://benjamejiacaballe-dot.github.io/salta-en-bus/`) vía `.github/workflows/deploy-pages.yml`.

## Estructura principal
- `src/components/`: `AppHeader`, `MobileBottomNav`, `RoutePlannerPanel`, `SaetaLinesExplorer`, `SaltaTransitMap`, `SaltaBottomSheet`, `SaltaToast`, `DataImporterPanel`.
- `src/services/`: `geocoder`, `geolocation`, `favoritesStore`, `onlineRouting`.
- `src/map/`: `mapThemes`, `tileStore`, `SaltaVectorTileLayer`, `SaltaVectorLabelsLayer`.
- `src/engine/routePlanner.ts` y `src/data/saetaNetwork.ts`.

## Comandos verificables
- Desarrollo local: `npm run dev`
- Chequeo de tipos: `npm run typecheck`
- Build de producción: `npm run build`
- Build GitHub Pages: `VITE_BASE_PATH="/salta-en-bus/" npm run build`
- Auditoría determinista: `/home/antigravity/.agents/skills/impeccable/scripts/impeccable detect src`
- Auditoría visual (390px y 1440px): `python3 /home/antigravity/.agents/skills/agency-ui-workflow/scripts/visual_audit.py --url http://127.0.0.1:4173 --out .audit-out --min-target 48`

## Límites de operación (3 niveles)
**Siempre hacer**
- Ejecutar `npm run typecheck && npm run build` tras cada bloque de cambios.
- Verificar vistas en `390px` y `1440px` con `0` errores de consola, `0` desborde horizontal y áreas táctiles `>= 48px`.
- Usar exclusivamente tokens duales WCAG 2.2 + APCA (`|Lc| >= 76`) de `@DESIGN.md`.

**Preguntar primero**
- Agregar servicios pagos en la nube, backend o nuevas dependencias npm.
- Cambiar la estructura de `public/data/saeta-official.json` o el esquema de `localStorage`.

**Nunca hacer**
- Usar `innerHTML` con texto dinámico en Leaflet popups o componentes (usar nodos DOM seguros).
- Agregar URLs externas de baldosas de mapa o `<link>` a Google Fonts.
- Incluir categorías excluidas de SAETA en la interfaz o inventar métricas/valoraciones.
- Usar `outline: none` sin reemplazo de foco bicolor `>= 3:1` ni ocultar contenido inicial con `opacity: 0` dependiente de JS.
