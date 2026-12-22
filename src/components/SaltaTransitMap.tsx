import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowLeft,
  Compass,
  Layers,
  Loader2,
  LocateFixed,
  Minus,
  Plus,
  Route,
} from 'lucide-react';
import {
  CATEGORY_META,
  type BusBranch,
  type ComputedRoute,
  type MapPickTarget,
  type NamedPlace,
  type UserLocationPoint,
} from '../types/transit';
import { SALTA_CENTER } from '../data/saltaLandmarks';
import { SALTA_MAP_MAX_BOUNDS } from '../data/saltaTileBounds';
import {
  MAP_THEMES,
  THEME_ORDER,
  type NativeMapThemeId,
} from '../map/mapThemes';
import { SaltaVectorLabelsLayer } from '../map/SaltaVectorLabelsLayer';
import { SaltaVectorTileLayer } from '../map/SaltaVectorTileLayer';

export interface SaltaTransitMapProps {
  origin: NamedPlace | null;
  destination: NamedPlace | null;
  selectedRoute: ComputedRoute | null;
  selectedBranch: BusBranch | null;
  mapPickTarget: MapPickTarget;
  onMapPick: (point: NamedPlace) => void;
  onCancelMapPick: () => void;
  isVisible?: boolean;
  onBackToDetailsMobile?: () => void;
  userLocation?: UserLocationPoint | null;
  isLocatingUser?: boolean;
  onLocateUser?: () => void;
}

const DEFAULT_ZOOM = 13;
const STOP_MERGE_DISTANCE_METERS = 320;
const MIN_BRANCH_PIN_SPACING_PX = 48;
const TOUCH_TARGET_PX = 48;
const WALK_STROKE_OLED = '#9bc0d6';
const SALTA_BOUNDS = L.latLngBounds(SALTA_MAP_MAX_BOUNDS);

const THEME_SHORT_LABEL: Record<NativeMapThemeId, string> = {
  streets: 'Negro puro',
  barrios: 'Barrios',
  contrast: 'Contraste',
};

const walkPathCache = new Map<string, [number, number][]>();

interface PopupContentOptions {
  title: string;
  badge?: { text: string; bg: string; color: string };
  subtitle?: string;
  lines?: string[];
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const earthRadiusMeters = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function createPopupElement(options: PopupContentOptions): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '4px';
  wrap.style.minWidth = '164px';
  wrap.style.maxWidth = '252px';
  wrap.style.fontFamily = '"IBM Plex Sans", system-ui, sans-serif';
  wrap.style.color = '#ffffff';

  if (options.badge) {
    const badgeRow = document.createElement('div');
    const badgeEl = document.createElement('span');
    badgeEl.textContent = options.badge.text;
    badgeEl.style.display = 'inline-block';
    badgeEl.style.padding = '2px 8px';
    badgeEl.style.borderRadius = '9999px';
    badgeEl.style.fontSize = '12px';
    badgeEl.style.fontWeight = '600';
    badgeEl.style.lineHeight = '1.3';
    badgeEl.style.backgroundColor = options.badge.bg;
    badgeEl.style.color = options.badge.color;
    badgeEl.style.fontFamily = '"Bricolage Grotesque", system-ui, sans-serif';
    badgeRow.appendChild(badgeEl);
    wrap.appendChild(badgeRow);
  }

  const titleEl = document.createElement('div');
  titleEl.textContent = options.title;
  titleEl.style.fontSize = '15px';
  titleEl.style.fontWeight = '700';
  titleEl.style.lineHeight = '1.25';
  titleEl.style.color = '#ffffff';
  titleEl.style.fontFamily = '"Bricolage Grotesque", system-ui, sans-serif';
  wrap.appendChild(titleEl);

  if (options.subtitle) {
    const subEl = document.createElement('div');
    subEl.textContent = options.subtitle;
    subEl.style.fontSize = '13px';
    subEl.style.lineHeight = '1.35';
    subEl.style.color = '#b5bdba';
    wrap.appendChild(subEl);
  }

  if (options.lines && options.lines.length > 0) {
    const listEl = document.createElement('div');
    listEl.style.display = 'flex';
    listEl.style.flexDirection = 'column';
    listEl.style.gap = '2px';
    listEl.style.marginTop = '2px';
    for (const line of options.lines) {
      const lineEl = document.createElement('span');
      lineEl.textContent = line;
      lineEl.style.fontSize = '12.5px';
      lineEl.style.lineHeight = '1.35';
      lineEl.style.color = '#b5bdba';
      lineEl.style.fontFamily = '"IBM Plex Mono", ui-monospace, monospace';
      lineEl.style.fontVariantNumeric = 'tabular-nums';
      listEl.appendChild(lineEl);
    }
    wrap.appendChild(listEl);
  }

  return wrap;
}

function createPinIcon(options: {
  label: string;
  badgeSize: number;
  bgColor: string;
  textColor: string;
  borderColor: string;
  borderWidth: number;
  fontSize?: number;
  tabular?: boolean;
  elevated?: boolean;
}): L.DivIcon {
  // Always wrap pins in a 48x48 transparent flex hit area for accessible touch targets.
  const hitArea = document.createElement('div');
  hitArea.style.width = `${TOUCH_TARGET_PX}px`;
  hitArea.style.height = `${TOUCH_TARGET_PX}px`;
  hitArea.style.display = 'flex';
  hitArea.style.alignItems = 'center';
  hitArea.style.justifyContent = 'center';
  hitArea.style.background = 'transparent';
  hitArea.style.cursor = 'pointer';

  const badge = document.createElement('div');
  badge.textContent = options.label;
  badge.style.width = `${options.badgeSize}px`;
  badge.style.height = `${options.badgeSize}px`;
  badge.style.borderRadius = '9999px';
  badge.style.backgroundColor = options.bgColor;
  badge.style.color = options.textColor;
  badge.style.border = `${options.borderWidth}px solid ${options.borderColor}`;
  badge.style.boxSizing = 'border-box';
  badge.style.display = 'flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.fontSize = `${options.fontSize ?? 12}px`;
  badge.style.fontWeight = '700';
  badge.style.lineHeight = '1';
  badge.style.fontFamily = options.tabular
    ? '"IBM Plex Mono", ui-monospace, monospace'
    : '"Bricolage Grotesque", system-ui, sans-serif';
  if (options.tabular) {
    badge.style.fontVariantNumeric = 'tabular-nums';
  }
  badge.style.boxShadow = options.elevated
    ? '0 3px 10px rgba(0, 0, 0, 0.72)'
    : '0 2px 6px rgba(0, 0, 0, 0.6)';

  hitArea.appendChild(badge);

  return L.divIcon({
    className: 'salta-pin',
    html: hitArea,
    iconSize: [TOUCH_TARGET_PX, TOUCH_TARGET_PX],
    iconAnchor: [TOUCH_TARGET_PX / 2, TOUCH_TARGET_PX / 2],
    popupAnchor: [0, -(options.badgeSize / 2)],
  });
}

