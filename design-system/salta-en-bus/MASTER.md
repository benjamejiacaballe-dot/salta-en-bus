# Design System — Salta en Bus (MASTER · Playbook Maestro 2026 · Negro Puro OLED)

> Fuente canónica operativa sincronizada con [DESIGN.md](../../DESIGN.md) y [PRODUCT.md](../../PRODUCT.md).

## 1. Dirección y Modo
- **Modo:** `Operate` (herramienta operativa directa sobre mapa nativo sin conexión + panel de cálculo A→B con GPS y favoritos locales).
- **Superficie:** **Negro puro real (`#000000`)** en `html`, `body`, cabecera, panel lateral, tab bar móvil, contenedor del mapa y tierra vectorial (`land`).
- **Alcance estricto SAETA:** **URBANO** (38), **METROPOLITANO** (24), **TRONCALES** (6) — total 68 ramales oficiales.

## 2. Paleta Dual Auditada (WCAG 2.2 AA/AAA + APCA `|Lc| >= 76`)
| Token CSS | Hex | Uso | WCAG 2.2 | APCA Lc |
| --- | --- | --- | --- | --- |
| `--bg-canvas` | `#000000` | Fondo general negro puro OLED | Base | Base |
| `--bg-elevated` | `#0A0A0A` | Campos, tarjetas activas, popups, toast | Base OLED | Base OLED |
| `--bg-subtle` | `#121212` | Chips neutros y badges secundarios | Base OLED | Base OLED |
| `--border-hairline` | `#262626` | Divisores decorativos `1px` | Decorativo | — |
| `--border-control` | `#5E5E5E` | Borde controles sobre `#000000` | `3.24:1` (SC 1.4.11) | `-19.7` |
| `--border-control-elevated` | `#666666` | Borde controles sobre `#0A0A0A` | `3.45:1` (SC 1.4.11) | `-22.9` |
| `--ink-primary` | `#FFFFFF` | Texto principal, títulos, CTA invertido | `21.00:1 AAA` | `-107.9` |
| `--ink-secondary` | `#C8D0CD` | Metadatos, etiquetas, ayudas (sin halación) | `13.36:1 AAA` | `-76.9` (`-76.4` sobre `#121212`) |
| `--accent-primary` | `#C42B23` | **URBANO** (Rojo Poncho OLED) | `5.65:1 AA` c/ `#FFFFFF` | `-82.0` |
| `--accent-primary-hover` | `#A8221B` | Hover/active **URBANO** | `6.7:1 AA` | — |
| `--accent-primary-tint` / `ink` | `#220807` / `#FFBEB9` | Superficie y texto **URBANO** | `12.04:1 AAA` | `-76.2` |
| `--cat-metro` | `#167863` | **METROPOLITANO** (Verde Yungas OLED) | `5.38:1 AA` c/ `#FFFFFF` | `-81.8` |
| `--cat-metro-tint` / `ink` | `#06211B` / `#7BE6CD` | Superficie y texto **METROPOLITANO** | `11.31:1 AAA` | `-78.4` |
| `--cat-troncal` | `#A85008` | **TRONCALES** (Ámbar Quebrada OLED) | `5.50:1 AA` c/ `#FFFFFF` | `-82.2` |
| `--cat-troncal-tint` / `ink` | `#211103` / `#FFCB99` | Superficie y texto **TRONCALES** | `12.44:1 AAA` | `-80.1` |
| `--walk-stroke` | `#B2D3E6` | Caminata sobre `#000000` | `13.35:1 AAA` | `-76.9` |
| `--gps-ink` | `#96D5FF` | Estado GPS activo sobre `#0A0A0A` | `12.50:1 AAA` | `-76.5` |

## 3. Tipografía Autoalojada (Zero-CLS) & Iconografía
- **Display:** `Bricolage Grotesque Variable` (`@fontsource-variable/bricolage-grotesque`, subconjunto `latin` / `latin-ext`)
- **UI / Cuerpo:** `Figtree` (`src/assets/fonts/figtree/latin.woff2` OFL + fallback métrico `Figtree Fallback`)
- **Código / Coordenadas / Versiones:** `JetBrains Mono Variable` (`@fontsource-variable/jetbrains-mono`, subconjunto `latin` / `latin-ext`)
- **Íconos:** `@phosphor-icons/react` (`regular` base, `bold` activo/badge) — `lucide-react` eliminado.

## 4. Componentes e Interacción (Playbook Maestro 2026)
- Áreas táctiles `>= 48px × 48px`, foco visible bicolor `#FFFFFF` + `#000000`.
- Glassmorphism acotado (`.salta-glass`, máx. `blur(12px)`) con respaldo sólido en `prefers-reduced-transparency` y `forced-colors`.
- `SaltaBottomSheet` móvil (3 snap points + botones 1-toque WCAG 2.5.1/2.5.7 + `Escape`).
- `SaltaToast` con `role="status"`, `aria-live="polite"` y acción reversible **Deshacer**.
- Física de movimiento Emil Kowalski (`< 300ms`, solo `transform` y `opacity`, salida ~22% más rápida, `prefers-reduced-motion` y `@media (hover: hover) and (pointer: fine)`).
- SEO 2026: OG `1200×630` PNG `< 300 KB`, JSON-LD `WebApplication` + `FAQPage`, `robots.txt`, `sitemap.xml`, sin Google Fonts externas.
