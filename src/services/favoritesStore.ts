import type { FavoriteTrip, NamedPlace } from '../types/transit';
import type { NativeMapThemeId } from '../map/mapThemes';

const FAVORITES_STORAGE_KEY = 'salta_en_bus_favorites_v1';
const RECENTS_STORAGE_KEY = 'salta_en_bus_recents_v1';
const MAP_THEME_STORAGE_KEY = 'salta_en_bus_map_theme_v1';
const MAX_FAVORITES = 12;
const MAX_RECENTS = 5;

const VALID_MAP_THEMES: readonly NativeMapThemeId[] = ['streets', 'barrios', 'contrast'];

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

export function loadRecentPlaces(): NamedPlace[] {
  try {
    const raw = localStorage.getItem(RECENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidPlace).slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

export function recordRecentPlace(place: NamedPlace): NamedPlace[] {
  const trimmedLabel = place.label.trim();
  const normalizedLabel = trimmedLabel.toLowerCase();
  if (
    !trimmedLabel ||
    place.id.startsWith('gps-') ||
    normalizedLabel === 'mi ubicación actual' ||
    normalizedLabel === 'mi ubicacion actual'
  ) {
    return loadRecentPlaces();
  }

  const existing = loadRecentPlaces();
  const cleaned: NamedPlace = {
    id: place.id,
    label: trimmedLabel,
    subtitle: place.subtitle,
    lat: place.lat,
    lng: place.lng,
  };
  const next = [
    cleaned,
    ...existing.filter(
      (item) =>
        item.id !== cleaned.id &&
        item.label.trim().toLowerCase() !== normalizedLabel
    ),
  ].slice(0, MAX_RECENTS);

  try {
    localStorage.setItem(RECENTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota restrictions safely.
  }
  return next;
}

export function loadMapTheme(): NativeMapThemeId {
  try {
    const raw = localStorage.getItem(MAP_THEME_STORAGE_KEY);
    if (raw && (VALID_MAP_THEMES as readonly string[]).includes(raw)) {
      return raw as NativeMapThemeId;
    }
  } catch {
    // Ignore storage access errors safely.
  }
  return 'streets';
}

export function saveMapTheme(theme: NativeMapThemeId): void {
  try {
    localStorage.setItem(MAP_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota restrictions safely.
  }
}
