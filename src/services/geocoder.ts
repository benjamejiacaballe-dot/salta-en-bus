import type { BusBranch, NamedPlace } from '../types/transit';
import { SALTA_LANDMARKS } from '../data/saltaLandmarks';
import { SALTA_STREET_INDEX } from '../data/saltaStreetIndex';

export interface PlaceSuggestion extends NamedPlace {
  source: 'landmark' | 'stop' | 'local-map' | 'osm';
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const r = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestOfflinePlace(
  lat: number,
  lng: number
): { label: string; subtitle: string } {
  let bestLabel = `Punto en mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  let bestArea = 'Salta Capital';
  let bestDist = Infinity;

  for (const lm of SALTA_LANDMARKS) {
    const d = haversineMeters(lat, lng, lm.lat, lm.lng);
    if (d < bestDist) {
      bestDist = d;
      bestLabel = d < 180 ? lm.name : `Cerca de ${lm.name}`;
      bestArea = lm.area;
    }
  }

  for (const item of SALTA_STREET_INDEX) {
    const d = haversineMeters(lat, lng, item.lat, item.lng);
    if (d < bestDist) {
      bestDist = d;
      bestLabel = item.kind === 'street' ? item.name : `Cerca de ${item.name}`;
      bestArea = item.area;
    }
  }

  if (bestDist > 2500) {
    return {
      label: `Punto en mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      subtitle: 'Área Metropolitana de Salta',
    };
  }

  return {
    label: bestLabel,
    subtitle: `${bestArea} · ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
  };
}

export function searchLocalPlaces(
  query: string,
  branches: BusBranch[],
  limit = 8
): PlaceSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return SALTA_LANDMARKS.slice(0, limit).map((l) => ({
      id: l.id,
      label: l.name,
      subtitle: l.area,
      lat: l.lat,
      lng: l.lng,
      source: 'landmark',
    }));
  }

  const results: PlaceSuggestion[] = [];
  const seen = new Set<string>();

  for (const l of SALTA_LANDMARKS) {
    const haystack = `${l.name} ${l.area} ${l.aliases.join(' ')}`.toLowerCase();
    if (haystack.includes(q)) {
      results.push({
        id: l.id,
        label: l.name,
        subtitle: l.area,
        lat: l.lat,
        lng: l.lng,
        source: 'landmark',
      });
      seen.add(l.name.toLowerCase());
      if (results.length >= limit) return results;
    }
  }

  for (const branch of branches) {
    for (const stop of branch.stops) {
      const hay = `${stop.name} ${stop.street || ''} ${branch.code}`.toLowerCase();
      if (hay.includes(q) && !seen.has(stop.name.toLowerCase())) {
        results.push({
          id: stop.id,
          label: stop.name,
          subtitle: `Parada · ${branch.code} (${branch.corridorName})`,
          lat: stop.lat,
          lng: stop.lng,
          source: 'stop',
        });
        seen.add(stop.name.toLowerCase());
        if (results.length >= limit) return results;
      }
    }
  }

  for (const item of SALTA_STREET_INDEX) {
    const hay = `${item.name} ${item.area}`.toLowerCase();
    if (hay.includes(q) && !seen.has(item.name.toLowerCase())) {
      results.push({
        id: `local-${item.kind}-${item.lat}-${item.lng}`,
        label: item.name,
        subtitle: item.area,
        lat: item.lat,
        lng: item.lng,
        source: 'local-map',
      });
      seen.add(item.name.toLowerCase());
      if (results.length >= limit) return results;
    }
  }

  return results;
}

export async function searchRemoteSaltaAddress(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 4) return [];
  const params = new URLSearchParams({
    q: `${trimmed}, Salta, Argentina`,
    format: 'json',
    limit: '4',
    bounded: '1',
    viewbox: '-65.68,-24.55,-65.30,-25.05',
    'accept-language': 'es',
  });
  try {
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
    }>;
    return data
      .map((item) => {
        const parts = item.display_name.split(',').map((s) => s.trim());
        return {
          id: `osm-${item.place_id}`,
          label: parts.slice(0, 2).join(', '),
          subtitle: parts.slice(2, 4).join(' · ') || 'Salta, Argentina',
          lat: Number(item.lat),
          lng: Number(item.lon),
          source: 'osm' as const,
        };
      })
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  } catch {
    return [];
  }
}

export async function reverseGeocodeSalta(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<{ label: string; subtitle: string } | null> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'json',
    zoom: '17',
    'accept-language': 'es',
  });
  try {
    const resp = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      address?: {
        road?: string;
        house_number?: string;
        neighbourhood?: string;
        suburb?: string;
        quarter?: string;
        city?: string;
      };
      name?: string;
    };
    const addr = data.address;
    if (!addr) return null;
    const streetPart = addr.road
      ? addr.house_number
        ? `${addr.road} ${addr.house_number}`
        : addr.road
      : data.name;
    if (!streetPart) return null;
    const areaPart = addr.neighbourhood || addr.suburb || addr.quarter || addr.city || 'Salta';
    return {
      label: streetPart,
      subtitle: `${areaPart} · ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    };
  } catch {
    return null;
  }
}
