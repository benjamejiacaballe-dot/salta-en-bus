import type { FavoriteTrip, NamedPlace } from '../types/transit';

const FAVORITES_STORAGE_KEY = 'salta_en_bus_favorites_v1';
const MAX_FAVORITES = 12;

function isValidPlace(value: unknown): value is NamedPlace {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<NamedPlace>;
  return (
    typeof p.id === 'string' &&
    typeof p.label === 'string' &&
    p.label.trim().length > 0 &&
    typeof p.lat === 'number' &&
    Number.isFinite(p.lat) &&
    typeof p.lng === 'number' &&
    Number.isFinite(p.lng)
  );
}

export function buildFavoriteId(origin: NamedPlace, destination: NamedPlace): string {
  const o = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}`;
  const d = `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
  return `fav:${o}->${d}`;
}

export function loadFavoriteTrips(): FavoriteTrip[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is FavoriteTrip => {
        if (!item || typeof item !== 'object') return false;
        const f = item as Partial<FavoriteTrip>;
        return (
          typeof f.id === 'string' &&
          typeof f.label === 'string' &&
          isValidPlace(f.origin) &&
          isValidPlace(f.destination) &&
          typeof f.createdAt === 'number'
        );
      })
      .slice(0, MAX_FAVORITES);
  } catch {
    return [];
  }
}

export function saveFavoriteTrips(trips: FavoriteTrip[]): void {
  try {
    const bounded = trips.slice(0, MAX_FAVORITES);
    if (bounded.length === 0) {
      localStorage.removeItem(FAVORITES_STORAGE_KEY);
    } else {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(bounded));
    }
  } catch {
    // Ignore storage quota restrictions safely.
  }
}
