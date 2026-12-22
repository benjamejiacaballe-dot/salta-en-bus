# Design System — Salta en Bus (MASTER · Negro Puro OLED)

Sistema de diseño cerrado **Negro Puro OLED (`#000000`)** para **Salta en Bus**, diseñado para legibilidad nocturna y diurna de máximo contraste sin grises lavados, conservando la identidad cartográfica salteña.

## 1. Dirección y Modo
- **Modo:** `Operate` (herramienta operativa directa sobre mapa + panel de cálculo, sin hero de marketing ni relleno).
- **Superficie:** **Negro puro real (`#000000`)** en `html`, `body`, cabecera, panel lateral, barra móvil inferior, contenedor del mapa, fondo de tierra del mapa vectorial (`land`) y tira de leyenda. Prohibido usar grises lavados (`#1f2937`, `#27272a`, `#18181b`, `#1e293b`) como fondo de pantalla o panel.
- **Patrón estructural:** `surveyor` (mapa nativo offline enlazado con planificador A→B con GPS y explorador directo de 1 toque).
- **Tono de voz:** Español rioplatense/salteño claro y accionable ("¿A dónde vas?", "Desde mi ubicación", "Hasta mi ubicación", "Más rápida", "Directa", "Menos caminata", "Líneas SAETA", "Cargar datos").
- **Alcance estricto SAETA:** Solo 3 casillas activas — **URBANO**, **METROPOLITANO**, **TRONCALES**.

## 2. Paleta Hexadecimal Cerrada (Negro Puro OLED · WCAG 2.1 AA/AAA)
| Token CSS | Hex | Uso | Contraste verificado |
| --- | --- | --- | --- |
| `--bg-canvas` | `#000000` | Fondo general negro puro OLED | Base |
| `--bg-surface` | `#000000` | Panel lateral, cabecera, navegación y mapa | Base |
| `--bg-elevated` | `#0A0A0A` | Campos, tarjetas activas, controles flotantes, popups | Base OLED |
| `--bg-subtle` | `#121212` | Chips neutros y badges secundarios | Base OLED |
| `--border-hairline` | `#262626` | Divisores `1px` entre filas, inputs y paneles | Estructural |
| `--ink-primary` | `#FFFFFF` | Texto principal, títulos, cifras tabulares, CTA invertido | `21.0:1` sobre `#000000` |
| `--ink-secondary` | `#B5BDBA` | Metadatos, etiquetas secundarias, ayudas | `11.1:1` sobre `#000000` |
| `--accent-primary` | `#C42B23` | Acción de acento + **URBANO** (Rojo Poncho OLED) | `5.2:1` con texto `#FFFFFF` |
| `--accent-primary-hover` | `#A8221B` | Hover/active **URBANO** | `6.7:1` con texto `#FFFFFF` |
| `--accent-primary-tint` | `#220807` | Superficie suave **URBANO** | `9.5:1` con tinta `#FF9B95` |
| `--accent-primary-ink` | `#FF9B95` | Texto sobre tint **URBANO** | `9.5:1` sobre `#220807` |
| `--map-stroke-urbano` | `#EF443B` | Trazo de **URBANO** sobre mapa `#000000` | Alto contraste |
| `--cat-metro` | `#167863` | **METROPOLITANO** (Verde Yungas OLED) | `5.3:1` con texto `#FFFFFF` |
| `--cat-metro-tint` | `#06211B` | Superficie suave **METROPOLITANO** | `11.6:1` con tinta `#7BE6CD` |
| `--cat-metro-ink` | `#7BE6CD` | Texto sobre tint **METROPOLITANO** | `11.6:1` sobre `#06211B` |
| `--map-stroke-metro` | `#28B899` | Trazo de **METROPOLITANO** sobre mapa `#000000` | Alto contraste |
| `--cat-troncal` | `#A85008` | **TRONCALES** (Ámbar Quebrada OLED) | `5.3:1` con texto `#FFFFFF` |
| `--cat-troncal-tint` | `#211103` | Superficie suave **TRONCALES** | `10.7:1` con tinta `#FFBA7A` |
| `--cat-troncal-ink` | `#FFBA7A` | Texto sobre tint **TRONCALES** | `10.7:1` sobre `#211103` |
| `--map-stroke-troncal` | `#F08C2E` | Trazo de **TRONCALES** sobre mapa `#000000` | Alto contraste |
| `--walk-stroke` | `#9BC0D6` | Trazo punteado de caminata e íconos peatonales | `10.8:1` sobre `#000000` |
| `--focus-ring` | `#FFFFFF` | Anillo `focus-visible` de `2px` con offset `2px` | `21.0:1` |

## 3. Sistema Tipográfico Jerarquizado
- **Display / Títulos / Códigos de línea:** `'Bricolage Grotesque', system-ui, sans-serif` (600, 700, 800)
- **Cuerpo e interfaz:** `'IBM Plex Sans', system-ui, sans-serif` (400, 500, 600, 700)
- **Datos tabulares:** `'IBM Plex Mono', ui-monospace, monospace` (`font-variant-numeric: tabular-nums`)
- **Mínimo absoluto:** `12px` (`0.75rem`) — prohibido `< 12px`. Base legible: `16px`.

## 4. Retícula y Espaciado (base 8pt)
- **Desktop (`1440×900`):** Barra superior `64px`, cuerpo `md:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[480px_minmax(0,1fr)]`.
- **Móvil (`390×844`):** Barra superior `64px` + barra inferior `68px` (`Viaje`, `Mapa`, `Líneas`, `Datos`), `0` desborde horizontal.

## 5. Componentes Base e Interacción
- **Áreas táctiles:** Todo control interactivo mide **mínimo `48px × 48px`**.
- **Elevación única:** Borde `1px solid #262626` sobre superficies `#000000`/`#0A0A0A`, o sombra oscura sin borde en controles flotantes del mapa. Sin nested-cards ni degradados IA.
- **Geolocalización GPS:** Botones explícitos **Desde mi ubicación** y **Hasta mi ubicación** + opción dentro del autocomplete + botón **Mi ubicación** en el mapa. Solicita permiso estándar del navegador con mensajes claros en español.
