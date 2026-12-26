import type {
  BusBranch,
  BusLeg,
  BusStop,
  ComputedRoute,
  GeoPoint,
  RouteLeg,
  RoutePriority,
  WalkLeg,
} from '../types/transit';

const EARTH_RADIUS_M = 6_371_000;
const WALK_SPEED_M_PER_MIN = 75; // 4.5 km/h
const MAX_WALK_STOP_M = 1_200;
const MAX_TRANSFER_WALK_M = 350;
const TRANSFER_PENALTY_MIN = 6;
const STOP_BBOX_LAT = 0.0115; // ~1.28 km
const STOP_BBOX_LNG = 0.013; // ~1.30 km at -24.8 lat
const GRID_CELL_LAT = 0.0022; // ~245 m
const GRID_CELL_LNG = 0.0025; // ~250 m
const MAX_NEAR_BRANCHES = 24;

const BUS_SPEED_M_PER_MIN: Record<BusBranch['category'], number> = {
  urbano: 333, // ~20 km/h average urban speed
  troncal: 380, // ~22.8 km/h trunk avenue priority
  metropolitano: 467, // ~28 km/h interurban corridors
};

interface BranchCacheEntry {
  cumDist: number[];
  totalDist: number;
  isLoop: boolean;
  orderedStops: BusStop[];
}

const branchCache = new WeakMap<BusBranch, BranchCacheEntry>();

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function getBranchMeta(branch: BusBranch): BranchCacheEntry {
  const cached = branchCache.get(branch);
  if (cached) return cached;

  const cumDist: number[] = new Array(branch.path.length).fill(0);
  for (let i = 1; i < branch.path.length; i++) {
    cumDist[i] =
      cumDist[i - 1] +
      haversineMeters(
        { lat: branch.path[i - 1][0], lng: branch.path[i - 1][1] },
        { lat: branch.path[i][0], lng: branch.path[i][1] }
      );
  }
  const totalDist = cumDist.length > 0 ? cumDist[cumDist.length - 1] : 0;
  const isLoop =
    !branch.bidirectional ||
    (branch.path.length >= 4 &&
      haversineMeters(
        { lat: branch.path[0][0], lng: branch.path[0][1] },
        {
          lat: branch.path[branch.path.length - 1][0],
          lng: branch.path[branch.path.length - 1][1],
        }
      ) <= 650);
  const orderedStops = [...branch.stops].sort((a, b) => a.order - b.order);

  const entry: BranchCacheEntry = { cumDist, totalDist, isLoop, orderedStops };
  branchCache.set(branch, entry);
  return entry;
}

function estimateWalkMin(distanceMeters: number): number {
  if (distanceMeters < 20) return 0;
  return Math.max(1, Math.round(distanceMeters / WALK_SPEED_M_PER_MIN));
}

function estimateWaitMin(headwayMin: number): number {
  return Math.max(2, Math.min(12, Math.round(headwayMin / 2)));
}

function pathDistanceMeters(points: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineMeters(
      { lat: points[i - 1][0], lng: points[i - 1][1] },
      { lat: points[i][0], lng: points[i][1] }
    );
  }
  return total;
}

function rideDistanceApprox(
  meta: BranchCacheEntry,
  fromStop: BusStop,
  toStop: BusStop,
  reverse: boolean
): number {
  if (
    !reverse &&
    fromStop.pathIdx !== undefined &&
    toStop.pathIdx !== undefined &&
    meta.cumDist.length >= 2
  ) {
    const fi = Math.max(0, Math.min(meta.cumDist.length - 1, fromStop.pathIdx));
    const ti = Math.max(0, Math.min(meta.cumDist.length - 1, toStop.pathIdx));
    if (ti >= fi) return meta.cumDist[ti] - meta.cumDist[fi];
    if (meta.isLoop) return meta.totalDist - meta.cumDist[fi] + meta.cumDist[ti];
  }
  return haversineMeters(fromStop, toStop) * 1.25;
}

