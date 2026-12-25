---
tokens:
  colors:
    bg_canvas: "#000000"
    bg_surface: "#000000"
    bg_elevated: "#0A0A0A"
    bg_subtle: "#121212"
    border_hairline: "#262626"
    border_control: "#5E5E5E"
    border_control_elevated: "#666666"
    text_primary: "#FFFFFF"
    text_secondary: "#C8D0CD"
    urbano_bg: "#C42B23"
    urbano_hover: "#A8221B"
    urbano_tint: "#220807"
    urbano_ink: "#FFBEB9"
    urbano_map: "#EF443B"
    metro_bg: "#167863"
    metro_hover: "#115E4E"
    metro_tint: "#06211B"
    metro_ink: "#7BE6CD"
    metro_map: "#28B899"
    troncal_bg: "#A85008"
    troncal_hover: "#8A4005"
    troncal_tint: "#211103"
    troncal_ink: "#FFCB99"
    troncal_map: "#F08C2E"
    walk_ink: "#B2D3E6"
    gps_ink: "#96D5FF"
    focus_outer: "#FFFFFF"
    focus_inner: "#000000"
  typography:
    display_font: "Bricolage Grotesque Variable"
    body_font: "Geist Variable"
    mono_font: "JetBrains Mono Variable"
    min_size: "12px"
    base_size: "16px"
    max_measure: "65ch"
  spacing:
    grid_unit: "8px"
    touch_min: "48px"
    header_height: "64px"
    mobile_tab_height: "68px"
  radius:
    button: "12px"
    pill: "9999px"
    card: "16px"
    sheet_top: "20px"
  motion:
    enter_duration: "220ms"
    exit_duration: "170ms"
    ease_out: "cubic-bezier(0.22, 1, 0.36, 1)"
  icons:
    family: "@phosphor-icons/react"
    default_weight: "regular"
    active_weight: "bold"
---

# DESIGN.md — Salta en Bus (Playbook Maestro 2026 · Negro Puro OLED)

## 1. Visual Theme and Atmosphere
Herramienta cartográfica de precisión urbana pensada para Salta Capital y el Valle de Lerma. Fondo **negro puro OLED (`#000000`)** sin grises lavados, inspirada en tableros de transporte contemporáneos de alto contraste para lectura instantánea de día y de noche. Cero degradados violeta/rosa, cero brillos neón y cero clichés de plantilla de IA.

## 2. Color Palette and Roles (Auditoría dual WCAG 2.2 + APCA)
- `#000000` (`bg_canvas` / `bg_surface`): fondo global, cabecera, panel lateral, tab bar móvil y tierra del mapa.
- `#0A0A0A` (`bg_elevated`) y `#121212` (`bg_subtle`): superficies elevadas discretas, inputs, chips y popups.
- `#262626` (`border_hairline`): divisores decorativos `1px`.
- `#5E5E5E` (`border_control`, **3.24:1** sobre `#000000`) y `#666666` (`border_control_elevated`, **3.45:1** sobre `#0A0A0A`): contornos de controles interactivos (**WCAG 2.2 SC 1.4.11 >= 3.0:1**).
- `#FFFFFF` (`text_primary`): **21.00:1 AAA** | **APCA Lc -107.9** sobre `#000000`.
- `#C8D0CD` (`text_secondary`): **13.36:1 AAA** | **APCA Lc -76.9** sobre `#000000` (**-76.4** sobre `#121212`), corrigiendo la halación ocular en modo oscuro.
- **URBANO (Rojo Poncho OLED):** `#C42B23` con texto `#FFFFFF` (**5.65:1 | Lc -82.0**); tint `#220807` con texto `#FFBEB9` (**12.04:1 | Lc -76.2**); trazo mapa `#EF443B`.
- **METROPOLITANO (Verde Yungas OLED):** `#167863` con texto `#FFFFFF` (**5.38:1 | Lc -81.8**); tint `#06211B` con texto `#7BE6CD` (**11.31:1 | Lc -78.4**); trazo mapa `#28B899`.
- **TRONCALES (Ámbar Quebrada OLED):** `#A85008` con texto `#FFFFFF` (**5.50:1 | Lc -82.2**); tint `#211103` con texto `#FFCB99` (**12.44:1 | Lc -80.1**); trazo mapa `#F08C2E`.
- **Caminata (`#B2D3E6`):** **13.35:1 | Lc -76.9** sobre `#000000`.
- **GPS (`#96D5FF`):** **12.50:1 | Lc -76.5** sobre `#0A0A0A`.

## 3. Typography Rules
- **100 % autoalojadas (WOFF2 vía Fontsource)** — cero `<link>` externos a Google Fonts, cero CLS.
- **Display / Códigos / Títulos:** `Bricolage Grotesque Variable` (pesos 600–800, `tracking-tight`, `text-wrap: balance`).
- **Cuerpo e interfaz:** `Geist Variable` (pesos 400–700, base `16px`, mínimo estricto `12px`).
- **Datos tabulares:** `JetBrains Mono Variable` (`font-variant-numeric: tabular-nums`).
- Prohibido `Instrument Serif`, palabras sueltas en cursiva decorativa o etiquetas mayúsculas repetidas sobre cada título.

## 4. Component Stylings
- **Iconografía única:** `@phosphor-icons/react` con `weight="regular"` por defecto y `weight="bold"` en estados activos/badges. Cero emojis como íconos UI.
- **Áreas táctiles:** todo control interactivo `>= 48px × 48px` (separación mínima `8px`).
- **Foco visible bicolor:** `outline: 2px solid #FFFFFF; outline-offset: 2px; box-shadow: 0 0 0 4px #000000;`.
- **Glassmorphism acotado (`.salta-glass`):** máximo `backdrop-filter: blur(12px)` solo en el pill superior del mapa y el bottom sheet móvil, con respaldo sólido `#000000` bajo `@media (prefers-reduced-transparency: reduce)` y `forced-colors: active`.
- **Bottom Sheet móvil (`SaltaBottomSheet`):** 3 puntos de anclaje (`collapsed`, `half`, `expanded`), cierre con `Escape` y alternativas de **un toque** (`>= 48px`) a cualquier gesto de arrastre (**WCAG 2.2 SC 2.5.1 / 2.5.7**).
- **Snackbar / Toast (`SaltaToast`):** `role="status"` / `aria-live="polite"`, acción reversible **Deshacer**, encima de la Tab Bar sin solapar controles.
- **Movimiento (`< 300ms`):** solo `transform` y `opacity`, entradas `220ms`, salidas `170ms`, `hover` limitado a `@media (hover: hover) and (pointer: fine)` y respeto estricto a `prefers-reduced-motion`.

## 5. Layout Principles
- **Escritorio (`1440×900`):** cabecera `64px`, grilla `400px` / `480px` panel operativo + mapa fluido `minmax(0,1fr)`, `h-dvh min-h-[100dvh]`.
- **Móvil (`390×844`):** arquitectura **Thumb Zone** con Tab Bar inferior fija de 4 destinos (`Viaje`, `Mapa`, `Líneas`, `Datos`, `h-[68px]`, `safe-area-inset-bottom`, `aria-current="page"`).
- **4 estados explícitos** en toda vista: cargando (skeleton OLED), vacío (con salida accionable), error (`role="alert"` con recuperación) y poblado.
- **Orden DOM estricto:** prohibido `grid-auto-flow: dense` o `order` en grillas interactivas (`Viajes frecuentes`, `Líneas`).
