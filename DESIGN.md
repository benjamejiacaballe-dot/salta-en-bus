# Salta en Bus — Design Tokens & Craft Rules

## Palette
- Canvas: `#F3F5F4`
- Surface: `#FFFFFF`
- Subtle: `#E7ECE9`
- Hairline border: `#CFD9D4`
- Ink primary: `#121A17`
- Ink secondary: `#3D4E47`
- Urbano (Rojo Poncho Salteño): `#9E211B` (hover `#7F1914`, tint `#FBECEB`, tint-ink `#6E1410`)
- Metropolitano (Verde Yungas): `#14594B` (tint `#E6F3F0`, tint-ink `#0D3F35`)
- Troncales (Ámbar Quebrada): `#A85008` (tint `#FDF1E6`, tint-ink `#6E3204`)
- Walk stroke: `#2E4756`

## Typography
- Display / Headings / Line codes: `Bricolage Grotesque`
- UI / Body: `IBM Plex Sans`
- Tabular data (minutes, distances, stop indices, coordinates): `IBM Plex Mono`
- Minimum font size: `12px`

## Layout & Radii
- Desktop (`1440px`): Top bar `64px` + Left operational panel `440px` + Full-height Leaflet map
- Mobile (`390px`): Top bar `56px` + Switched single-pane view + Bottom nav `64px` (`Viaje`, `Mapa`, `Líneas`, `Datos`)
- Radii: Controls `10px`, panels/inputs `12px`, pills/badges `9999px`
- Spacing base: `8px` (`4, 8, 12, 16, 20, 24, 32, 48`)
- Interactive touch target minimum: `48px` height and width

## Strict Bans
- No AI purple/violet/cyan neon gradients.
- No cream/beige default background.
- No 3-identical-card icon rows.
- No nested cards (`border` card inside `border` card).
- No one-sided accent border (`side-tab`).
- No eyebrow/kicker labels above headings.
- No `innerHTML` in map popups.
- No Sumalao or Trenes Argentinos categories (only Urbano, Metropolitano, Troncales).