function findClosestVertexIndex(
  points: [number, number][],
  target: GeoPoint,
  startIdx: number
): number {
  let bestIdx = startIdx;
  let bestDist = Infinity;
  for (let i = startIdx; i < points.length; i++) {
    const d = haversineMeters(target, { lat: points[i][0], lng: points[i][1] });
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function sliceBranchPath(
  branch: BusBranch,
  meta: BranchCacheEntry,
  fromStop: BusStop,
  toStop: BusStop,
  reverse: boolean
): [number, number][] {
  if (branch.path.length >= 2) {
    // Fast exact O(1) slice using pre-projected official pathIdx
    if (!reverse && fromStop.pathIdx !== undefined && toStop.pathIdx !== undefined) {
      const maxIdx = branch.path.length - 1;
      const fi = Math.max(0, Math.min(maxIdx, fromStop.pathIdx));
      const ti = Math.max(0, Math.min(maxIdx, toStop.pathIdx));
      if (ti > fi) {
        return [
          [fromStop.lat, fromStop.lng],
          ...branch.path.slice(fi, ti + 1),
          [toStop.lat, toStop.lng],
        ];
      }
      if (fi > ti && meta.isLoop) {
        return [
          [fromStop.lat, fromStop.lng],
          ...branch.path.slice(fi),
          ...branch.path.slice(0, ti + 1),
          [toStop.lat, toStop.lng],
        ];
      }
      if (ti === fi) {
        return [
          [fromStop.lat, fromStop.lng],
          [toStop.lat, toStop.lng],
        ];
      }
    }

    // Fallback for custom user-imported branches without pathIdx
    const directed = reverse ? [...branch.path].reverse() : branch.path;
    const fromIdx = findClosestVertexIndex(directed, fromStop, 0);
    const toIdx = findClosestVertexIndex(directed, toStop, fromIdx);
    const fromDist = haversineMeters(fromStop, {
      lat: directed[fromIdx][0],
      lng: directed[fromIdx][1],
    });
    const toDist = haversineMeters(toStop, {
      lat: directed[toIdx][0],
      lng: directed[toIdx][1],
    });

    if (toIdx > fromIdx && fromDist < 1200 && toDist < 1200) {
      return [
        [fromStop.lat, fromStop.lng],
        ...directed.slice(fromIdx, toIdx + 1),
        [toStop.lat, toStop.lng],
      ];
    }
  }

  return [
    [fromStop.lat, fromStop.lng],
    [toStop.lat, toStop.lng],
  ];
}

function buildBusLeg(
  branch: BusBranch,
  meta: BranchCacheEntry,
  orderedStops: BusStop[],
  fromIdx: number,
  toIdx: number,
  reverse: boolean
): BusLeg {
  const boardStop = orderedStops[fromIdx];
  const alightStop = orderedStops[toIdx];
  const intermediateStops =
    toIdx >= fromIdx
      ? orderedStops.slice(fromIdx + 1, toIdx)
      : [...orderedStops.slice(fromIdx + 1), ...orderedStops.slice(0, toIdx)];
  const stopCount =
    toIdx >= fromIdx
      ? toIdx - fromIdx
      : orderedStops.length - fromIdx + toIdx;
  const path = sliceBranchPath(branch, meta, boardStop, alightStop, reverse);
  const distanceMeters = Math.round(pathDistanceMeters(path));
  const rideMin = Math.max(
    2,
    Math.round(distanceMeters / BUS_SPEED_M_PER_MIN[branch.category])
  );
  const waitMin = estimateWaitMin(branch.headwayMin);
  const lastStopName = orderedStops[orderedStops.length - 1]?.name ?? alightStop.name;
  const directionLabel = meta.isLoop
    ? `Hacia ${alightStop.name}`
    : `Hacia ${lastStopName}`;

  return {
    type: 'bus',
    branchId: branch.id,
    branchCode: branch.code,
    branchName: branch.name,
    corridorName: branch.corridorName,
    category: branch.category,
    directionLabel,
    boardStop,
    alightStop,
    intermediateStops,
    stopCount,
    waitMin,
    rideMin,
    distanceMeters,
    path,
  };
}

function buildWalkLeg(
  fromLabel: string,
  from: GeoPoint,
  toLabel: string,
  to: GeoPoint
): WalkLeg {
  const distanceMeters = Math.round(haversineMeters(from, to));
  return {
    type: 'walk',
    fromLabel,
    toLabel,
    from,
    to,
    distanceMeters,
    durationMin: estimateWalkMin(distanceMeters),
  };
}

interface StopMatch {
  branch: BusBranch;
  meta: BranchCacheEntry;
  orderedStops: BusStop[];
  reverse: boolean;
  index: number;
  stop: BusStop;
  dist: number;
}

function getDirections(
  branch: BusBranch,
  meta: BranchCacheEntry
): { orderedStops: BusStop[]; reverse: boolean }[] {
  if (branch.bidirectional && meta.orderedStops.length >= 2) {
    return [
      { orderedStops: meta.orderedStops, reverse: false },
      { orderedStops: [...meta.orderedStops].reverse(), reverse: true },
    ];
  }
  return [{ orderedStops: meta.orderedStops, reverse: false }];
}

function findNearbyStopMatches(
  point: GeoPoint,
  branches: BusBranch[],
  maxDist: number
): StopMatch[] {
  const matches: StopMatch[] = [];
  for (const branch of branches) {
    const meta = getBranchMeta(branch);
    for (const dir of getDirections(branch, meta)) {
      let best: StopMatch | null = null;
      const stops = dir.orderedStops;
      for (let i = 0; i < stops.length; i++) {
        const stop = stops[i];
        if (
          Math.abs(stop.lat - point.lat) > STOP_BBOX_LAT ||
          Math.abs(stop.lng - point.lng) > STOP_BBOX_LNG
        ) {
          continue;
        }
        const dist = haversineMeters(point, stop);
        if (dist <= maxDist && (!best || dist < best.dist)) {
          best = {
            branch,
            meta,
            orderedStops: stops,
            reverse: dir.reverse,
            index: i,
            stop,
            dist,
          };
        }
      }
      if (best) matches.push(best);
    }
  }
  matches.sort((a, b) => a.dist - b.dist);
  return matches.slice(0, MAX_NEAR_BRANCHES);
}

function makeRoute(
  id: string,
  legs: RouteLeg[],
  transfers: number,
  usesBaseData: boolean
): ComputedRoute {
  let totalMinutes = 0;
  let totalWalkMeters = 0;
  let busStopCount = 0;
  const busCodes: string[] = [];

  for (const leg of legs) {
    if (leg.type === 'walk') {
      totalMinutes += leg.durationMin;
      totalWalkMeters += leg.distanceMeters;
    } else {
      totalMinutes += leg.waitMin + leg.rideMin;
      busStopCount += leg.stopCount;
      busCodes.push(leg.branchCode);
    }
  }
  if (transfers > 0) {
    totalMinutes += transfers * TRANSFER_PENALTY_MIN;
  }

  return {
    id,
    totalMinutes,
    totalWalkMeters,
    transfers,
    busStopCount,
    badgeLabel:
      transfers === 0
        ? 'Directo'
        : transfers === 1
          ? '1 transbordo'
          : `${transfers} transbordos`,
    summaryLine: busCodes.join(' → '),
    legs,
    usesBaseData,
  };
}

function scoreRoute(route: ComputedRoute, priority: RoutePriority): number {
  if (priority === 'direct') {
    return route.transfers * 1000 + route.totalMinutes * 2 + route.totalWalkMeters / 100;
  }
  if (priority === 'least_walk') {
    return route.totalWalkMeters * 3 + route.transfers * 250 + route.totalMinutes * 20;
  }
  return route.totalMinutes * 10 + route.transfers * 12 + route.totalWalkMeters / 120;
}

function cellKey(lat: number, lng: number): string {
  return `${Math.floor(lat / GRID_CELL_LAT)},${Math.floor(lng / GRID_CELL_LNG)}`;
}

export function computeRoutes(
  origin: GeoPoint,
  destination: GeoPoint,
  originLabel: string,
  destinationLabel: string,
  branches: BusBranch[],
  priority: RoutePriority = 'fastest',
  maxResults = 6
): ComputedRoute[] {
  const directDistance = haversineMeters(origin, destination);
  if (directDistance < 120) {
    return [
      {
        id: 'walk-only-short',
        totalMinutes: Math.max(1, estimateWalkMin(directDistance)),
        totalWalkMeters: Math.round(directDistance),
        transfers: 0,
        busStopCount: 0,
        badgeLabel: 'A pie',
        summaryLine: 'Distancia corta',
        legs: [buildWalkLeg(originLabel, origin, destinationLabel, destination)],
        usesBaseData: false,
      },
    ];
  }

  const candidates: ComputedRoute[] = [];
  const seenKeys = new Set<string>();
  const maxWrapDist = Math.max(3500, directDistance * 2.2 + 2000);

  // 1. Direct routes (bbox pre-filtered for instant performance across 69 official branches)
  for (const branch of branches) {
    const meta = getBranchMeta(branch);
    for (const dir of getDirections(branch, meta)) {
      const stops = dir.orderedStops;
      const oList: Array<{ i: number; d: number }> = [];
      const dList: Array<{ j: number; d: number }> = [];

      for (let idx = 0; idx < stops.length; idx++) {
        const s = stops[idx];
        if (
          Math.abs(s.lat - origin.lat) <= STOP_BBOX_LAT &&
          Math.abs(s.lng - origin.lng) <= STOP_BBOX_LNG
        ) {
          const d = haversineMeters(origin, s);
          if (d <= MAX_WALK_STOP_M) oList.push({ i: idx, d });
        }
        if (
          Math.abs(s.lat - destination.lat) <= STOP_BBOX_LAT &&
          Math.abs(s.lng - destination.lng) <= STOP_BBOX_LNG
        ) {
          const d = haversineMeters(s, destination);
          if (d <= MAX_WALK_STOP_M) dList.push({ j: idx, d });
        }
      }

      if (oList.length === 0 || dList.length === 0) continue;

      let bestPair: {
        i: number;
        j: number;
        cost: number;
        walkOrigin: number;
        walkDest: number;
      } | null = null;

      for (let oi = 0; oi < oList.length; oi++) {
        const o = oList[oi];
        for (let di = 0; di < dList.length; di++) {
          const d = dList[di];
          if (o.i === d.j) continue;
          const isWrap = d.j < o.i;
          if (isWrap && (!meta.isLoop || dir.reverse)) continue;
          const rideDist = rideDistanceApprox(meta, stops[o.i], stops[d.j], dir.reverse);
          if (isWrap && rideDist > maxWrapDist) continue;
          const cost = (o.d + d.d) * 4 + rideDist * 0.35;
          if (!bestPair || cost < bestPair.cost) {
            bestPair = { i: o.i, j: d.j, cost, walkOrigin: o.d, walkDest: d.d };
          }
        }
      }

      if (bestPair) {
        const key = `D:${branch.id}:${stops[bestPair.i].id}:${stops[bestPair.j].id}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const legs: RouteLeg[] = [];
        if (bestPair.walkOrigin >= 25) {
          legs.push(buildWalkLeg(originLabel, origin, stops[bestPair.i].name, stops[bestPair.i]));
        }
        legs.push(
          buildBusLeg(branch, meta, stops, bestPair.i, bestPair.j, dir.reverse)
        );
        if (bestPair.walkDest >= 25) {
          legs.push(
            buildWalkLeg(stops[bestPair.j].name, stops[bestPair.j], destinationLabel, destination)
          );
        }
        candidates.push(makeRoute(key, legs, 0, branch.dataStatus === 'base'));
      }
    }
  }

  // 2. Fast 1-transfer routes via spatial grid index
  const originMatches = findNearbyStopMatches(origin, branches, MAX_WALK_STOP_M);
  const destMatches = findNearbyStopMatches(destination, branches, MAX_WALK_STOP_M);

  interface GridEntry {
    dMatch: StopMatch;
    j1: number;
    stop: BusStop;
  }

  const destGrid = new Map<string, GridEntry[]>();
  for (const dMatch of destMatches) {
    for (let j1 = 0; j1 < dMatch.index; j1++) {
      const s = dMatch.orderedStops[j1];
      const ck = cellKey(s.lat, s.lng);
      let list = destGrid.get(ck);
      if (!list) {
        list = [];
        destGrid.set(ck, list);
      }
      list.push({ dMatch, j1, stop: s });
    }
  }

  const bestTransferByPair = new Map<
    string,
    {
      oMatch: StopMatch;
      dMatch: StopMatch;
      i2: number;
      j1: number;
      tDist: number;
      metric: number;
    }
  >();

  for (const oMatch of originMatches) {
    for (let i2 = oMatch.index + 1; i2 < oMatch.orderedStops.length; i2++) {
      const sA = oMatch.orderedStops[i2];
      const ci = Math.floor(sA.lat / GRID_CELL_LAT);
      const cj = Math.floor(sA.lng / GRID_CELL_LNG);

      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const bucket = destGrid.get(`${ci + di},${cj + dj}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const entry = bucket[b];
            if (oMatch.branch.id === entry.dMatch.branch.id) continue;
            const tDist = haversineMeters(sA, entry.stop);
            if (tDist > MAX_TRANSFER_WALK_M) continue;

            const ride1 = rideDistanceApprox(
              oMatch.meta,
              oMatch.stop,
              sA,
              oMatch.reverse
            );
            const ride2 = rideDistanceApprox(
              entry.dMatch.meta,
              entry.stop,
              entry.dMatch.stop,
              entry.dMatch.reverse
            );
            const totalWalk = oMatch.dist + tDist + entry.dMatch.dist;
            const metric = totalWalk * 4 + (ride1 + ride2) * 0.35;
            const pairKey = `${oMatch.branch.id}->${entry.dMatch.branch.id}`;
            const prev = bestTransferByPair.get(pairKey);
            if (!prev || metric < prev.metric) {
              bestTransferByPair.set(pairKey, {
                oMatch,
                dMatch: entry.dMatch,
                i2,
                j1: entry.j1,
                tDist,
                metric,
              });
            }
          }
        }
      }
    }
  }

  for (const [pairKey, best] of bestTransferByPair.entries()) {
    const sBoard1 = best.oMatch.orderedStops[best.oMatch.index];
    const sAlight1 = best.oMatch.orderedStops[best.i2];
    const sBoard2 = best.dMatch.orderedStops[best.j1];
    const sAlight2 = best.dMatch.orderedStops[best.dMatch.index];

    const legs: RouteLeg[] = [];
    if (best.oMatch.dist >= 25) {
      legs.push(buildWalkLeg(originLabel, origin, sBoard1.name, sBoard1));
    }
    legs.push(
      buildBusLeg(
        best.oMatch.branch,
        best.oMatch.meta,
        best.oMatch.orderedStops,
        best.oMatch.index,
        best.i2,
        best.oMatch.reverse
      )
    );
    if (best.tDist >= 20) {
      legs.push(
        buildWalkLeg(`Transbordo en ${sAlight1.name}`, sAlight1, sBoard2.name, sBoard2)
      );
    }
    legs.push(
      buildBusLeg(
        best.dMatch.branch,
        best.dMatch.meta,
        best.dMatch.orderedStops,
        best.j1,
        best.dMatch.index,
        best.dMatch.reverse
      )
    );
    if (best.dMatch.dist >= 25) {
      legs.push(buildWalkLeg(sAlight2.name, sAlight2, destinationLabel, destination));
    }

    candidates.push(
      makeRoute(
        `T:${pairKey}:${sBoard1.id}:${sAlight2.id}`,
        legs,
        1,
        best.oMatch.branch.dataStatus === 'base' ||
          best.dMatch.branch.dataStatus === 'base'
      )
    );
  }

  candidates.sort((a, b) => scoreRoute(a, priority) - scoreRoute(b, priority));

  const finalRoutes: ComputedRoute[] = [];
  const usedSignatures = new Set<string>();
  for (const route of candidates) {
    const sig = route.summaryLine;
    if (usedSignatures.has(sig)) continue;
    usedSignatures.add(sig);
    finalRoutes.push(route);
    if (finalRoutes.length >= maxResults) break;
  }

  if (finalRoutes.length > 0) {
    const bestMin = Math.min(...finalRoutes.map((r) => r.totalMinutes));
    const minWalk = Math.min(...finalRoutes.map((r) => r.totalWalkMeters));
    return finalRoutes.map((route, idx) => {
      let badgeLabel =
        route.transfers === 0
          ? 'Directo'
          : route.transfers === 1
            ? '1 transbordo'
            : `${route.transfers} transbordos`;
      if (idx === 0 && priority === 'fastest' && route.totalMinutes === bestMin) {
        badgeLabel = route.transfers === 0 ? 'Más rápida · Directo' : 'Más rápida';
      } else if (idx === 0 && priority === 'least_walk' && route.totalWalkMeters === minWalk) {
        badgeLabel = 'Menos caminata';
      } else if (idx === 0 && priority === 'direct' && route.transfers === 0) {
        badgeLabel = 'Recomendado · Directo';
      }
      return { ...route, badgeLabel };
    });
  }

  return [];
}
