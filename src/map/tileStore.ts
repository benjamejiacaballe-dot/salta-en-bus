import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { resolveSourceTile } from '../data/saltaTileBounds';

const MAX_CACHE_ENTRIES = 350;

const inFlight = new Map<string, Promise<VectorTile | null>>();
const resolved = new Map<string, VectorTile | null>();
const listeners = new Set<() => void>();

function tileKey(srcZ: number, srcX: number, srcY: number): string {
  return `${srcZ}/${srcX}/${srcY}`;
}

function setResolved(key: string, tile: VectorTile | null): void {
  if (resolved.has(key)) {
    resolved.delete(key);
  }
  resolved.set(key, tile);
  if (resolved.size > MAX_CACHE_ENTRIES) {
    const oldest = resolved.keys().next().value;
    if (oldest !== undefined) {
      resolved.delete(oldest);
    }
  }
}

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors so other listeners still run.
    }
  });
}

export function subscribeTileLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLoadedTileSync(
  srcZ: number,
  srcX: number,
  srcY: number
): VectorTile | null | undefined {
  return resolved.get(tileKey(srcZ, srcX, srcY));
}

export async function loadOfflineTile(
  z: number,
  x: number,
  y: number
): Promise<{ tile: VectorTile | null; srcZ: number; srcX: number; srcY: number; dz: number } | null> {
  const spec = resolveSourceTile(z, x, y);
  if (!spec) return null;

  const key = tileKey(spec.srcZ, spec.srcX, spec.srcY);
  if (resolved.has(key)) {
    return { tile: resolved.get(key) ?? null, ...spec };
  }

  let promise = inFlight.get(key);
  if (!promise) {
    const baseUrl = import.meta.env.BASE_URL || '/';
    const prefix = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const url = `${prefix}map-tiles/${spec.srcZ}/${spec.srcX}/${spec.srcY}.mvt`;

    promise = fetch(url)
      .then(async (resp) => {
        if (!resp.ok) return null;
        const buf = await resp.arrayBuffer();
        if (buf.byteLength === 0) return null;
        return new VectorTile(new PbfReader(new Uint8Array(buf)));
      })
      .then((tile) => {
        setResolved(key, tile);
        inFlight.delete(key);
        notifyListeners();
        return tile;
      })
      .catch(() => {
        setResolved(key, null);
        inFlight.delete(key);
        return null;
      });

    inFlight.set(key, promise);
  }

  const tile = await promise;
  return { tile, ...spec };
}
