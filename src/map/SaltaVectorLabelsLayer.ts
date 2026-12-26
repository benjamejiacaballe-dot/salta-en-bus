import L from 'leaflet';
import { resolveSourceTile } from '../data/saltaTileBounds';
import { MAP_THEMES, type NativeMapThemeId } from './mapThemes';
import { getLoadedTileSync, subscribeTileLoaded } from './tileStore';

const LABELS_PANE = 'saltaLabelsPane';
const TILE_SIZE = 256;

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface AnchorLabel {
  name: string;
  lat: number;
  lng: number;
  minZoom: number;
  maxZoom?: number;
  kind: 'natural' | 'water' | 'landmark' | 'airport';
  sub?: string;
}

const SALTA_ANCHOR_LABELS: AnchorLabel[] = [
  // Natural features & rivers
  { name: 'Cerro San Bernardo', lat: -24.7905, lng: -65.3885, minZoom: 12, kind: 'natural' },
  { name: 'Cerro 20 de Febrero', lat: -24.7732, lng: -65.3982, minZoom: 13, kind: 'natural' },
  { name: 'Río Arenales', lat: -24.8112, lng: -65.4368, minZoom: 12, maxZoom: 16, kind: 'water' },
  { name: 'Río Arias', lat: -24.8018, lng: -65.4518, minZoom: 12, maxZoom: 16, kind: 'water' },
  { name: 'Río Vaqueros', lat: -24.7002, lng: -65.4112, minZoom: 12, maxZoom: 16, kind: 'water' },
  { name: 'Río Ancho', lat: -24.8615, lng: -65.4242, minZoom: 12, maxZoom: 16, kind: 'water' },
  { name: 'Río La Caldera', lat: -24.6962, lng: -65.3924, minZoom: 12, maxZoom: 16, kind: 'water' },

  // Key urban anchors
  { name: 'Plaza 9 de Julio', lat: -24.78925, lng: -65.41026, minZoom: 12.5, kind: 'landmark' },
  { name: 'Parque San Martín', lat: -24.7924, lng: -65.4024, minZoom: 13, kind: 'natural' },
  { name: 'Terminal de Ómnibus', lat: -24.79595, lng: -65.40015, minZoom: 13, kind: 'landmark' },
  { name: 'Hosp. San Bernardo', lat: -24.7921, lng: -65.3995, minZoom: 13.5, kind: 'landmark' },
  { name: 'Hosp. Materno Infantil', lat: -24.77216, lng: -65.41562, minZoom: 13, kind: 'landmark' },
  { name: 'Hosp. Papa Francisco', lat: -24.8329, lng: -65.3834, minZoom: 13, kind: 'landmark' },
  { name: 'Teleférico San Bernardo', lat: -24.79176, lng: -65.39706, minZoom: 13.5, kind: 'landmark' },
  { name: 'UCASAL', lat: -24.73924, lng: -65.39239, minZoom: 12, kind: 'landmark' },
  { name: 'UNSa', lat: -24.72656, lng: -65.40753, minZoom: 12, kind: 'landmark' },
  { name: 'Ciudad Judicial', lat: -24.7289, lng: -65.4148, minZoom: 13, kind: 'landmark' },
  { name: 'Parque del Bicentenario', lat: -24.73418, lng: -65.41985, minZoom: 12.5, kind: 'natural' },
  { name: 'Paseo Salta', lat: -24.82998, lng: -65.43146, minZoom: 12.5, kind: 'landmark' },
  { name: 'Estadio Martearena', lat: -24.8208, lng: -65.4192, minZoom: 12.5, kind: 'landmark' },
  { name: 'Balneario Xamena', lat: -24.8089, lng: -65.4288, minZoom: 13, kind: 'natural' },
  { name: 'Centro Cívico Municipal', lat: -24.80471, lng: -65.42075, minZoom: 13.5, kind: 'landmark' },
  { name: 'Plaza Alvarado', lat: -24.78923, lng: -65.42834, minZoom: 13.5, kind: 'landmark' },
  { name: 'Plaza España', lat: -24.77912, lng: -65.43142, minZoom: 13.5, kind: 'landmark' },
  { name: 'Alto NOA Shopping', lat: -24.7753, lng: -65.4055, minZoom: 13.5, kind: 'landmark' },
  { name: 'Grand Bourg', lat: -24.78159, lng: -65.45101, minZoom: 13, kind: 'landmark' },
  { name: 'Aeropuerto Int. de Salta', lat: -24.8559, lng: -65.4862, minZoom: 11.5, maxZoom: 15.5, kind: 'airport' },
  { name: 'Autódromo M. M. de Güemes', lat: -24.8058, lng: -65.3598, minZoom: 12.5, maxZoom: 15.5, kind: 'landmark' },
  { name: 'La Isla', lat: -24.9065, lng: -65.4152, minZoom: 11.5, maxZoom: 15, kind: 'landmark' },
  { name: 'La Silleta', lat: -24.9389, lng: -65.5861, minZoom: 11, maxZoom: 15, kind: 'landmark' },
  { name: 'El Encón', lat: -24.9182, lng: -65.5451, minZoom: 11.5, maxZoom: 15, kind: 'landmark' },
  { name: 'El Carril', lat: -25.0752, lng: -65.4918, minZoom: 11, maxZoom: 15, kind: 'landmark' },
  { name: 'Chicoana', lat: -25.1045, lng: -65.5335, minZoom: 11, maxZoom: 15, kind: 'landmark' },
  { name: 'Coronel Moldes', lat: -25.2797, lng: -65.4792, minZoom: 11, maxZoom: 15, kind: 'landmark' },
];

function normalizeLabelKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function boxesOverlap(a: Box, b: Box, pad = 2): boolean {
  return !(
    a.x2 + pad < b.x1 ||
    a.x1 - pad > b.x2 ||
    a.y2 + pad < b.y1 ||
    a.y1 - pad > b.y2
  );
}

function canPlaceName(
  seen: Map<string, Array<[number, number]>>,
  key: string,
  x: number,
  y: number,
  minRepeatPx: number
): boolean {
  const prev = seen.get(key);
  if (!prev) return true;
  const minSq = minRepeatPx * minRepeatPx;
  for (let i = 0; i < prev.length; i++) {
    const dx = prev[i][0] - x;
    const dy = prev[i][1] - y;
    if (dx * dx + dy * dy < minSq) return false;
  }
  return true;
}

function markNamePlaced(
  seen: Map<string, Array<[number, number]>>,
  key: string,
  x: number,
  y: number
): void {
  const list = seen.get(key);
  if (list) list.push([x, y]);
  else seen.set(key, [[x, y]]);
}

function drawHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  halo: string,
  haloWidth = 3
): void {
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.strokeStyle = halo;
  ctx.lineWidth = haloWidth;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function formatShieldRef(raw: string): { label: string; isRN: boolean } | null {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  const rnMatch = cleaned.match(/^RN(\d+[A-Z]?)$/);
  if (rnMatch) return { label: `RN ${rnMatch[1]}`, isRN: true };
  const rpMatch = cleaned.match(/^RP(\d+[A-Z]?)$/);
  if (rpMatch) return { label: `RP ${rpMatch[1]}`, isRN: false };
  return null;
}

export class SaltaVectorLabelsLayer extends L.Layer {
  private themeId: NativeMapThemeId;
  private canvas: HTMLCanvasElement | null = null;
  private unsubscribeTile: (() => void) | null = null;
  private redrawTimer: number | null = null;
  private mapRef: L.Map | null = null;

  constructor(themeId: NativeMapThemeId = 'streets') {
    super();
    this.themeId = themeId;
  }

  setTheme(nextTheme: NativeMapThemeId): void {
    if (this.themeId === nextTheme) return;
    this.themeId = nextTheme;
    this.scheduleRedraw(0);
  }

  override onAdd(map: L.Map): this {
    this.mapRef = map;
    let pane = map.getPane(LABELS_PANE);
    if (!pane) {
      pane = map.createPane(LABELS_PANE);
      pane.style.zIndex = '250';
      pane.style.pointerEvents = 'none';
      pane.setAttribute('aria-hidden', 'true');
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'salta-vector-labels-canvas';
    canvas.style.position = 'absolute';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.pointerEvents = 'none';
    canvas.style.transformOrigin = '0 0';
    canvas.setAttribute('aria-hidden', 'true');
    pane.appendChild(canvas);
    this.canvas = canvas;

    this.unsubscribeTile = subscribeTileLoaded(() => {
      this.scheduleRedraw(50);
    });

    map.on('move', this.handleMove, this);
    map.on('moveend zoomend resize', this.handleRedrawImmediate, this);
    map.on('zoomanim', this.handleZoomAnim as L.LeafletEventHandlerFn, this);

    this.render();
    return this;
  }

  override onRemove(map: L.Map): this {
    if (this.unsubscribeTile) {
      this.unsubscribeTile();
      this.unsubscribeTile = null;
    }
    if (this.redrawTimer !== null) {
      window.clearTimeout(this.redrawTimer);
      this.redrawTimer = null;
    }
    map.off('move', this.handleMove, this);
    map.off('moveend zoomend resize', this.handleRedrawImmediate, this);
    map.off('zoomanim', this.handleZoomAnim as L.LeafletEventHandlerFn, this);

    if (this.canvas && this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    this.canvas = null;
    this.mapRef = null;
    return this;
  }

  private scheduleRedraw(delayMs: number): void {
    if (this.redrawTimer !== null) {
      if (delayMs === 0) {
        window.clearTimeout(this.redrawTimer);
        this.redrawTimer = null;
      } else {
        return;
      }
    }
    if (delayMs === 0) {
      this.render();
      return;
    }
    this.redrawTimer = window.setTimeout(() => {
      this.redrawTimer = null;
      this.render();
    }, delayMs);
  }

  private handleRedrawImmediate = (): void => {
    this.render();
  };

  private handleMove = (): void => {
    const map = this.mapRef;
    const canvas = this.canvas;
    if (!map || !canvas) return;
    canvas.style.transform = '';
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);
  };

  private handleZoomAnim = (event: L.ZoomAnimEvent): void => {
    const map = this.mapRef;
    const canvas = this.canvas;
    if (!map || !canvas) return;
    const scale = map.getZoomScale(event.zoom);
    const viewHalf = map.getSize().divideBy(2);
    const centerOffset = map
      .project(event.center, event.zoom)
      .subtract(viewHalf)
      .subtract(map.getPixelOrigin().multiplyBy(scale));
    canvas.style.transform = `translate3d(${Math.round(-centerOffset.x)}px, ${Math.round(-centerOffset.y)}px, 0) scale(${scale})`;
  };

  private render(): void {
    const map = this.mapRef;
    const canvas = this.canvas;
    if (!map || !canvas) return;

    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(size.x * dpr);
    const targetH = Math.round(size.y * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
    }

    canvas.style.transform = '';
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);

    const zoom = map.getZoom();
    const integerZoom = Math.floor(zoom);
    const theme = MAP_THEMES[this.themeId];
    const pixelBounds = map.getPixelBounds();
    const boundsMin = pixelBounds.min ?? L.point(0, 0);
    const boundsMax = pixelBounds.max ?? L.point(size.x, size.y);

    const txMin = Math.floor(boundsMin.x / TILE_SIZE);
    const txMax = Math.floor(boundsMax.x / TILE_SIZE);
    const tyMin = Math.floor(boundsMin.y / TILE_SIZE);
    const tyMax = Math.floor(boundsMax.y / TILE_SIZE);

    // Collect unique loaded source tiles covering current viewport
    interface LoadedEntry {
      srcZ: number;
      srcX: number;
      srcY: number;
      tile: NonNullable<ReturnType<typeof getLoadedTileSync>>;
      worldScale: number;
    }
    const seenSrc = new Set<string>();
    const loadedTiles: LoadedEntry[] = [];

    for (let tx = txMin; tx <= txMax; tx++) {
      for (let ty = tyMin; ty <= tyMax; ty++) {
        const spec = resolveSourceTile(integerZoom, tx, ty);
        if (!spec) continue;
        const key = `${spec.srcZ}/${spec.srcX}/${spec.srcY}`;
        if (seenSrc.has(key)) continue;
        seenSrc.add(key);
        const tile = getLoadedTileSync(spec.srcZ, spec.srcX, spec.srcY);
        if (!tile) continue;
        loadedTiles.push({
          srcZ: spec.srcZ,
          srcX: spec.srcX,
          srcY: spec.srcY,
          tile,
          worldScale: TILE_SIZE * Math.pow(2, zoom - spec.srcZ),
        });
      }
    }

    const placed: Box[] = [];
    const seenNames = new Map<string, Array<[number, number]>>();
    const margin = 12;

    const tryPlaceBox = (box: Box, pad = 2): boolean => {
      if (box.x2 < -margin || box.x1 > size.x + margin || box.y2 < -margin || box.y1 > size.y + margin) {
        return false;
      }
      for (let i = 0; i < placed.length; i++) {
        if (boxesOverlap(box, placed[i], pad)) return false;
      }
      placed.push(box);
      return true;
    };

    // 1. Cities, towns, and villages from OSM `place`
    interface PlaceCandidate {
      name: string;
      cls: string;
      rank: number;
      x: number;
      y: number;
    }
    const townCandidates: PlaceCandidate[] = [];
    const barrioCandidates: PlaceCandidate[] = [];

    for (const entry of loadedTiles) {
      const placeLayer = entry.tile.layers.place;
      if (!placeLayer) continue;
      const ext = placeLayer.extent || 4096;
      for (let i = 0; i < placeLayer.length; i++) {
        const f = placeLayer.feature(i);
        if (f.type !== 1) continue;
        const cls = String(f.properties.class || '');
        const name = String(f.properties['name:es'] || f.properties.name || '').trim();
        if (!name) continue;
        const rank = Number(f.properties.rank ?? 30);
        const pt = f.loadGeometry()[0]?.[0];
        if (!pt) continue;
        const x = (entry.srcX + pt.x / ext) * entry.worldScale - boundsMin.x;
        const y = (entry.srcY + pt.y / ext) * entry.worldScale - boundsMin.y;
        if (x < -40 || x > size.x + 40 || y < -24 || y > size.y + 24) continue;

        if (cls === 'city' || cls === 'town' || cls === 'village' || cls === 'hamlet') {
          townCandidates.push({ name, cls, rank, x, y });
        } else if (cls === 'suburb' || cls === 'neighbourhood' || cls === 'quarter') {
          barrioCandidates.push({ name, cls, rank, x, y });
        }
      }
    }

    townCandidates.sort((a, b) => a.rank - b.rank);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const item of townCandidates) {
      if (item.cls === 'city' && zoom > 12.6) continue;
      if (item.cls === 'hamlet' && zoom < 13) continue;
      if ((item.cls === 'town' || item.cls === 'village') && zoom < 10.5) continue;

      const geoKey = `geo:${normalizeLabelKey(item.name)}`;
      if (!canPlaceName(seenNames, geoKey, item.x, item.y, 260)) continue;

      const fontSize =
        item.cls === 'city'
          ? 16
          : item.cls === 'town'
            ? zoom >= 13
              ? 14
              : 13
            : 12;
      ctx.font = `700 ${fontSize}px "Bricolage Grotesque Variable", system-ui, sans-serif`;
      const tw = ctx.measureText(item.name).width;
      const box: Box = {
        x1: item.x - tw / 2,
        y1: item.y - fontSize / 2,
        x2: item.x + tw / 2,
        y2: item.y + fontSize / 2,
      };
      if (!tryPlaceBox(box, 6)) continue;
      markNamePlaced(seenNames, geoKey, item.x, item.y);
      drawHaloText(
        ctx,
        item.name,
        item.x,
        item.y,
        item.cls === 'city' ? theme.labels.city : theme.labels.town,
        theme.labels.halo,
        3.5
      );
    }

    // 2. Highway route shields (`RN 9`, `RN 51`, `RN 68`, `RP 28`, `RP 21`)
    if (zoom >= 11.5) {
      for (const entry of loadedTiles) {
        const tn = entry.tile.layers.transportation_name;
        if (!tn) continue;
        const ext = tn.extent || 4096;
        for (let i = 0; i < tn.length; i++) {
          const f = tn.feature(i);
          if (f.type !== 2) continue;
          const rawRef = String(f.properties.ref || '');
          if (!rawRef) continue;
          const shield = formatShieldRef(rawRef);
          if (!shield) continue;
          const lines = f.loadGeometry();
          const line = lines[0];
          if (!line || line.length < 2) continue;
          const mid = line[Math.floor(line.length / 2)];
          const x = (entry.srcX + mid.x / ext) * entry.worldScale - boundsMin.x;
          const y = (entry.srcY + mid.y / ext) * entry.worldScale - boundsMin.y;
          if (x < 24 || x > size.x - 24 || y < 24 || y > size.y - 24) continue;
          if (!canPlaceName(seenNames, `shield:${shield.label}`, x, y, 220)) continue;

          ctx.font = '700 10px "IBM Plex Mono", ui-monospace, monospace';
          const tw = ctx.measureText(shield.label).width;
          const w = Math.max(30, tw + 10);
          const h = 16;
          const box: Box = { x1: x - w / 2, y1: y - h / 2, x2: x + w / 2, y2: y + h / 2 };
          if (!tryPlaceBox(box, 8)) continue;
          markNamePlaced(seenNames, `shield:${shield.label}`, x, y);

          ctx.fillStyle = shield.isRN ? theme.labels.shieldBgRN : theme.labels.shieldBgRP;
          ctx.strokeStyle = shield.isRN ? theme.labels.shieldBorderRN : theme.labels.shieldBorderRP;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(box.x1, box.y1, w, h, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = shield.isRN ? theme.labels.shieldTextRN : theme.labels.shieldTextRP;
          ctx.fillText(shield.label, x, y + 0.5);
        }
      }
    }

    // 3. Curated Salta anchor landmarks & natural features
    for (const anchor of SALTA_ANCHOR_LABELS) {
      if (zoom < anchor.minZoom) continue;
      if (anchor.maxZoom !== undefined && zoom > anchor.maxZoom) continue;
      const pt = map.latLngToContainerPoint([anchor.lat, anchor.lng]);
      const x = pt.x;
      const y = pt.y;
      if (x < -40 || x > size.x + 40 || y < -20 || y > size.y + 20) continue;

      const geoKey = `geo:${normalizeLabelKey(anchor.name)}`;
      if (!canPlaceName(seenNames, geoKey, x, y, 260)) continue;

      const isWater = anchor.kind === 'water';
      const isNatural = anchor.kind === 'natural';
      const fontSize = isNatural || anchor.kind === 'airport' ? 11.5 : 11;
      const weight = isWater || isNatural ? '600' : '600';
      const style = isWater ? 'italic ' : '';
      ctx.font = `${style}${weight} ${fontSize}px "IBM Plex Sans", system-ui, sans-serif`;
      const tw = ctx.measureText(anchor.name).width;
      const box: Box = {
        x1: x - tw / 2,
        y1: y - fontSize / 2 - 1,
        x2: x + tw / 2,
        y2: y + fontSize / 2 + 1,
      };
      if (!tryPlaceBox(box, 5)) continue;
      markNamePlaced(seenNames, geoKey, x, y);

      const fill = isWater
        ? theme.labels.water
        : isNatural
          ? theme.labels.park
          : theme.labels.landmark;
      drawHaloText(ctx, anchor.name, x, y, fill, theme.labels.halo, 3);
    }

    // 4. Real OSM barrios / neighbourhoods
    if (zoom >= theme.barrioMinZoom) {
      barrioCandidates.sort((a, b) => {
        const score = (cls: string) => (cls === 'suburb' ? 0 : cls === 'quarter' ? 1 : 2);
        return score(a.cls) - score(b.cls) || a.rank - b.rank;
      });
      const maxBarrios = zoom >= 15 ? 42 : theme.barrioBold ? 32 : 24;
      let countBarrios = 0;

      for (const item of barrioCandidates) {
        if (countBarrios >= maxBarrios) break;
        const norm = item.name.toLowerCase().replace(/b[º°]\s*/g, 'b ');
        const geoKey = `geo:${normalizeLabelKey(item.name)}`;
        if (!canPlaceName(seenNames, `barrio:${norm}`, item.x, item.y, 130)) continue;
        if (!canPlaceName(seenNames, geoKey, item.x, item.y, 260)) continue;
        const fontSize = theme.barrioBold ? (zoom >= 14 ? 11.5 : 10.5) : 10.5;
        const display = theme.barrioBold ? item.name.toUpperCase() : item.name;
        ctx.font = `${theme.barrioBold ? 700 : 600} ${fontSize}px "IBM Plex Sans", system-ui, sans-serif`;
        const tw = ctx.measureText(display).width;
        const box: Box = {
          x1: item.x - tw / 2,
          y1: item.y - fontSize / 2,
          x2: item.x + tw / 2,
          y2: item.y + fontSize / 2,
        };
        if (!tryPlaceBox(box, 6)) continue;
        markNamePlaced(seenNames, `barrio:${norm}`, item.x, item.y);
        markNamePlaced(seenNames, geoKey, item.x, item.y);
        countBarrios++;
        drawHaloText(
          ctx,
          display,
          item.x,
          item.y,
          theme.labels.barrio,
          theme.labels.barrioHalo,
          3
        );
      }
    }

    // 5. Rotated OSM road names from `transportation_name`
    interface RoadLabelCandidate {
      name: string;
      cls: string;
      priority: number;
      midX: number;
      midY: number;
      angle: number;
      segLen: number;
    }
    const roadCandidates: RoadLabelCandidate[] = [];

    const roadPriority = (cls: string): { p: number; minZ: number } | null => {
      if (cls === 'motorway' || cls === 'trunk') return { p: 0, minZ: 12 };
      if (cls === 'primary') return { p: 1, minZ: 12.5 };
      if (cls === 'secondary') return { p: 2, minZ: 13 };
      if (cls === 'tertiary') return { p: 3, minZ: 13.5 };
      if (cls === 'minor' || cls === 'pedestrian') return { p: 4, minZ: 14.5 };
      return null;
    };

    for (const entry of loadedTiles) {
      const tn = entry.tile.layers.transportation_name;
      if (!tn) continue;
      const ext = tn.extent || 4096;
      for (let i = 0; i < tn.length; i++) {
        const f = tn.feature(i);
        if (f.type !== 2) continue;
        const cls = String(f.properties.class || '');
        const rule = roadPriority(cls);
        if (!rule || zoom < rule.minZ) continue;
        const name = String(f.properties['name:es'] || f.properties.name || '').trim();
        if (!name || name.length < 3) continue;

        const lines = f.loadGeometry();
        let bestLen = 0;
        let bestMidX = 0;
        let bestMidY = 0;
        let bestAngle = 0;

        for (let l = 0; l < lines.length; l++) {
          const line = lines[l];
          for (let j = 0; j < line.length - 1; j++) {
            const x1 = (entry.srcX + line[j].x / ext) * entry.worldScale - boundsMin.x;
            const y1 = (entry.srcY + line[j].y / ext) * entry.worldScale - boundsMin.y;
            const x2 = (entry.srcX + line[j + 1].x / ext) * entry.worldScale - boundsMin.x;
            const y2 = (entry.srcY + line[j + 1].y / ext) * entry.worldScale - boundsMin.y;
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            if (mx < 16 || mx > size.x - 16 || my < 16 || my > size.y - 16) continue;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy);
            if (len > bestLen) {
              bestLen = len;
              bestMidX = mx;
              bestMidY = my;
              let ang = Math.atan2(dy, dx);
              if (ang > Math.PI / 2) ang -= Math.PI;
              if (ang < -Math.PI / 2) ang += Math.PI;
              bestAngle = ang;
            }
          }
        }

        if (bestLen < 32) continue;
        roadCandidates.push({
          name,
          cls,
          priority: rule.p,
          midX: bestMidX,
          midY: bestMidY,
          angle: bestAngle,
          segLen: bestLen,
        });
      }
    }

    roadCandidates.sort((a, b) => a.priority - b.priority || b.segLen - a.segLen);
    const repeatDist = zoom >= 15 ? 240 : 280;

    for (const rc of roadCandidates) {
      const isMajor = rc.priority <= 2;
      const fontSize = isMajor ? (zoom >= 15 ? 11.5 : 10.5) : zoom >= 16 ? 11 : 10;
      ctx.font = `${isMajor ? 600 : 500} ${fontSize}px "IBM Plex Sans", system-ui, sans-serif`;
      const tw = ctx.measureText(rc.name).width;
      if (rc.segLen < tw * 0.7) continue;

      const norm = rc.name.toLowerCase();
      if (!canPlaceName(seenNames, `road:${norm}`, rc.midX, rc.midY, repeatDist)) continue;

      const cos = Math.abs(Math.cos(rc.angle));
      const sin = Math.abs(Math.sin(rc.angle));
      const hw = (tw * cos + fontSize * sin) / 2;
      const hh = (tw * sin + fontSize * cos) / 2;
      const box: Box = {
        x1: rc.midX - hw,
        y1: rc.midY - hh,
        x2: rc.midX + hw,
        y2: rc.midY + hh,
      };
      if (!tryPlaceBox(box, 3)) continue;
      markNamePlaced(seenNames, `road:${norm}`, rc.midX, rc.midY);

      ctx.save();
      ctx.translate(rc.midX, rc.midY);
      ctx.rotate(rc.angle);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawHaloText(
        ctx,
        rc.name,
        0,
        0,
        isMajor ? theme.labels.roadMajor : theme.labels.roadMinor,
        theme.labels.halo,
        3
      );
      ctx.restore();
    }

    // 6. Key POI labels at z >= 15.5
    if (zoom >= 15.5) {
      ctx.font = '500 10.5px "IBM Plex Sans", system-ui, sans-serif';
      let poiCount = 0;
      for (const entry of loadedTiles) {
        if (poiCount >= 22) break;
        const poiLayer = entry.tile.layers.poi;
        if (!poiLayer) continue;
        const ext = poiLayer.extent || 4096;
        for (let i = 0; i < poiLayer.length; i++) {
          if (poiCount >= 22) break;
          const f = poiLayer.feature(i);
          if (f.type !== 1) continue;
          const cls = String(f.properties.class || '');
          if (cls !== 'hospital' && cls !== 'park' && cls !== 'school' && cls !== 'college') {
            continue;
          }
          const rank = Number(f.properties.rank ?? 99);
          if (rank > 25) continue;
          const name = String(f.properties['name:es'] || f.properties.name || '').trim();
          if (!name || name.length > 34) continue;
          const pt = f.loadGeometry()[0]?.[0];
          if (!pt) continue;
          const x = (entry.srcX + pt.x / ext) * entry.worldScale - boundsMin.x;
          const y = (entry.srcY + pt.y / ext) * entry.worldScale - boundsMin.y;
          if (x < 20 || x > size.x - 20 || y < 16 || y > size.y - 16) continue;
          if (!canPlaceName(seenNames, `poi:${name.toLowerCase()}`, x, y, 110)) continue;

          const tw = ctx.measureText(name).width;
          const box: Box = { x1: x - tw / 2, y1: y - 6, x2: x + tw / 2, y2: y + 6 };
          if (!tryPlaceBox(box, 5)) continue;
          markNamePlaced(seenNames, `poi:${name.toLowerCase()}`, x, y);
          poiCount++;
          drawHaloText(
            ctx,
            name,
            x,
            y,
            cls === 'park' ? theme.labels.park : theme.labels.poi,
            theme.labels.halo,
            2.8
          );
        }
      }
    }
  }
}