function createUserLocationIcon(): L.DivIcon {
  const hitArea = document.createElement('div');
  hitArea.style.width = `${TOUCH_TARGET_PX}px`;
  hitArea.style.height = `${TOUCH_TARGET_PX}px`;
  hitArea.style.display = 'flex';
  hitArea.style.alignItems = 'center';
  hitArea.style.justifyContent = 'center';
  hitArea.style.background = 'transparent';
  hitArea.style.cursor = 'pointer';

  const outerDot = document.createElement('div');
  outerDot.style.width = '18px';
  outerDot.style.height = '18px';
  outerDot.style.borderRadius = '9999px';
  outerDot.style.backgroundColor = '#38bdf8';
  outerDot.style.border = '3px solid #ffffff';
  outerDot.style.boxSizing = 'border-box';
  outerDot.style.display = 'flex';
  outerDot.style.alignItems = 'center';
  outerDot.style.justifyContent = 'center';
  outerDot.style.boxShadow = '0 0 0 2px #000000, 0 3px 10px rgba(0, 0, 0, 0.75)';

  const innerCore = document.createElement('div');
  innerCore.style.width = '4px';
  innerCore.style.height = '4px';
  innerCore.style.borderRadius = '9999px';
  innerCore.style.backgroundColor = '#000000';

  outerDot.appendChild(innerCore);
  hitArea.appendChild(outerDot);

  return L.divIcon({
    className: 'salta-pin',
    html: hitArea,
    iconSize: [TOUCH_TARGET_PX, TOUCH_TARGET_PX],
    iconAnchor: [TOUCH_TARGET_PX / 2, TOUCH_TARGET_PX / 2],
    popupAnchor: [0, -10],
  });
}

function collectLatLngs(points: [number, number][]): L.LatLngExpression[] {
  return points.filter(
    ([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng)
  );
}

function projectBranchStops(
  map: L.Map,
  branch: BusBranch,
  layerGroup: L.LayerGroup
): void {
  layerGroup.clearLayers();

  const validStops = branch.stops
    .map((stop, index) => ({
      stop,
      index,
      stopNumber: String(stop.order || index + 1),
      isTerminal: index === 0 || index === branch.stops.length - 1,
    }))
    .filter(
      ({ stop }) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng)
    );

  if (validStops.length === 0) return;

  const firstItem = validStops[0];
  const lastItem = validStops[validStops.length - 1];
  const firstLastDist =
    validStops.length > 1
      ? haversineMeters(
          firstItem.stop.lat,
          firstItem.stop.lng,
          lastItem.stop.lat,
          lastItem.stop.lng
        )
      : Infinity;
  const firstPt = map.latLngToContainerPoint([
    firstItem.stop.lat,
    firstItem.stop.lng,
  ]);
  const lastPt = map.latLngToContainerPoint([
    lastItem.stop.lat,
    lastItem.stop.lng,
  ]);
  const isSameLoopTerminal =
    validStops.length > 1 &&
    (firstLastDist < 60 ||
      (!branch.bidirectional &&
        (firstLastDist < 420 || firstPt.distanceTo(lastPt) < 44)));

  const meta = CATEGORY_META[branch.category];
  const ordered = isSameLoopTerminal
    ? [firstItem, ...validStops.slice(1, validStops.length - 1)]
    : [
        firstItem,
        ...(validStops.length > 1 ? [lastItem] : []),
        ...validStops.slice(1, validStops.length > 1 ? validStops.length - 1 : 1),
      ];

  const placedPoints: L.Point[] = [];

  for (const item of ordered) {
    const { stop, stopNumber, isTerminal } = item;
    const containerPt = map.latLngToContainerPoint([stop.lat, stop.lng]);

    const hasCollision =
      !isTerminal &&
      placedPoints.some(
        (existing) => existing.distanceTo(containerPt) < MIN_BRANCH_PIN_SPACING_PX
      );

    if (hasCollision) {
      L.circleMarker([stop.lat, stop.lng], {
        radius: 4.5,
        fillColor: meta.mapStroke,
        fillOpacity: 1,
        color: '#000000',
        weight: 2,
        opacity: 1,
        interactive: false,
      }).addTo(layerGroup);
      continue;
    }

    placedPoints.push(containerPt);

    const marker = L.marker([stop.lat, stop.lng], {
      icon: createPinIcon({
        label: stopNumber,
        badgeSize: isTerminal ? 30 : 28,
        bgColor: isTerminal ? meta.color : '#0a0a0a',
        textColor: '#ffffff',
        borderColor: isTerminal ? '#000000' : meta.mapStroke,
        borderWidth: 2,
        fontSize: 12,
        tabular: true,
        elevated: isTerminal,
      }),
      zIndexOffset: isTerminal ? 240 : 160,
    }).addTo(layerGroup);

    marker.bindPopup(
      createPopupElement({
        badge: {
          text: `${branch.code} · ${meta.label}`,
          bg: meta.tint,
          color: meta.tintInk,
        },
        title: stop.name,
        subtitle: stop.street || branch.name,
        lines: [
          ...(isSameLoopTerminal && item.index === firstItem.index
            ? ['Inicio y fin del circuito']
            : []),
          `Parada ${stopNumber} de ${branch.stops.length}`,
          `${stop.lat.toFixed(4)}, ${stop.lng.toFixed(4)}`,
        ],
      })
    );
  }
}

