import type { BusBranch, BusStop } from '../types/transit';

function isRoughlyStraight(branch: BusBranch): boolean {
  if (!branch.path || branch.path.length < 2) return true;
  if (branch.path.length <= branch.stops.length + 1) return true;
  return false;
}

export async function fetchOnlineBranchStreetPath(
  stops: BusStop[],
  signal?: AbortSignal
): Promise<[number, number][] | null> {
  const valid = stops.filter(
    (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng)
  );
  if (valid.length < 2 || valid.length > 40) return null;

  const coords = valid
    .map((s) => `${s.lng.toFixed(6)},${s.lat.toFixed(6)}`)
    .join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=simplified&geometries=geojson`;

  try {
    const resp = await fetch(url, { signal });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      routes?: Array<{
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const raw = data?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(raw) || raw.length < 2) return null;
    return raw.map(([lng, lat]) => [Number(lat), Number(lng)] as [number, number]);
  } catch {
    return null;
  }
}

export async function enrichBranchesWithOnlinePaths(
  branches: BusBranch[],
  timeoutMs = 6000
): Promise<{ updated: BusBranch[]; enrichedCount: number }> {
  const candidates = branches.filter(isRoughlyStraight);
  if (candidates.length === 0) {
    return { updated: [], enrichedCount: 0 };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const updated: BusBranch[] = [];
  let enrichedCount = 0;

  try {
    for (const branch of candidates.slice(0, 12)) {
      if (controller.signal.aborted) break;
      const path = await fetchOnlineBranchStreetPath(branch.stops, controller.signal);
      if (path && path.length >= 2) {
        updated.push({ ...branch, path });
        enrichedCount++;
      }
    }
  } finally {
    window.clearTimeout(timer);
  }

  return { updated, enrichedCount };
}
