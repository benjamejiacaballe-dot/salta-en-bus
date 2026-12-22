import L from 'leaflet';
import type { VectorTile, VectorTileFeature } from '@mapbox/vector-tile';
import {
  getRoadWidth,
  MAP_THEMES,
  ROAD_DRAW_ORDER,
  type MapThemeSpec,
  type NativeMapThemeId,
  type RoadClassKey,
} from './mapThemes';
import { loadOfflineTile } from './tileStore';

const TILE_SIZE = 256;

function normalizeRoadClass(raw: unknown, subclass: unknown): RoadClassKey | 'rail' | 'aerialway' | null {
  const cls = String(raw || '');
  const sub = String(subclass || '');

  if (cls === 'rail' || cls === 'transit') return 'rail';
  if (cls === 'aerialway') return 'aerialway';
  if (cls === 'motorway' || cls === 'motorway_construction') return 'motorway';
  if (cls === 'trunk' || cls === 'trunk_construction') return 'trunk';
  if (cls === 'primary' || cls === 'primary_construction') return 'primary';
  if (cls === 'secondary' || cls === 'secondary_construction') return 'secondary';
  if (cls === 'tertiary' || cls === 'tertiary_construction') return 'tertiary';
  if (cls === 'minor' || cls === 'minor_construction' || cls === 'residential' || cls === 'unclassified') {
    return 'minor';
  }
  if (cls === 'service') return 'service';
  if (cls === 'raceway') return 'raceway';
  if (cls === 'path') {
    if (sub === 'pedestrian') return 'pedestrian';
    return 'path';
  }
  if (cls === 'pedestrian') return 'pedestrian';
  return null;
}

function traceRings(
  ctx: CanvasRenderingContext2D,
  rings: Array<Array<{ x: number; y: number }>>,
  extent: number,
  offsetX: number,
  offsetY: number,
  scale: number,
  close: boolean
): void {
  const invExt = 1 / extent;
  const pxScale = scale * TILE_SIZE;
  ctx.beginPath();
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    if (ring.length < (close ? 3 : 2)) continue;
    for (let i = 0; i < ring.length; i++) {
      const x = (ring[i].x * invExt - offsetX) * pxScale;
      const y = (ring[i].y * invExt - offsetY) * pxScale;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    if (close) ctx.closePath();
  }
}

function drawPolygonFeature(
  ctx: CanvasRenderingContext2D,
  feature: VectorTileFeature,
  extent: number,
  offsetX: number,
  offsetY: number,
  scale: number,
  fill: string,
  stroke?: string,
  strokeWidth = 0.6
): void {
  const rings = feature.loadGeometry();
  traceRings(ctx, rings, extent, offsetX, offsetY, scale, true);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();
  }
}

function drawLineFeature(
  ctx: CanvasRenderingContext2D,
  feature: VectorTileFeature,
  extent: number,
  offsetX: number,
  offsetY: number,
  scale: number
): void {
  const rings = feature.loadGeometry();
  traceRings(ctx, rings, extent, offsetX, offsetY, scale, false);
  ctx.stroke();
}

