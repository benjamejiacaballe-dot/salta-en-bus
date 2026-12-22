# Análisis de Referencias — Salta en Bus

Análisis estructural previo al maquetado (Pilar 3). **Inspiración estructural y técnica únicamente; `Ctrl + C` estrictamente prohibido.**

| Referencia | Patrón observado | Por qué funciona | Reinterpretación original para Salta en Bus |
| --- | --- | --- | --- |
| **SBB Digital Design System** (`https://digital.sbb.ch/en/`) | Jerarquía tipográfica suiza para horarios, números tabulares alineados, pictogramas unificados y badges de línea de alto contraste con forma + código + color. | Permite escanear en menos de 2 segundos qué línea tomar, cuánto tarda y dónde bajar incluso bajo luz solar directa en la parada. | Adoptamos `Bricolage Grotesque` para códigos de ramal + `IBM Plex Mono` con `tabular-nums` para minutos/metros, y badges propios en **Rojo Poncho (`#9E211B`)**, **Verde Yungas (`#14594B`)** y **Ámbar Quebrada (`#A85008`)** que combinan color + ícono geométrico + texto. |
| **Transit App** (`https://transitapp.com/`) | Apertura directa en la tarea sobre el mapa vivo, distinción visual inequívoca entre caminata, colectivo y transbordo, chips horizontales de acceso rápido y pasos pensados para el pulgar en móvil. | Reduce la fricción del usuario que está apurado en la calle: muestra la respuesta operativa en 3 segundos sin pantallas de bienvenida innecesarias. | Modo `Operate` desde el primer render: tira horizontal scrollable de viajes frecuentes de Salta (*Ciudad del Milagro → Centro*, *Norte Grande → UCASAL*, *San Carlos → Terminal*, *Paseo Salta → UNSa*), prioridades (`Más rápida`, `Directa`, `Menos caminata`) y barra inferior fija de 4 botones `>= 48px` en `390px`. |
| **Felt Web GIS** (`https://felt.com/`) | Lienzo cartográfico limpio de baja saturación tipo papel donde las capas temáticas saltan inmediatamente, panel lateral enlazado (`surveyor`) e importación directa de datos geográficos del usuario. | Cuando el mapa base no compite visualmente, las rutas resaltadas y paradas numeradas se leen al instante; además convierte la app en una herramienta viva editable por el usuario. | Mapa CARTO Voyager/OSM enmarcado sobre fondo `#F3F5F4` con controles propios `48×48px` (sin botones chicos de `30×30px`), selección bidireccional entre el explorador de las 3 casillas SAETA y el mapa, y pestaña **Cargar datos** para importar JSON/GeoJSON/CSV con plantillas descargables. |

## Desglose por los 4 Ejes Obligatorios
1. **Tipografía gigante y jerarquía display:** Sin hero marketing de relleno, el salto tipográfico se concentra en los datos que decide el pasajero: duración total en cifra grande (`24px–32px` tabular), código de ramal (`1A`, `TNS`, `7E`) y títulos de vista claros (`Bricolage Grotesque`).
2. **Recursos gráficos y composición:** Asimetría operativa de 2 zonas en escritorio (`440px` panel de decisión + resto en mapa vivo a pantalla completa). Pines circulares limpios (`A` origen, `B` destino, `T` transbordo, `P` parada) y diferenciación por estilo de trazo (sólido para bus, punteado para caminata).
3. **Mecánicas de navegación e interacción:** Scroll horizontal nativo en los atajos de viajes frecuentes de Salta, acordeón de 3 niveles exactos (`Categoría SAETA → Corredor / Localidad → Sub-ramal`), selección directa sobre el mapa ("Elegir en mapa") y cambio de vista en móvil (`Viaje | Mapa | Líneas | Datos`) conservando el estado de búsqueda y ruta activa.
4. **Jerarquía visual, ritmo y espacio negativo:** Filas separadas por divisores `1px` (`#CFD9D4`) en vez de cajas anidadas, padding lateral `16px` en móvil y `20px` en panel escritorio, aire alrededor de las cifras clave y atribución legal compacta pero legible (`12px`) al pie del mapa.

## Elementos que NO copiamos
- No usamos los logotipos, rojos ni tipografía propietaria de SBB.
- No copiamos el verde brillante, ilustraciones ni tarjetas de marketing de Transit App.
- No copiamos el estilo de landing ni el editor GIS completo de Felt.
- Prohibidos degradados morados/IA, tríos de tarjetas idénticas con íconos circulares y azules genéricos por defecto.
