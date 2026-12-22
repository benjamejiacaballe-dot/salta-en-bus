import fs from 'node:fs';
import path from 'node:path';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const ROOT = '/home/antigravity/salta-buses';
const DATA_PATH = path.join(ROOT, 'public/data/saeta-official.json');
const TILES_DIR = path.join(ROOT, 'public/map-tiles/14');
const Z = 14;

const GENERIC_RE = /^(parada\s*\d+|punto\s*\d+|p\d+|placemark|parada\s*saeta|sin\s*nombre|linea:?|l[ií]nea:?|parada:?|calle\s*[çc]\??|)$/i;

function deg2tile(lat, lng, z) {
  const latRad = (lat * Math.PI) / 180;
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n);
  return [x, y];
}

function latLngToTilePt(lat, lng, tx, ty, ext, z) {
  const latRad = (lat * Math.PI) / 180;
  const n = 2 ** z;
  const gx = (((lng + 180) / 360) * n - tx) * ext;
  const gy = (((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n - ty) * ext;
  return [gx, gy];
}

function distToSegSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return (px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2;
}

const tileCache = new Map();
function getTileStreets(tx, ty) {
  const key = `${tx}/${ty}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const file = path.join(TILES_DIR, String(tx), `${ty}.mvt`);
  if (!fs.existsSync(file)) {
    tileCache.set(key, null);
    return null;
  }
  const buf = fs.readFileSync(file);
  if (buf.byteLength === 0) {
    tileCache.set(key, null);
    return null;
  }
  const vt = new VectorTile(new PbfReader(buf));
  const tn = vt.layers.transportation_name;
  if (!tn) {
    tileCache.set(key, { ext: 4096, segs: [] });
    return tileCache.get(key);
  }
  const ext = tn.extent || 4096;
  const segs = [];
  for (let i = 0; i < tn.length; i++) {
    const f = tn.feature(i);
    if (f.type !== 2) continue;
    const name = String(f.properties['name:es'] || f.properties.name || '').trim();
    if (!name || name.length < 3) continue;
    const lines = f.loadGeometry();
    for (const line of lines) {
      if (line.length < 2) continue;
      segs.push({ name, line });
    }
  }
  const entry = { ext, segs };
  tileCache.set(key, entry);
  return entry;
}

function findNearestStreets(lat, lng) {
  const [tx, ty] = deg2tile(lat, lng, Z);
  const centerEntry = getTileStreets(tx, ty);
  const ext = centerEntry?.ext || 4096;
  const [gx, gy] = latLngToTilePt(lat, lng, tx, ty, ext, Z);

  // Include neighbor tiles when stop sits close to a tile boundary (< 250 units)
  const tileCoords = [[tx, ty]];
  const edge = 250;
  const dxTiles = gx < edge ? [-1] : gx > ext - edge ? [1] : [];
  const dyTiles = gy < edge ? [-1] : gy > ext - edge ? [1] : [];
  for (const dx of dxTiles) tileCoords.push([tx + dx, ty]);
  for (const dy of dyTiles) tileCoords.push([tx, ty + dy]);
  for (const dx of dxTiles) {
    for (const dy of dyTiles) tileCoords.push([tx + dx, ty + dy]);
  }

  const bestByName = new Map();
  for (const [cx, cy] of tileCoords) {
    const entry = getTileStreets(cx, cy);
    if (!entry || entry.segs.length === 0) continue;
    const [ptX, ptY] = latLngToTilePt(lat, lng, cx, cy, entry.ext, Z);
    for (const s of entry.segs) {
      let minD = Infinity;
      for (let i = 0; i < s.line.length - 1; i++) {
        const d = distToSegSq(ptX, ptY, s.line[i].x, s.line[i].y, s.line[i + 1].x, s.line[i + 1].y);
        if (d < minD) minD = d;
      }
      const prev = bestByName.get(s.name);
      if (prev === undefined || minD < prev) bestByName.set(s.name, minD);
    }
  }
  return [...bestByName.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, 2)
    .map(([name, dSq]) => ({ name, d: Math.sqrt(dSq) }));
}

const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
let totalStops = 0;
let renamed = 0;
let unnamedBefore = 0;
let unnamedAfter = 0;

for (const branch of raw.branches) {
  for (const stop of branch.stops) {
    totalStops++;
    const curName = String(stop[1] || '').trim();
    const needsEnrich = GENERIC_RE.test(curName) || curName.includes('?');
    if (!needsEnrich) continue;
    unnamedBefore++;
    const lat = stop[2];
    const lng = stop[3];
    const near = findNearestStreets(lat, lng);
    if (near.length >= 2 && near[1].d < 95 && near[0].name.toLowerCase() !== near[1].name.toLowerCase()) {
      stop[1] = `${near[0].name} y ${near[1].name}`;
      renamed++;
    } else if (near.length >= 1 && near[0].d < 220) {
      stop[1] = `Parada sobre ${near[0].name}`;
      renamed++;
    } else {
      const num = stop[0].split('-s').pop();
      stop[1] = `${branch.code} · Sector ${num}`;
      unnamedAfter++;
    }
  }
}

fs.writeFileSync(DATA_PATH, JSON.stringify(raw), 'utf8');
const sz = fs.statSync(DATA_PATH).size;
console.log(
  `Enriched stops: total=${totalStops} genericBefore=${unnamedBefore} renamedFromOSM=${renamed} fallbackLabel=${unnamedAfter} size=${(sz / 1024).toFixed(1)}KB`
);