function renderTileCanvas(
  canvas: HTMLCanvasElement,
  tile: VectorTile,
  theme: MapThemeSpec,
  zoom: number,
  offsetX: number,
  offsetY: number,
  scale: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);

  // Base land fill
  ctx.fillStyle = theme.land;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  // Clip strictly to tile rect to prevent stray thick caps painting outside seam
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.clip();

  // 1. Landuse polygons
  const landuseLayer = tile.layers.landuse;
  if (landuseLayer) {
    const ext = landuseLayer.extent || 4096;
    for (let i = 0; i < landuseLayer.length; i++) {
      const f = landuseLayer.feature(i);
      if (f.type !== 3) continue;
      const cls = String(f.properties.class || '');
      const color = (theme.landuse as Record<string, string>)[cls];
      if (!color) continue;
      drawPolygonFeature(ctx, f, ext, offsetX, offsetY, scale, color);
    }
  }

  // 2. Landcover & park polygons
  const landcoverLayer = tile.layers.landcover;
  if (landcoverLayer) {
    const ext = landcoverLayer.extent || 4096;
    for (let i = 0; i < landcoverLayer.length; i++) {
      const f = landcoverLayer.feature(i);
      if (f.type !== 3) continue;
      const cls = String(f.properties.class || '');
      const sub = String(f.properties.subclass || '');
      let color: string | null = null;
      if (cls === 'wood') color = theme.landcover.wood;
      else if (sub === 'park' || cls === 'park') color = theme.landcover.park;
      else if (sub === 'garden') color = theme.landcover.garden;
      else if (sub === 'recreation_ground') color = theme.landcover.recreation_ground;
      else if (cls === 'grass') color = theme.landcover.grass;
      else if (cls === 'scrub') color = theme.landcover.scrub;
      if (!color) continue;
      drawPolygonFeature(ctx, f, ext, offsetX, offsetY, scale, color);
    }
  }

  const parkLayer = tile.layers.park;
  if (parkLayer && zoom <= 13) {
    const ext = parkLayer.extent || 4096;
    for (let i = 0; i < parkLayer.length; i++) {
      const f = parkLayer.feature(i);
      if (f.type !== 3) continue;
      ctx.save();
      ctx.globalAlpha = 0.25;
      drawPolygonFeature(ctx, f, ext, offsetX, offsetY, scale, theme.landcover.park);
      ctx.restore();
    }
  }

  // 3. Aeroway polygons & lines
  const aeroLayer = tile.layers.aeroway;
  if (aeroLayer) {
    const ext = aeroLayer.extent || 4096;
    for (let i = 0; i < aeroLayer.length; i++) {
      const f = aeroLayer.feature(i);
      const cls = String(f.properties.class || '');
      if (f.type === 3) {
        const fill =
          cls === 'apron'
            ? theme.aeroway.apron
            : cls === 'aerodrome'
              ? theme.aeroway.aerodrome
              : cls === 'runway'
                ? theme.aeroway.runway
                : null;
        if (fill) drawPolygonFeature(ctx, f, ext, offsetX, offsetY, scale, fill);
      } else if (f.type === 2) {
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'round';
        if (cls === 'runway') {
          ctx.strokeStyle = theme.aeroway.runway;
          ctx.lineWidth = Math.max(4, (zoom - 10) * 2.5);
          drawLineFeature(ctx, f, ext, offsetX, offsetY, scale);
        } else if (cls === 'taxiway') {
          ctx.strokeStyle = theme.aeroway.taxiway;
          ctx.lineWidth = Math.max(1.5, (zoom - 11) * 1.1);
          drawLineFeature(ctx, f, ext, offsetX, offsetY, scale);
        }
      }
    }
  }

  // 4. Water polygons & waterways
  const waterLayer = tile.layers.water;
  if (waterLayer) {
    const ext = waterLayer.extent || 4096;
    for (let i = 0; i < waterLayer.length; i++) {
      const f = waterLayer.feature(i);
      if (f.type !== 3) continue;
      if (f.properties.class === 'swimming_pool' && zoom < 15) continue;
      drawPolygonFeature(
        ctx,
        f,
        ext,
        offsetX,
        offsetY,
        scale,
        theme.water,
        zoom >= 12 ? theme.waterStroke : undefined,
        0.5
      );
    }
  }

  const waterwayLayer = tile.layers.waterway;
  if (waterwayLayer) {
    const ext = waterwayLayer.extent || 4096;
    ctx.strokeStyle = theme.waterway;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < waterwayLayer.length; i++) {
      const f = waterwayLayer.feature(i);
      if (f.type !== 2) continue;
      const cls = String(f.properties.class || '');
      if (f.properties.brunnel === 'tunnel') continue;
      if ((cls === 'stream' || cls === 'drain' || cls === 'ditch') && zoom < 13) continue;
      ctx.lineWidth =
        cls === 'river'
          ? zoom >= 14
            ? 3.2
            : 2.0
          : cls === 'canal'
            ? zoom >= 14
              ? 1.9
              : 1.2
            : 0.9;
      drawLineFeature(ctx, f, ext, offsetX, offsetY, scale);
    }
  }

  // 5. Buildings at high zoom (z >= 14)
  const buildingLayer = tile.layers.building;
  if (buildingLayer && zoom >= 14) {
    const ext = buildingLayer.extent || 4096;
    for (let i = 0; i < buildingLayer.length; i++) {
      const f = buildingLayer.feature(i);
      if (f.type !== 3) continue;
      drawPolygonFeature(
        ctx,
        f,
        ext,
        offsetX,
        offsetY,
        scale,
        theme.building,
        zoom >= 15 ? theme.buildingStroke : undefined,
        0.5
      );
    }
  }

  // 6. Transportation: bucket features, draw ALL casings then ALL fills so intersections fuse cleanly
  const transLayer = tile.layers.transportation;
  if (transLayer) {
    const ext = transLayer.extent || 4096;
    const buckets: Record<RoadClassKey, VectorTileFeature[]> = {
      path: [],
      service: [],
      pedestrian: [],
      raceway: [],
      minor: [],
      tertiary: [],
      secondary: [],
      primary: [],
      trunk: [],
      motorway: [],
    };
    const rails: VectorTileFeature[] = [];
    const aerials: VectorTileFeature[] = [];

    for (let i = 0; i < transLayer.length; i++) {
      const f = transLayer.feature(i);
      if (f.type !== 2) continue;
      if (f.properties.brunnel === 'tunnel' && f.properties.class !== 'rail') {
        continue;
      }
      const cls = normalizeRoadClass(f.properties.class, f.properties.subclass);
      if (!cls) continue;
      if (cls === 'rail') {
        if (zoom >= 12) rails.push(f);
      } else if (cls === 'aerialway') {
        if (zoom >= 12) aerials.push(f);
      } else {
        buckets[cls].push(f);
      }
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Pass A: casings
    for (const roadClass of ROAD_DRAW_ORDER) {
      const feats = buckets[roadClass];
      if (feats.length === 0) continue;
      const w = getRoadWidth(roadClass, zoom);
      const paint = theme.roads[roadClass];
      if (w.casing <= 0 || paint.casing === 'transparent') continue;
      ctx.strokeStyle = paint.casing;
      ctx.lineWidth = w.casing;
      ctx.beginPath();
      const invExt = 1 / ext;
      const pxScale = scale * TILE_SIZE;
      for (let i = 0; i < feats.length; i++) {
        const rings = feats[i].loadGeometry();
        for (let r = 0; r < rings.length; r++) {
          const ring = rings[r];
          if (ring.length < 2) continue;
          for (let j = 0; j < ring.length; j++) {
            const x = (ring[j].x * invExt - offsetX) * pxScale;
            const y = (ring[j].y * invExt - offsetY) * pxScale;
            if (j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        }
      }
      ctx.stroke();
    }

    // Pass B: fills
    for (const roadClass of ROAD_DRAW_ORDER) {
      const feats = buckets[roadClass];
      if (feats.length === 0) continue;
      const w = getRoadWidth(roadClass, zoom);
      const paint = theme.roads[roadClass];
      if (w.fill <= 0) continue;
      ctx.strokeStyle = paint.fill;
      ctx.lineWidth = w.fill;
      if (roadClass === 'path') {
        ctx.setLineDash([2.5, 3]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      const invExt = 1 / ext;
      const pxScale = scale * TILE_SIZE;
      for (let i = 0; i < feats.length; i++) {
        const rings = feats[i].loadGeometry();
        for (let r = 0; r < rings.length; r++) {
          const ring = rings[r];
          if (ring.length < 2) continue;
          for (let j = 0; j < ring.length; j++) {
            const x = (ring[j].x * invExt - offsetX) * pxScale;
            const y = (ring[j].y * invExt - offsetY) * pxScale;
            if (j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        }
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Rail
    if (rails.length > 0) {
      ctx.strokeStyle = theme.roads.rail;
      ctx.lineWidth = zoom >= 14 ? 1.4 : 1.0;
      ctx.setLineDash([5, 4]);
      for (const f of rails) {
        drawLineFeature(ctx, f, ext, offsetX, offsetY, scale);
      }
      ctx.setLineDash([]);
    }

    // Teleférico San Bernardo aerialway
    if (aerials.length > 0) {
      ctx.strokeStyle = theme.roads.aerialway;
      ctx.lineWidth = zoom >= 14 ? 1.8 : 1.2;
      ctx.setLineDash([4, 3]);
      for (const f of aerials) {
        drawLineFeature(ctx, f, ext, offsetX, offsetY, scale);
      }
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}

export class SaltaVectorTileLayer extends L.GridLayer {
  private themeId: NativeMapThemeId;

  constructor(themeId: NativeMapThemeId = 'streets', options?: L.GridLayerOptions) {
    super({
      tileSize: TILE_SIZE,
      minZoom: 10,
      maxZoom: 18,
      keepBuffer: 3,
      updateWhenIdle: false,
      updateWhenZooming: false,
      ...options,
    });
    this.themeId = themeId;
  }

  setTheme(nextTheme: NativeMapThemeId): void {
    if (this.themeId === nextTheme) return;
    this.themeId = nextTheme;
    this.redraw();
  }

  override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const canvas = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = TILE_SIZE * dpr;
    canvas.height = TILE_SIZE * dpr;
    canvas.style.width = `${TILE_SIZE}px`;
    canvas.style.height = `${TILE_SIZE}px`;
    canvas.dataset.saltaTile = `${coords.z}/${coords.x}/${coords.y}`;

    const theme = MAP_THEMES[this.themeId];
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = theme.land;
      ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    }

    const requestTheme = this.themeId;
    loadOfflineTile(coords.z, coords.x, coords.y)
      .then((res) => {
        if (!res || !res.tile) {
          done(undefined, canvas);
          return;
        }
        const activeTheme = MAP_THEMES[this.themeId === requestTheme ? requestTheme : this.themeId];
        const subScale = 1 << res.dz;
        const offsetX = (coords.x - (res.srcX << res.dz)) / subScale;
        const offsetY = (coords.y - (res.srcY << res.dz)) / subScale;
        renderTileCanvas(
          canvas,
          res.tile,
          activeTheme,
          coords.z,
          offsetX,
          offsetY,
          subScale
        );
        done(undefined, canvas);
      })
      .catch(() => {
        done(undefined, canvas);
      });

    return canvas;
  }
}