function getMobileContextSummary(
  selectedRoute: ComputedRoute | null,
  selectedBranch: BusBranch | null
): string | null {
  if (selectedBranch) {
    const branchLabel = selectedBranch.name.startsWith(selectedBranch.code)
      ? selectedBranch.name
      : `${selectedBranch.code} ${selectedBranch.name}`;
    return `${branchLabel} · ${selectedBranch.stops.length} paradas`;
  }
  if (selectedRoute) {
    const busLegs = selectedRoute.legs.filter((leg) => leg.type === 'bus');
    const codes =
      busLegs.length > 0
        ? busLegs.map((leg) => leg.branchCode).join(' + ')
        : 'A pie';
    const transfersLabel =
      selectedRoute.transfers === 0
        ? 'Directa'
        : selectedRoute.transfers === 1
          ? '1 trasb.'
          : `${selectedRoute.transfers} trasb.`;
    return `${codes} · ${selectedRoute.totalMinutes} min · ${transfersLabel}`;
  }
  return null;
}

export function SaltaTransitMap({
  origin,
  destination,
  selectedRoute,
  selectedBranch,
  mapPickTarget,
  onMapPick,
  onCancelMapPick,
  isVisible = true,
  onBackToDetailsMobile,
  userLocation = null,
  isLocatingUser = false,
  onLocateUser,
}: SaltaTransitMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<SaltaVectorTileLayer | null>(null);
  const labelsLayerRef = useRef<SaltaVectorLabelsLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const branchStopsLayerRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);

  const onMapPickRef = useRef(onMapPick);
  const mapPickTargetRef = useRef(mapPickTarget);
  const selectedBranchRef = useRef<BusBranch | null>(selectedBranch);
  const pendingFitRef = useRef<L.LatLngBounds | null>(null);
  const pendingLocateCenterRef = useRef(false);
  const lastFitKeyRef = useRef<string>('');

  const [themeId, setThemeId] = useState<NativeMapThemeId>('streets');

  useEffect(() => {
    onMapPickRef.current = onMapPick;
  }, [onMapPick]);

  useEffect(() => {
    selectedBranchRef.current = selectedBranch;
  }, [selectedBranch]);

  useEffect(() => {
    mapPickTargetRef.current = mapPickTarget;
    if (mapRef.current) {
      mapRef.current.getContainer().style.cursor =
        mapPickTarget !== null ? 'crosshair' : '';
    }
  }, [mapPickTarget]);

  // Allow Escape key to exit map-pick mode.
  useEffect(() => {
    if (mapPickTarget === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancelMapPick();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mapPickTarget, onCancelMapPick]);

  // Initialize Leaflet map with native offline vector layers once inside container ref.
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: SALTA_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      attributionControl: false,
      minZoom: 11,
      maxZoom: 18,
      maxBounds: SALTA_MAP_MAX_BOUNDS,
      maxBoundsViscosity: 0.85,
    });

    const tileLayer = new SaltaVectorTileLayer('streets').addTo(map);
    const labelsLayer = new SaltaVectorLabelsLayer('streets').addTo(map);
    const routeGroup = L.layerGroup().addTo(map);
    const branchStopsGroup = L.layerGroup().addTo(map);
    const userLocationGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    labelsLayerRef.current = labelsLayer;
    routeLayerRef.current = routeGroup;
    branchStopsLayerRef.current = branchStopsGroup;
    userLocationLayerRef.current = userLocationGroup;

    map.on('click', (event: L.LeafletMouseEvent) => {
      const target = mapPickTargetRef.current;
      if (!target) return;

      const lat = Number(event.latlng.lat.toFixed(5));
      const lng = Number(event.latlng.lng.toFixed(5));
      const targetLabel = target === 'origin' ? 'origen' : 'destino';

      onMapPickRef.current({
        id: `map-${target}-${lat}-${lng}`,
        label: `Punto en mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        subtitle: `Resolviendo calle (${targetLabel})…`,
        lat,
        lng,
      });
    });

    const reprojectStops = () => {
      const currentMap = mapRef.current;
      const currentBranch = selectedBranchRef.current;
      const currentStopsGroup = branchStopsLayerRef.current;
      if (!currentMap || !currentStopsGroup) return;
      if (currentBranch) {
        projectBranchStops(currentMap, currentBranch, currentStopsGroup);
      } else {
        currentStopsGroup.clearLayers();
      }
    };

    const syncResize = () => {
      if (!mapRef.current) return;
      mapRef.current.invalidateSize({ animate: false });
      reprojectStops();
    };

    map.on('zoomend', reprojectStops);
    window.addEventListener('resize', syncResize);

    const resizeObserver = new ResizeObserver(syncResize);
    resizeObserver.observe(container);

    return () => {
      window.removeEventListener('resize', syncResize);
      resizeObserver.disconnect();
      map.off('zoomend', reprojectStops);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      labelsLayerRef.current = null;
      routeLayerRef.current = null;
      branchStopsLayerRef.current = null;
      userLocationLayerRef.current = null;
      pendingFitRef.current = null;
      pendingLocateCenterRef.current = false;
      lastFitKeyRef.current = '';
    };
  }, []);

  // Update native vector tile and label themes without remounting the map.
  useEffect(() => {
    tileLayerRef.current?.setTheme(themeId);
    labelsLayerRef.current?.setTheme(themeId);
  }, [themeId]);

  // Render persistent GPS user location dot & accuracy halo independently of route/branch changes.
  useEffect(() => {
    const map = mapRef.current;
    const group = userLocationLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (
      !userLocation ||
      !Number.isFinite(userLocation.lat) ||
      !Number.isFinite(userLocation.lng)
    ) {
      return;
    }

    const accuracyRadius = Math.min(
      Math.max(userLocation.accuracyMeters || 45, 25),
      250
    );

    L.circle([userLocation.lat, userLocation.lng], {
      radius: accuracyRadius,
      color: '#38bdf8',
      weight: 1,
      fillColor: '#38bdf8',
      fillOpacity: 0.14,
      interactive: false,
    }).addTo(group);

    const userMarker = L.marker([userLocation.lat, userLocation.lng], {
      icon: createUserLocationIcon(),
      zIndexOffset: 340,
    }).addTo(group);

    userMarker.bindPopup(
      createPopupElement({
        badge: { text: 'GPS', bg: '#072230', color: '#7dd3fc' },
        title: 'Tu ubicación actual',
        subtitle: userLocation.accuracyMeters
          ? `Precisión aprox.: ±${Math.round(userLocation.accuracyMeters)} m`
          : 'Posición obtenida por GPS',
        lines: [`${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}`],
      })
    );

    if (
      pendingLocateCenterRef.current &&
      SALTA_BOUNDS.contains([userLocation.lat, userLocation.lng])
    ) {
      pendingLocateCenterRef.current = false;
      map.setView(
        [userLocation.lat, userLocation.lng],
        Math.max(map.getZoom(), 15),
        { animate: true }
      );
    }
  }, [userLocation]);

  // Recalculate size, redraw tiles, fit deferred bounds, and re-project stops when visible.
  useEffect(() => {
    if (!isVisible) return;
    const map = mapRef.current;
    if (!map) return;

    const syncViewport = () => {
      const currentMap = mapRef.current;
      if (!currentMap) return;
      currentMap.invalidateSize({ animate: false });
      tileLayerRef.current?.redraw();
      if (pendingFitRef.current && pendingFitRef.current.isValid()) {
        currentMap.fitBounds(pendingFitRef.current, {
          paddingTopLeft: [48, 76],
          paddingBottomRight: [48, 84],
          maxZoom: 16,
          animate: false,
        });
        pendingFitRef.current = null;
      }
      if (selectedBranchRef.current && branchStopsLayerRef.current) {
        projectBranchStops(
          currentMap,
          selectedBranchRef.current,
          branchStopsLayerRef.current
        );
      }
    };

    const rafId = window.requestAnimationFrame(syncViewport);
    const timerId = window.setTimeout(syncViewport, 120);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [isVisible]);

  // Draw active branch, computed route, stops, and origin/destination pins.
  useEffect(() => {
    const map = mapRef.current;
    const group = routeLayerRef.current;
    const branchStopsGroup = branchStopsLayerRef.current;
    if (!map || !group || !branchStopsGroup) return;

    group.clearLayers();
    branchStopsGroup.clearLayers();

    const bounds = L.latLngBounds([]);
    const hasBranch = selectedBranch !== null;

    const originExtraLines: string[] = [];
    const destExtraLines: string[] = [];
    const walkControllers: AbortController[] = [];

    // 1. Draw selectedRoute (full fidelity when no branch is focused, dimmed underneath otherwise).
    if (selectedRoute) {
      const dim = hasBranch;
      const busLegs = selectedRoute.legs.filter((leg) => leg.type === 'bus');

      // Identify transfer stops between consecutive bus legs.
      const transferStopIds = new Set<string>();
      const transferDetails = new Map<string, string[]>();

      for (let i = 0; i < busLegs.length - 1; i++) {
        const current = busLegs[i];
        const next = busLegs[i + 1];
        if (current.alightStop.id === next.boardStop.id) {
          transferStopIds.add(current.alightStop.id);
          transferDetails.set(current.alightStop.id, [
            `Bajás de ${current.branchCode}`,
            `Combinás con ${next.branchCode} (${next.directionLabel})`,
          ]);
        } else {
          transferStopIds.add(current.alightStop.id);
          transferDetails.set(current.alightStop.id, [
            `Bajás de ${current.branchCode} para trasbordo`,
            `Caminás hacia ${next.boardStop.name}`,
          ]);
          transferStopIds.add(next.boardStop.id);
          transferDetails.set(next.boardStop.id, [
            `Subís a ${next.branchCode} (${next.directionLabel})`,
            `Desde ${current.alightStop.name}`,
          ]);
        }
      }

      // Walk legs first so bus strokes stay crisp on top.
      for (const leg of selectedRoute.legs) {
        if (leg.type !== 'walk') continue;
        const cacheKey = `${leg.from.lat.toFixed(5)},${leg.from.lng.toFixed(5)}|${leg.to.lat.toFixed(5)},${leg.to.lng.toFixed(5)}`;
        const fallbackPts: [number, number][] = [
          [leg.from.lat, leg.from.lng],
          [leg.to.lat, leg.to.lng],
        ];
        const cachedPts = walkPathCache.get(cacheKey);
        const initialLatLngs = collectLatLngs(cachedPts ?? fallbackPts);
        if (initialLatLngs.length < 2) continue;

        let casingLine: L.Polyline | null = null;
        if (!dim) {
          initialLatLngs.forEach((p) => bounds.extend(p));
          casingLine = L.polyline(initialLatLngs, {
            color: '#000000',
            weight: 7,
            opacity: 0.85,
            dashArray: '6 8',
            lineCap: 'round',
            interactive: false,
          }).addTo(group);
        }

        const walkLine = L.polyline(initialLatLngs, {
          color: WALK_STROKE_OLED,
          weight: dim ? 3 : 4,
          dashArray: '6 8',
          opacity: dim ? 0.28 : 0.92,
          lineCap: 'round',
          interactive: !dim,
        }).addTo(group);

        if (!dim) {
          walkLine.bindPopup(
            createPopupElement({
              badge: { text: 'A pie', bg: '#16242c', color: '#cfe4f2' },
              title: `${leg.fromLabel} → ${leg.toLabel}`,
              lines: [`${Math.round(leg.distanceMeters)} m · ${leg.durationMin} min`],
            })
          );

          if (!cachedPts && leg.distanceMeters > 50) {
            const ctrl = new AbortController();
            walkControllers.push(ctrl);
            const osrmUrl = `https://router.project-osrm.org/route/v1/foot/${leg.from.lng.toFixed(6)},${leg.from.lat.toFixed(6)};${leg.to.lng.toFixed(6)},${leg.to.lat.toFixed(6)}?overview=simplified&geometries=geojson`;
            fetch(osrmUrl, { signal: ctrl.signal })
              .then((res) => (res.ok ? res.json() : null))
              .then((data) => {
                const coords = data?.routes?.[0]?.geometry?.coordinates;
                if (!Array.isArray(coords) || coords.length < 2) return;
                const curved = coords.map(
                  (c: [number, number]) => [Number(c[1]), Number(c[0])] as [number, number]
                );
                walkPathCache.set(cacheKey, curved);
                if (ctrl.signal.aborted) return;
                const valid = collectLatLngs(curved);
                if (valid.length >= 2) {
                  walkLine.setLatLngs(valid);
                  casingLine?.setLatLngs(valid);
                }
              })
              .catch(() => {
                // Keep straight dashed fallback silently when offline or aborted.
              });
          }
        }
      }

      // Estimate final zoom after fitBounds so P markers never collide with A/B 48x48 hitboxes
      const estBounds = L.latLngBounds([]);
      if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
        estBounds.extend([origin.lat, origin.lng]);
      }
      if (destination && Number.isFinite(destination.lat) && Number.isFinite(destination.lng)) {
        estBounds.extend([destination.lat, destination.lng]);
      }
      selectedRoute.legs.forEach((leg) => {
        if (leg.type === 'bus') {
          leg.path.forEach(([lat, lng]) => {
            if (Number.isFinite(lat) && Number.isFinite(lng)) estBounds.extend([lat, lng]);
          });
        }
      });
      const estZoom =
        !dim && estBounds.isValid() && map.getSize().x > 0
          ? Math.min(16, map.getBoundsZoom(estBounds, false, L.point(96, 96)))
          : map.getZoom();
      const collidesWithPin = (lat: number, lng: number, target: NamedPlace | null): boolean => {
        if (!target) return false;
        const mDist = haversineMeters(target.lat, target.lng, lat, lng);
        if (mDist < STOP_MERGE_DISTANCE_METERS) return true;
        const pxDist = map
          .project([target.lat, target.lng], estZoom)
          .distanceTo(map.project([lat, lng], estZoom));
        return pxDist < 54;
      };

      // Bus legs with pure black casing + bright OLED mapStroke.
      for (const leg of busLegs) {
        const meta = CATEGORY_META[leg.category];
        const rawPath: [number, number][] =
          leg.path.length >= 2
            ? leg.path
            : [
                [leg.boardStop.lat, leg.boardStop.lng],
                ...leg.intermediateStops.map((s): [number, number] => [s.lat, s.lng]),
                [leg.alightStop.lat, leg.alightStop.lng],
              ];
        const busLatLngs = collectLatLngs(rawPath);
        if (busLatLngs.length < 2) continue;

        if (!dim) {
          busLatLngs.forEach((p) => bounds.extend(p));
        }

        L.polyline(busLatLngs, {
          color: '#000000',
          weight: dim ? 7 : 10,
          opacity: dim ? 0.5 : 0.92,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(group);

        const busLine = L.polyline(busLatLngs, {
          color: meta.mapStroke,
          weight: dim ? 4 : 6,
          opacity: dim ? 0.34 : 0.96,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: !dim,
        }).addTo(group);

        if (!dim) {
          busLine.bindPopup(
            createPopupElement({
              badge: {
                text: `${leg.branchCode} · ${meta.label}`,
                bg: meta.tint,
                color: meta.tintInk,
              },
              title: leg.branchName,
              subtitle: `${leg.corridorName} · ${leg.directionLabel}`,
              lines: [
                `${leg.stopCount} paradas · ~${leg.rideMin} min viaje`,
                `Espera estimada: ${leg.waitMin} min`,
              ],
            })
          );

          // Non-interactive intermediate stop dots so there are zero tiny touch targets.
          const stopStride = leg.intermediateStops.length > 24 ? 2 : 1;
          for (let si = 0; si < leg.intermediateStops.length; si += stopStride) {
            const stop = leg.intermediateStops[si];
            L.circleMarker([stop.lat, stop.lng], {
              radius: 3.5,
              fillColor: '#0a0a0a',
              fillOpacity: 1,
              color: meta.mapStroke,
              weight: 1.8,
              opacity: 1,
              interactive: false,
            }).addTo(group);
          }

          // Boarding marker (P) unless it's a transfer stop or visually collides with A/B.
          const boardIsTransfer = transferStopIds.has(leg.boardStop.id);
          const boardMergedIntoOrigin =
            !boardIsTransfer &&
            (collidesWithPin(leg.boardStop.lat, leg.boardStop.lng, origin) ||
              collidesWithPin(leg.boardStop.lat, leg.boardStop.lng, destination));

          if (boardMergedIntoOrigin) {
            originExtraLines.push(
              `Subir: ${leg.branchCode} (${meta.label})`,
              `Parada: ${leg.boardStop.name}`,
              `Espera ~${leg.waitMin} min`
            );
            L.circleMarker([leg.boardStop.lat, leg.boardStop.lng], {
              radius: 5.5,
              fillColor: meta.mapStroke,
              fillOpacity: 1,
              color: '#000000',
              weight: 2,
              opacity: 1,
              interactive: false,
            }).addTo(group);
          } else if (!boardIsTransfer) {
            const boardMarker = L.marker([leg.boardStop.lat, leg.boardStop.lng], {
              icon: createPinIcon({
                label: 'P',
                badgeSize: 28,
                bgColor: meta.color,
                textColor: '#ffffff',
                borderColor: '#000000',
                borderWidth: 2,
              }),
              zIndexOffset: 180,
            }).addTo(group);

            boardMarker.bindPopup(
              createPopupElement({
                badge: {
                  text: `Subir · ${leg.branchCode}`,
                  bg: meta.tint,
                  color: meta.tintInk,
                },
                title: leg.boardStop.name,
                subtitle:
                  leg.boardStop.street || `${leg.corridorName} · ${leg.directionLabel}`,
                lines: [`Espera ~${leg.waitMin} min`],
              })
            );
          }

          // Alighting marker (P) unless it's a transfer stop or visually collides with A/B.
          const alightIsTransfer = transferStopIds.has(leg.alightStop.id);
          const alightMergedIntoDest =
            !alightIsTransfer &&
            (collidesWithPin(leg.alightStop.lat, leg.alightStop.lng, destination) ||
              collidesWithPin(leg.alightStop.lat, leg.alightStop.lng, origin));

          if (alightMergedIntoDest) {
            destExtraLines.push(
              `Bajar: ${leg.branchCode} (${meta.label})`,
              `Parada: ${leg.alightStop.name}`,
              `Tramo de ${leg.stopCount} paradas`
            );
            L.circleMarker([leg.alightStop.lat, leg.alightStop.lng], {
              radius: 5.5,
              fillColor: meta.mapStroke,
              fillOpacity: 1,
              color: '#000000',
              weight: 2,
              opacity: 1,
              interactive: false,
            }).addTo(group);
          } else if (!alightIsTransfer) {
            const alightMarker = L.marker(
              [leg.alightStop.lat, leg.alightStop.lng],
              {
                icon: createPinIcon({
                  label: 'P',
                  badgeSize: 28,
                  bgColor: meta.color,
                  textColor: '#ffffff',
                  borderColor: '#000000',
                  borderWidth: 2,
                }),
                zIndexOffset: 180,
              }
            ).addTo(group);

            alightMarker.bindPopup(
              createPopupElement({
                badge: {
                  text: `Bajar · ${leg.branchCode}`,
                  bg: meta.tint,
                  color: meta.tintInk,
                },
                title: leg.alightStop.name,
                subtitle: leg.alightStop.street || leg.branchName,
                lines: [`Fin tramo de ${leg.stopCount} paradas`],
              })
            );
          }
        }
      }

      // Render deduplicated Transfer (T) markers on top when route is focused.
      if (!dim && transferStopIds.size > 0) {
        const rendered = new Set<string>();
        for (const leg of busLegs) {
          for (const stop of [leg.boardStop, leg.alightStop]) {
            if (!transferStopIds.has(stop.id) || rendered.has(stop.id)) continue;
            rendered.add(stop.id);
            const tMarker = L.marker([stop.lat, stop.lng], {
              icon: createPinIcon({
                label: 'T',
                badgeSize: 28,
                bgColor: '#ffffff',
                textColor: '#000000',
                borderColor: '#000000',
                borderWidth: 2,
                elevated: true,
              }),
              zIndexOffset: 220,
            }).addTo(group);

            tMarker.bindPopup(
              createPopupElement({
                badge: {
                  text: 'Trasbordo',
                  bg: '#1f1f1f',
                  color: '#ffffff',
                },
                title: stop.name,
                subtitle: stop.street || 'Punto de combinación',
                lines: transferDetails.get(stop.id) ?? [],
              })
            );
          }
        }
      }
    }

    // 2. Draw selectedBranch trace on top (no planner A/B pins when browsing a branch).
    if (selectedBranch) {
      const meta = CATEGORY_META[selectedBranch.category];
      const rawPath: [number, number][] =
        selectedBranch.path.length >= 2
          ? selectedBranch.path
          : selectedBranch.stops.map((s): [number, number] => [s.lat, s.lng]);
      const branchLatLngs = collectLatLngs(rawPath);

      if (branchLatLngs.length >= 2) {
        branchLatLngs.forEach((p) => bounds.extend(p));

        L.polyline(branchLatLngs, {
          color: '#000000',
          weight: 10,
          opacity: 0.94,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(group);

        const branchLine = L.polyline(branchLatLngs, {
          color: meta.mapStroke,
          weight: 6,
          opacity: 0.96,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        branchLine.bindPopup(
          createPopupElement({
            badge: {
              text: `${selectedBranch.code} · ${meta.label}`,
              bg: meta.tint,
              color: meta.tintInk,
            },
            title: selectedBranch.name,
            subtitle: selectedBranch.corridorName,
            lines: [
              `Frecuencia aprox.: cada ${selectedBranch.headwayMin} min`,
              `${selectedBranch.stops.length} paradas registradas`,
            ],
          })
        );
      }

      selectedBranch.stops.forEach((stop) => {
        if (Number.isFinite(stop.lat) && Number.isFinite(stop.lng)) {
          bounds.extend([stop.lat, stop.lng]);
        }
      });
    }

    // 3. Draw Origin (A) and Destination (B) pins ONLY when not browsing a branch.
    if (!hasBranch) {
      if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
        bounds.extend([origin.lat, origin.lng]);
        const originMarker = L.marker([origin.lat, origin.lng], {
          icon: createPinIcon({
            label: 'A',
            badgeSize: 32,
            bgColor: '#ffffff',
            textColor: '#000000',
            borderColor: '#000000',
            borderWidth: 3,
            fontSize: 13,
            elevated: true,
          }),
          zIndexOffset: 300,
        }).addTo(group);

        originMarker.bindPopup(
          createPopupElement({
            badge: { text: 'Origen', bg: '#1f1f1f', color: '#ffffff' },
            title: origin.label,
            subtitle: origin.subtitle,
            lines: [
              ...originExtraLines,
              `${origin.lat.toFixed(4)}, ${origin.lng.toFixed(4)}`,
            ],
          })
        );
      }

      if (
        destination &&
        Number.isFinite(destination.lat) &&
        Number.isFinite(destination.lng)
      ) {
        bounds.extend([destination.lat, destination.lng]);
        const destMarker = L.marker([destination.lat, destination.lng], {
          icon: createPinIcon({
            label: 'B',
            badgeSize: 32,
            bgColor: '#c42b23',
            textColor: '#ffffff',
            borderColor: '#000000',
            borderWidth: 3,
            fontSize: 13,
            elevated: true,
          }),
          zIndexOffset: 300,
        }).addTo(group);

        destMarker.bindPopup(
          createPopupElement({
            badge: { text: 'Destino', bg: '#220807', color: '#ff9b95' },
            title: destination.label,
            subtitle: destination.subtitle,
            lines: [
              ...destExtraLines,
              `${destination.lat.toFixed(4)}, ${destination.lng.toFixed(4)}`,
            ],
          })
        );
      }
    }

    // 4. Smoothly fit bounds when active selection key changes.
    const fitKey = [
      selectedBranch?.id ?? '',
      selectedRoute?.id ?? '',
      hasBranch ? '' : origin?.id ?? '',
      hasBranch ? '' : destination?.id ?? '',
    ].join('|');

    let didScheduleAnimatedFit = false;

    if (fitKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = fitKey;

      if (bounds.isValid()) {
        const container = map.getContainer();
        const isSized = container.clientWidth > 0 && container.clientHeight > 0;

        if (!isVisible || !isSized) {
          pendingFitRef.current = bounds;
        } else {
          pendingFitRef.current = null;
          const isSinglePoint =
            bounds.getNorthEast().equals(bounds.getSouthWest());
          if (isSinglePoint) {
            map.setView(bounds.getCenter(), Math.max(map.getZoom(), 14), {
              animate: true,
            });
          } else {
            map.fitBounds(bounds, {
              paddingTopLeft: [48, 76],
              paddingBottomRight: [48, 84],
              maxZoom: 16,
              animate: true,
            });
          }
          didScheduleAnimatedFit = true;
        }
      }
    }

    // 5. Project branch stop markers using current zoom (and zoomend will re-project after fitBounds).
    if (selectedBranch) {
      projectBranchStops(map, selectedBranch, branchStopsGroup);
      if (didScheduleAnimatedFit) {
        map.once('moveend', () => {
          if (
            mapRef.current &&
            selectedBranchRef.current?.id === selectedBranch.id &&
            branchStopsLayerRef.current
          ) {
            projectBranchStops(
              mapRef.current,
              selectedBranch,
              branchStopsLayerRef.current
            );
          }
        });
      }
    }

    return () => {
      walkControllers.forEach((ctrl) => ctrl.abort());
    };
  }, [origin, destination, selectedRoute, selectedBranch, isVisible]);

  const handleZoomIn = () => {
    mapRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut();
  };

  const handleCenterSalta = () => {
    mapRef.current?.setView(SALTA_CENTER, DEFAULT_ZOOM, { animate: true });
  };

  const handleLocateClick = () => {
    pendingLocateCenterRef.current = true;
    onLocateUser?.();
  };

  const handleFitActive = () => {
    const map = mapRef.current;
    if (!map) return;
    const activeBounds = L.latLngBounds([]);
    if (selectedBranch) {
      selectedBranch.path.forEach(([lat, lng]) => {
        if (Number.isFinite(lat) && Number.isFinite(lng)) activeBounds.extend([lat, lng]);
      });
      selectedBranch.stops.forEach((s) => {
        if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) activeBounds.extend([s.lat, s.lng]);
      });
    } else if (selectedRoute) {
      selectedRoute.legs.forEach((leg) => {
        if (leg.type === 'walk') {
          activeBounds.extend([leg.from.lat, leg.from.lng]);
          activeBounds.extend([leg.to.lat, leg.to.lng]);
        } else {
          leg.path.forEach(([lat, lng]) => {
            if (Number.isFinite(lat) && Number.isFinite(lng)) activeBounds.extend([lat, lng]);
          });
        }
      });
    }
    if (activeBounds.isValid()) {
      map.fitBounds(activeBounds, {
        paddingTopLeft: [48, 76],
        paddingBottomRight: [48, 84],
        maxZoom: 16,
        animate: true,
      });
    } else {
      handleCenterSalta();
    }
  };

  const handleToggleLayer = () => {
    setThemeId((prev) => {
      const idx = THEME_ORDER.indexOf(prev);
      return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    });
  };

  const nextThemeId = THEME_ORDER[(THEME_ORDER.indexOf(themeId) + 1) % THEME_ORDER.length];
  const nextThemeLabel = MAP_THEMES[nextThemeId].label;
  const mobileContextSummary = getMobileContextSummary(
    selectedRoute,
    selectedBranch
  );

  return (
    <div
      className="relative flex flex-col w-full h-full min-h-[380px] min-w-0 bg-[#000000] overflow-hidden"
      role="region"
      aria-label="Mapa interactivo de colectivos de Salta Capital"
    >
      {/* Interactive Leaflet Viewport (100% offline native OLED vector canvas) */}
      <div className="relative flex-1 min-h-[320px] w-full bg-[#000000]">
        <div
          ref={mapContainerRef}
          className="absolute inset-0 w-full h-full z-0"
          style={{ backgroundColor: '#000000' }}
        />

        {/* Top-left stacked banners (pick mode, context pill) */}
        {(mapPickTarget !== null || mobileContextSummary !== null) && (
          <div className="absolute top-4 left-4 right-[76px] z-[690] flex flex-col items-start gap-2 pointer-events-none">
            {mapPickTarget !== null && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-auto w-full max-w-[440px] flex items-center justify-between gap-3 pl-3.5 pr-1.5 py-1.5 rounded-[12px] bg-[#ffffff] text-[#000000]"
              >
                <span className="text-[13px] font-medium leading-snug">
                  {mapPickTarget === 'origin'
                    ? 'Tocá el mapa para elegir origen'
                    : 'Tocá el mapa para elegir destino'}
                </span>
                <button
                  type="button"
                  onClick={onCancelMapPick}
                  className="min-h-[48px] min-w-[48px] px-3.5 rounded-[10px] bg-[#000000] hover:bg-[#222222] active:bg-[#333333] text-[#ffffff] text-[13px] font-semibold shrink-0 cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
              </div>
            )}

            {mapPickTarget === null && mobileContextSummary !== null && (
              <>
                {onBackToDetailsMobile ? (
                  <button
                    type="button"
                    onClick={onBackToDetailsMobile}
                    aria-label={`Volver al detalle: ${mobileContextSummary}`}
                    className="md:hidden pointer-events-auto max-w-full min-h-[48px] pl-2.5 pr-3.5 rounded-[10px] bg-[#0a0a0a] hover:bg-[#1a1a1a] active:bg-[#242424] text-[#ffffff] border border-[#262626] flex items-center gap-2 text-left cursor-pointer transition-colors"
                  >
                    <ArrowLeft
                      className="w-4 h-4 shrink-0 text-[#ffffff]"
                      aria-hidden="true"
                    />
                    <span className="text-[13px] font-semibold leading-tight truncate tabular-nums">
                      {mobileContextSummary}
                    </span>
                  </button>
                ) : (
                  <div className="md:hidden pointer-events-auto max-w-full min-h-[48px] px-3 rounded-[10px] bg-[#0a0a0a] text-[#ffffff] border border-[#262626] flex items-center gap-2">
                    <span className="text-[13px] font-semibold leading-tight truncate tabular-nums">
                      {mobileContextSummary}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleFitActive}
                  aria-label={`Encuadrar en el mapa: ${mobileContextSummary}`}
                  title="Encuadrar recorrido completo"
                  className="hidden md:flex pointer-events-auto max-w-full min-h-[48px] px-3.5 rounded-[10px] bg-[#0a0a0a] hover:bg-[#1a1a1a] active:bg-[#242424] text-[#ffffff] border border-[#262626] items-center gap-2 text-left cursor-pointer transition-colors"
                >
                  <Route
                    className="w-4 h-4 shrink-0 text-[#b5bdba]"
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-semibold leading-tight truncate tabular-nums">
                    {mobileContextSummary}
                  </span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Accessible custom floating controls */}
        <div
          role="group"
          aria-label="Controles del mapa"
          className="absolute top-4 right-4 z-[680] flex flex-col gap-2"
        >
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Acercar mapa"
            title="Acercar mapa"
            className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-[10px] bg-[#0a0a0a] hover:bg-[#1a1a1a] active:bg-[#242424] text-[#ffffff] border border-[#262626] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Alejar mapa"
            title="Alejar mapa"
            className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-[10px] bg-[#0a0a0a] hover:bg-[#1a1a1a] active:bg-[#242424] text-[#ffffff] border border-[#262626] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Minus className="w-5 h-5" aria-hidden="true" />
          </button>

          {onLocateUser && (
            <button
              type="button"
              onClick={handleLocateClick}
              disabled={isLocatingUser}
              aria-label="Ir a mi ubicación actual"
              title="Ir a mi ubicación actual"
              className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-[10px] bg-[#0a0a0a] hover:bg-[#1a1a1a] active:bg-[#242424] disabled:opacity-60 disabled:cursor-wait text-[#ffffff] border border-[#262626] flex items-center justify-center cursor-pointer transition-colors"
            >
              {isLocatingUser ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : (
                <LocateFixed
                  className={`w-5 h-5 ${userLocation ? 'text-[#7bc8ff]' : 'text-[#ffffff]'}`}
                  aria-hidden="true"
                />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleCenterSalta}
            aria-label="Centrar en Salta Capital"
            title="Centrar en Salta Capital"
            className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-[10px] bg-[#0a0a0a] hover:bg-[#1a1a1a] active:bg-[#242424] text-[#ffffff] border border-[#262626] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Compass className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Obvious map style selector pill */}
        <button
          type="button"
          onClick={handleToggleLayer}
          aria-label={`Cambiar estilo del mapa (actual: ${THEME_SHORT_LABEL[themeId]})`}
          title={`Estilo actual: ${MAP_THEMES[themeId].label}. Cambiar a ${nextThemeLabel}`}
          className="absolute bottom-4 right-4 z-[680] min-h-[48px] px-3.5 rounded-[12px] bg-[#0a0a0a] hover:bg-[#1a1a1a] active:bg-[#242424] text-[#ffffff] border border-[#262626] inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer transition-colors"
        >
          <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{THEME_SHORT_LABEL[themeId]}</span>
        </button>
      </div>

      {/* Non-overlapping bottom legend & attribution strip */}
      <div className="shrink-0 w-full bg-[#000000] border-t border-[#262626] px-3 sm:px-4 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-x-3 sm:gap-x-4 gap-y-1 text-[12px] text-[#b5bdba] leading-tight">
        <ul
          className="flex flex-wrap items-center gap-x-3 sm:gap-x-3.5 gap-y-0.5 list-none m-0 p-0"
          aria-label="Leyenda del mapa"
        >
          <li className="inline-flex items-center gap-1.5 text-[#ffffff] font-medium">
            <svg
              width="18"
              height="10"
              viewBox="0 0 18 10"
              aria-hidden="true"
              className="shrink-0"
            >
              <line
                x1="2"
                y1="5"
                x2="16"
                y2="5"
                stroke="#ef443b"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </svg>
            <span>Urbano</span>
          </li>
          <li className="inline-flex items-center gap-1.5 text-[#ffffff] font-medium">
            <svg
              width="18"
              height="10"
              viewBox="0 0 18 10"
              aria-hidden="true"
              className="shrink-0"
            >
              <line
                x1="2"
                y1="5"
                x2="16"
                y2="5"
                stroke="#28b899"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </svg>
            <span>Metropolitano</span>
          </li>
          <li className="inline-flex items-center gap-1.5 text-[#ffffff] font-medium">
            <svg
              width="18"
              height="10"
              viewBox="0 0 18 10"
              aria-hidden="true"
              className="shrink-0"
            >
              <line
                x1="2"
                y1="5"
                x2="16"
                y2="5"
                stroke="#f08c2e"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </svg>
            <span>Troncales</span>
          </li>
          <li className="inline-flex items-center gap-1.5 text-[#ffffff] font-medium">
            <svg
              width="18"
              height="10"
              viewBox="0 0 18 10"
              aria-hidden="true"
              className="shrink-0"
            >
              <line
                x1="2"
                y1="5"
                x2="16"
                y2="5"
                stroke="#9bc0d6"
                strokeWidth="3"
                strokeDasharray="4 4"
                strokeLinecap="round"
              />
            </svg>
            <span>A pie</span>
          </li>
        </ul>

        <p className="m-0 text-[12px] text-[#b5bdba]">
          Mapa nativo sin conexión · © OpenStreetMap
        </p>
      </div>
    </div>
  );
}
