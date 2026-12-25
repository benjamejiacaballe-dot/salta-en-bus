---
trigger: glob
globs: "*.tsx, *.jsx, *.css, *.html"
description: Estándares obligatorios de diseño anti-slop, contraste dual WCAG 2.2 + APCA, movimiento accesible y UX móvil para Salta en Bus.
---

# Reglas de Diseño Frontend, Anti-Slop y Accesibilidad

1. **Anti-Slop estricto:** Prohibidos degradados violeta/rosa/cian genéricos de IA, pastillas "NUEVO", puntos verdes parpadeantes, filas repetitivas de 3 tarjetas idénticas con ícono circular, etiquetas mayúsculas innecesarias sobre cada título y textos clichés ("transforma", "sin esfuerzo").
2. **Contraste dual (WCAG 2.2 + APCA):** Cumplir `>= 4.5:1` en texto normal (`>= 3.0:1` en texto grande y bordes de controles SC 1.4.11) y `|Lc| >= 75` en cuerpo/metadatos sobre negro puro `#000000` (`#C8D0CD`, nunca `#B5BDBA` ni grises lavados).
3. **Física de movimiento (Emil Kowalski + WCAG):** Animaciones UI `< 300ms` (entradas `220ms`, salidas `170ms`) solo en `transform` y `opacity`. Nunca animar `width`, `height`, `padding`, `margin` ni `blur > 20px`. Hover animado solo en `@media (hover: hover) and (pointer: fine)`. Animaciones no esenciales dentro de `@media (prefers-reduced-motion: no-preference)`.
4. **Glassmorphism seguro:** Máximo `backdrop-filter: blur(12px)` con respaldo sólido `#000000` en `@media (prefers-reduced-transparency: reduce)` y `@media (forced-colors: active)`.
5. **UX Móvil y WCAG 2.2 SC 2.5.1 / 2.5.7:** Todo control interactivo `>= 48×48px`. Toda acción por gesto (como arrastrar un bottom sheet) debe ofrecer botones visibles de un toque equivalentes y cierre con `Escape`. Prohibido `grid-auto-flow: dense` o reordenar con `order` grillas interactivas.
6. **Iconografía y tipografía:** Usar únicamente `@phosphor-icons/react` (sin `lucide-react` ni emojis como controles UI) y las 3 fuentes variables autoalojadas (`Bricolage Grotesque Variable`, `Geist Variable`, `JetBrains Mono Variable`).
