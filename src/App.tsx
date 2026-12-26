import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { MobileBottomNav } from './components/MobileBottomNav';
import { RoutePlannerPanel } from './components/RoutePlannerPanel';
import { SaltaToast } from './components/SaltaToast';
import { QUICK_TRIP_PRESETS, SALTA_LANDMARKS } from './data/saltaLandmarks';
import {
  EMPTY_DATASET,
  fetchOfficialNetwork,
  mergeBranches,
  resetNetwork,
  saveCustomOverrides,
} from './data/saetaNetwork';
import { computeRoutes } from './engine/routePlanner';
import {
  buildFavoriteId,
  loadFavoriteTrips,
  loadRecentPlaces,
  recordRecentPlace,
  saveFavoriteTrips,
} from './services/favoritesStore';
import { findNearestOfflinePlace, reverseGeocodeSalta } from './services/geocoder';
import { GeoLocationError, requestCurrentPosition } from './services/geolocation';
import type {
  BusBranch,
  ComputedRoute,
  FavoriteTrip,
  FocusedMapPoint,
  GeoLocateTarget,
  GeoNotice,
  MapPickTarget,
  MobileView,
  NamedPlace,
  RoutePriority,
  SaetaNetworkDataset,
  ToastState,
  UserLocationPoint,
  WorkspaceTab,
} from './types/transit';

const loadLinesExplorer = () =>
  import('./components/SaetaLinesExplorer').then((m) => ({ default: m.SaetaLinesExplorer }));
const loadDataImporter = () =>
  import('./components/DataImporterPanel').then((m) => ({ default: m.DataImporterPanel }));
const loadTransitMap = () =>
  import('./components/SaltaTransitMap').then((m) => ({ default: m.SaltaTransitMap }));

const SaetaLinesExplorer = lazy(loadLinesExplorer);
const DataImporterPanel = lazy(loadDataImporter);
const SaltaTransitMap = lazy(loadTransitMap);

function landmarkToPlace(id: string): NamedPlace | null {
  const lm = SALTA_LANDMARKS.find((item) => item.id === id);
  if (!lm) return null;
  return {
    id: lm.id,
    label: lm.name,
    subtitle: lm.area,
    lat: lm.lat,
    lng: lm.lng,
  };
}

function buildShareUrl(origin: NamedPlace | null, destination: NamedPlace | null): string {
  const base = 'https://benjamejiacaballe-dot.github.io/salta-en-bus/';
  if (!origin || !destination) return base;
  const params = new URLSearchParams();
  params.set('o', origin.id);
  params.set('d', destination.id);
  return `${base}?${params.toString()}`;
}

function buildShareText(
  origin: NamedPlace | null,
  destination: NamedPlace | null,
  route: ComputedRoute
): string {
  const lines: string[] = [
    `Salta en Bus — ${origin?.label ?? 'Origen'} → ${destination?.label ?? 'Destino'}`,
    `${route.totalMinutes} min · ${Math.round(route.totalWalkMeters)} m a pie · ${
      route.transfers === 0
        ? 'Directo'
        : `${route.transfers} ${route.transfers === 1 ? 'transbordo' : 'transbordos'}`
    }`,
    '',
  ];
  for (const leg of route.legs) {
    if (leg.type === 'walk') {
      lines.push(`• Caminá ${Math.round(leg.distanceMeters)} m hacia ${leg.toLabel}`);
    } else {
      lines.push(
        `• Tomá ${leg.branchCode} (${leg.corridorName}) en ${leg.boardStop.name} y bajá en ${leg.alightStop.name} (${leg.stopCount} paradas)`
      );
    }
  }
  lines.push('', `Ver en Salta en Bus: ${buildShareUrl(origin, destination)}`);
  return lines.join('\n');
}

function buildBranchShareText(branch: BusBranch): string {
  const url = `https://benjamejiacaballe-dot.github.io/salta-en-bus/?linea=${encodeURIComponent(branch.code)}`;
  return [
    `Salta en Bus — Línea ${branch.code} (${branch.name})`,
    `${branch.corridorName} · ${branch.stops.length} paradas · Cada ~${branch.headwayMin} min`,
    `Ver recorrido y paradas: ${url}`,
  ].join('\n');
}

function PlannerLoadingSkeleton() {
  return (
    <div className="space-y-5 py-2 salta-skeleton" role="status" aria-live="polite">
      <span className="sr-only">Cargando las 68 líneas oficiales de SAETA…</span>
      <div className="h-8 w-3/4 rounded-[10px] bg-[#121212]" />
      <div className="rounded-[16px] border border-[#262626] bg-[#0a0a0a] p-4 space-y-3">
        <div className="h-12 w-full rounded-[12px] bg-[#121212]" />
        <div className="h-12 w-full rounded-[12px] bg-[#121212]" />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="h-12 rounded-[12px] bg-[#121212]" />
        <div className="h-12 rounded-[12px] bg-[#121212]" />
      </div>
      <div className="space-y-2.5 pt-2">
        <div className="h-28 rounded-[16px] bg-[#0a0a0a] border border-[#262626]" />
        <div className="h-20 rounded-[16px] bg-[#0a0a0a] border border-[#262626]" />
      </div>
    </div>
  );
}

function MapLoadingSkeleton() {
  return (
    <div
      className="w-full h-full bg-[#000000] flex items-center justify-center p-6"
      role="status"
      aria-live="polite"
    >
      <div className="salta-skeleton flex flex-col items-center gap-3 text-center">
        <div className="w-12 h-12 rounded-full border border-[#5e5e5e] bg-[#0a0a0a]" />
        <span className="text-[14px] font-medium text-[#c8d0cd]">Cargando mapa de Salta…</span>
      </div>
    </div>
  );
}

export default function App() {
  const [officialDataset, setOfficialDataset] = useState<SaetaNetworkDataset>(EMPTY_DATASET);
  const [dataset, setDataset] = useState<SaetaNetworkDataset>(EMPTY_DATASET);
  const [isLoadingNetwork, setIsLoadingNetwork] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('plan');
  const [mobileView, setMobileView] = useState<MobileView>('plan');

  // Preload from shareable query params (?o=&d=) or default real Salta route
  const [origin, setOrigin] = useState<NamedPlace | null>(() => {
    if (typeof window !== 'undefined') {
      const o = new URLSearchParams(window.location.search).get('o');
      if (o) {
        const place = landmarkToPlace(o);
        if (place) return place;
      }
    }
    return landmarkToPlace('ciudad-del-milagro');
  });
  const [destination, setDestination] = useState<NamedPlace | null>(() => {
    if (typeof window !== 'undefined') {
      const d = new URLSearchParams(window.location.search).get('d');
      if (d) {
        const place = landmarkToPlace(d);
        if (place) return place;
      }
    }
    return landmarkToPlace('plaza-9-de-julio');
  });
  const [priority, setPriority] = useState<RoutePriority>('fastest');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [mapPickTarget, setMapPickTarget] = useState<MapPickTarget>(null);
  const [userLocation, setUserLocation] = useState<UserLocationPoint | null>(null);
  const [geoLoadingTarget, setGeoLoadingTarget] = useState<GeoLocateTarget | null>(null);
  const [geoNotice, setGeoNotice] = useState<GeoNotice | null>(null);
  const [favorites, setFavorites] = useState<FavoriteTrip[]>(() => loadFavoriteTrips());
  const [recentPlaces, setRecentPlaces] = useState<NamedPlace[]>(() => loadRecentPlaces());
  const [focusedStop, setFocusedStop] = useState<FocusedMapPoint | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastSeqRef = useRef(1);
  const [isSplitView, setIsSplitView] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  const rememberPlace = useCallback((place: NamedPlace) => {
    setRecentPlaces(recordRecentPlace(place));
  }, []);

  const showToast = useCallback(
    (message: string, undo?: { label?: string; onUndo: () => void }) => {
      const id = toastSeqRef.current++;
      setToast({
        id,
        message,
        undoLabel: undo?.label,
        onUndo: undo?.onUndo,
      });
    },
    []
  );

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    let active = true;
    fetchOfficialNetwork()
      .then(({ official, merged }) => {
        if (!active) return;
        setOfficialDataset(official);
        setDataset(merged);
        setIsLoadingNetwork(false);

        if (typeof window !== 'undefined') {
          const lineParam = new URLSearchParams(window.location.search).get('linea');
          if (lineParam) {
            const found = merged.branches.find((b) => b.id === lineParam || b.code.toLowerCase() === lineParam.toLowerCase());
            if (found) {
              setSelectedBranchId(found.id);
              setActiveTab('lines');
              setMobileView('lines');
            }
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setIsLoadingNetwork(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (event: MediaQueryListEvent) => setIsSplitView(event.matches);
    setIsSplitView(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Preload the map chunk on desktop split-view so there is no blank wait
  useEffect(() => {
    if (isSplitView) {
      void loadTransitMap();
    }
  }, [isSplitView]);

  // Keyboard shortcut: press "/" outside inputs to focus the active search box
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      const searchInput = document.querySelector<HTMLInputElement>(
        '#contenido-principal input[type="search"], #contenido-principal input[type="text"]'
      );
      if (searchInput) {
        event.preventDefault();
        searchInput.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const routes = useMemo(() => {
    if (!origin || !destination) return [];
    return computeRoutes(
      origin,
      destination,
      origin.label,
      destination.label,
      dataset.branches,
      priority,
      6
    );
  }, [origin, destination, dataset.branches, priority]);

  useEffect(() => {
    if (routes.length === 0) {
      setSelectedRouteId(null);
      return;
    }
    if (!selectedRouteId || !routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId(routes[0].id);
    }
  }, [routes, selectedRouteId]);

  const selectedRoute = useMemo(() => {
    if (!selectedRouteId) return routes[0] ?? null;
    return routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null;
  }, [routes, selectedRouteId]);

  const selectedBranch = useMemo(() => {
    if (!selectedBranchId) return null;
    return dataset.branches.find((b) => b.id === selectedBranchId) ?? null;
  }, [dataset.branches, selectedBranchId]);

  const customBranchesCount = useMemo(
    () => dataset.branches.filter((b) => b.dataStatus === 'usuario').length,
    [dataset.branches]
  );

  const currentFavoriteId = useMemo(() => {
    if (!origin || !destination) return null;
    return buildFavoriteId(origin, destination);
  }, [origin, destination]);

  const isCurrentFavorite = useMemo(
    () => (currentFavoriteId ? favorites.some((f) => f.id === currentFavoriteId) : false),
    [favorites, currentFavoriteId]
  );

  const handleTabChange = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileView(tab);
    setFocusedStop(null);
    if (tab !== 'lines') {
      setSelectedBranchId(null);
    }
    if (tab !== 'plan') {
      setMapPickTarget(null);
    }
  }, []);

  const handleMobileViewChange = useCallback((view: MobileView) => {
    setMobileView(view);
    if (view !== 'map') {
      setActiveTab(view);
      setFocusedStop(null);
      if (view !== 'lines') {
        setSelectedBranchId(null);
      }
      if (view !== 'plan') {
        setMapPickTarget(null);
      }
    }
  }, []);

  const handleSwap = useCallback(() => {
    const prevOrigin = origin;
    const prevDestination = destination;
    setOrigin(prevDestination);
    setDestination(prevOrigin);
    setSelectedBranchId(null);
    setFocusedStop(null);
    if (prevOrigin || prevDestination) {
      showToast('Origen y destino invertidos', {
        onUndo: () => {
          setOrigin(prevOrigin);
          setDestination(prevDestination);
        },
      });
    }
  }, [origin, destination, showToast]);

  const handleToggleFavorite = useCallback(() => {
    if (!origin || !destination) return;
    const id = buildFavoriteId(origin, destination);
    const exists = favorites.find((f) => f.id === id);
    if (exists) {
      const next = favorites.filter((f) => f.id !== id);
      setFavorites(next);
      saveFavoriteTrips(next);
      showToast('Viaje quitado de favoritos', {
        onUndo: () => {
          const restored = [exists, ...next];
          setFavorites(restored);
          saveFavoriteTrips(restored);
        },
      });
      return;
    }
    const created: FavoriteTrip = {
      id,
      label: `${origin.label} → ${destination.label}`,
      origin,
      destination,
      createdAt: Date.now(),
    };
    const next = [created, ...favorites.filter((f) => f.id !== id)].slice(0, 12);
    setFavorites(next);
    saveFavoriteTrips(next);
    showToast('Viaje guardado en favoritos', {
      onUndo: () => {
        const reverted = next.filter((f) => f.id !== id);
        setFavorites(reverted);
        saveFavoriteTrips(reverted);
      },
    });
  }, [origin, destination, favorites, showToast]);

  const handleApplyFavorite = useCallback((fav: FavoriteTrip) => {
    setOrigin(fav.origin);
    setDestination(fav.destination);
    setSelectedBranchId(null);
    setFocusedStop(null);
    setGeoNotice(null);
    setActiveTab('plan');
    setMobileView('plan');
  }, []);

  const handleDeleteFavorite = useCallback(
    (favId: string) => {
      const target = favorites.find((f) => f.id === favId);
      if (!target) return;
      const previous = favorites;
      const next = favorites.filter((f) => f.id !== favId);
      setFavorites(next);
      saveFavoriteTrips(next);
      showToast('Favorito eliminado', {
        onUndo: () => {
          setFavorites(previous);
          saveFavoriteTrips(previous);
        },
      });
    },
    [favorites, showToast]
  );

  const handleShareRoute = useCallback(
    async (route: ComputedRoute) => {
      const text = buildShareText(origin, destination, route);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({
            title: 'Salta en Bus — Recorrido SAETA',
            text,
          });
          showToast('Recorrido compartido');
          return;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
      try {
        await navigator.clipboard.writeText(text);
        showToast('Indicaciones copiadas para compartir');
      } catch {
        showToast('No pudimos copiar las indicaciones automáticamente');
      }
    },
    [origin, destination, showToast]
  );

  const handleShareBranch = useCallback(
    async (branch: BusBranch) => {
      const text = buildBranchShareText(branch);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({
            title: `Salta en Bus — Línea ${branch.code}`,
            text,
          });
          showToast(`Línea ${branch.code} compartida`);
          return;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Enlace de la línea ${branch.code} copiado`);
      } catch {
        showToast('No pudimos copiar el enlace automáticamente');
      }
    },
    [showToast]
  );

  const handleFocusStopOnMap = useCallback(
    (point: FocusedMapPoint) => {
      setFocusedStop(point);
      if (!isSplitView) {
        setMobileView('map');
      }
    },
    [isSplitView]
  );

  const handleApplyPreset = useCallback((presetId: string) => {
    const preset = QUICK_TRIP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const orig = landmarkToPlace(preset.originId);
    const dest = landmarkToPlace(preset.destinationId);
    if (orig && dest) {
      setOrigin(orig);
      setDestination(dest);
      setSelectedBranchId(null);
      setFocusedStop(null);
      setGeoNotice(null);
      setActiveTab('plan');
      setMobileView('plan');
    }
  }, []);

  const handleSelectBranch = useCallback((branch: BusBranch) => {
    setSelectedBranchId(branch.id);
    setFocusedStop(null);
  }, []);

  const handleSetOriginFromStop = useCallback(
    (place: NamedPlace) => {
      setOrigin(place);
      rememberPlace(place);
      setSelectedBranchId(null);
      setFocusedStop(null);
      setGeoNotice(null);
      setActiveTab('plan');
      setMobileView('plan');
    },
    [rememberPlace]
  );

  const handleSetDestinationFromStop = useCallback(
    (place: NamedPlace) => {
      setDestination(place);
      rememberPlace(place);
      setSelectedBranchId(null);
      setFocusedStop(null);
      setGeoNotice(null);
      setActiveTab('plan');
      setMobileView('plan');
    },
    [rememberPlace]
  );

  const handleStartMapPick = useCallback((target: MapPickTarget) => {
    setMapPickTarget(target);
    if (target) {
      setSelectedBranchId(null);
      setFocusedStop(null);
      setGeoNotice(null);
      setMobileView('map');
    }
  }, []);

  const resolvePlaceAddress = useCallback(
    (target: 'origin' | 'destination', point: NamedPlace, keepLabel?: string) => {
      const applyResolved = (resolved: { label: string; subtitle: string }) => {
        const updated: NamedPlace = {
          ...point,
          label: keepLabel ?? resolved.label,
          subtitle: keepLabel ? resolved.label : resolved.subtitle,
        };
        if (target === 'origin') {
          setOrigin((prev) => (prev?.id === point.id ? updated : prev));
        } else {
          setDestination((prev) => (prev?.id === point.id ? updated : prev));
        }
        if (!keepLabel) {
          rememberPlace(updated);
        }
      };

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3200);
      reverseGeocodeSalta(point.lat, point.lng, controller.signal)
        .then((resolved) => {
          window.clearTimeout(timeoutId);
          applyResolved(resolved ?? findNearestOfflinePlace(point.lat, point.lng));
        })
        .catch(() => {
          window.clearTimeout(timeoutId);
          applyResolved(findNearestOfflinePlace(point.lat, point.lng));
        });
    },
    [rememberPlace]
  );

  const handleMapPick = useCallback(
    (point: NamedPlace) => {
      const target = mapPickTarget;
      if (target === 'origin') {
        setOrigin(point);
      } else if (target === 'destination') {
        setDestination(point);
      }
      setMapPickTarget(null);
      setFocusedStop(null);
      setGeoNotice(null);
      setActiveTab('plan');
      setMobileView('plan');

      if (!target) return;
      resolvePlaceAddress(target, point);
    },
    [mapPickTarget, resolvePlaceAddress]
  );

  const handleUseCurrentLocation = useCallback(
    async (target: GeoLocateTarget) => {
      setGeoNotice(null);
      setGeoLoadingTarget(target);
      try {
        const pos = await requestCurrentPosition();
        setUserLocation({
          lat: pos.lat,
          lng: pos.lng,
          accuracyMeters: pos.accuracyMeters,
        });

        if (!pos.isInSaltaArea) {
          setGeoNotice({
            kind: 'warning',
            message:
              'Tu GPS marcó una ubicación fuera del área de Salta Capital / Valle de Lerma. Podés elegir otro punto en el mapa o buscador.',
          });
        }

        if (target === 'origin' || target === 'destination') {
          const gpsPlace: NamedPlace = {
            id: `gps-${target}-${Date.now()}`,
            label: 'Mi ubicación actual',
            subtitle: 'Resolviendo dirección…',
            lat: pos.lat,
            lng: pos.lng,
          };
          if (target === 'origin') {
            setOrigin(gpsPlace);
          } else {
            setDestination(gpsPlace);
          }
          setSelectedBranchId(null);
          setFocusedStop(null);
          setMapPickTarget(null);
          setActiveTab('plan');
          setMobileView('plan');
          resolvePlaceAddress(target, gpsPlace, 'Mi ubicación actual');
        }
      } catch (err) {
        const message =
          err instanceof GeoLocationError
            ? err.message
            : 'No pudimos obtener tu ubicación actual. Intentá nuevamente o marcalo en el mapa.';
        setGeoNotice({ kind: 'error', message });
        if (target === 'locate') {
          showToast(message);
        }
      } finally {
        setGeoLoadingTarget(null);
      }
    },
    [resolvePlaceAddress, showToast]
  );

  const handleApplyImport = useCallback(
    (incoming: BusBranch[]) => {
      setDataset((prev) => {
        const merged = mergeBranches(prev.branches, incoming);
        saveCustomOverrides(merged);
        return {
          version: `${officialDataset.version}+usuario`,
          updatedAt: new Date().toISOString().slice(0, 10),
          sourceNote:
            'Red oficial SAETA combinada con datos propios guardados localmente en tu navegador (Urbano, Metropolitano y Troncales).',
          branches: merged,
        };
      });
    },
    [officialDataset.version]
  );

  const handleResetToBase = useCallback(() => {
    const fresh = resetNetwork(officialDataset);
    setDataset(fresh);
    setSelectedBranchId(null);
  }, [officialDataset]);

  const handleResetWithUndo = useCallback(() => {
    const previousDataset = dataset;
    const previousBranchId = selectedBranchId;
    handleResetToBase();
    showToast('Red restaurada a las 68 líneas oficiales', {
      onUndo: () => {
        setDataset(previousDataset);
        saveCustomOverrides(previousDataset.branches);
        setSelectedBranchId(previousBranchId);
      },
    });
  }, [dataset, selectedBranchId, handleResetToBase, showToast]);

  const mapVisible = isSplitView || mobileView === 'map';

  return (
    <div className="h-dvh min-h-[100dvh] flex flex-col overflow-hidden bg-[#000000] text-[#ffffff]">
      <AppHeader
        activeTab={activeTab}
        onTabChange={handleTabChange}
        totalBranches={dataset.branches.length}
        customBranchesCount={customBranchesCount}
      />

      <main className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[480px_minmax(0,1fr)] overflow-hidden bg-[#000000]">
        <section
          id="contenido-principal"
          tabIndex={-1}
          aria-label={
            activeTab === 'plan'
              ? 'Calculador de viaje'
              : activeTab === 'lines'
                ? 'Explorador de líneas SAETA'
                : 'Carga de datos SAETA'
          }
          data-audit-section={
            activeTab === 'plan'
              ? 'planner_panel'
              : activeTab === 'lines'
                ? 'lines_panel'
                : 'importer_panel'
          }
          className={`${
            mobileView === 'map' ? 'hidden md:block' : 'block'
          } w-full bg-[#000000] md:border-r md:border-[#262626] flex-1 min-h-0 h-full overflow-y-auto panel-scroll outline-none`}
        >
          <div className="px-4 py-4 md:px-5 md:py-5 xl:px-6 xl:py-6">
            {isLoadingNetwork ? (
              <PlannerLoadingSkeleton />
            ) : (
              <div key={activeTab} className="salta-view-enter">
                {activeTab === 'plan' && (
                  <RoutePlannerPanel
                    origin={origin}
                    destination={destination}
                    branches={dataset.branches}
                    routes={routes}
                    selectedRouteId={selectedRoute?.id ?? null}
                    priority={priority}
                    mapPickTarget={mapPickTarget}
                    geoLoadingTarget={geoLoadingTarget}
                    geoNotice={geoNotice}
                    favorites={favorites}
                    isCurrentFavorite={isCurrentFavorite}
                    recentPlaces={recentPlaces}
                    onFocusStopOnMap={handleFocusStopOnMap}
                    onOriginChange={(place) => {
                      setOrigin(place);
                      rememberPlace(place);
                      setSelectedBranchId(null);
                      setFocusedStop(null);
                      setGeoNotice(null);
                    }}
                    onDestinationChange={(place) => {
                      setDestination(place);
                      rememberPlace(place);
                      setSelectedBranchId(null);
                      setFocusedStop(null);
                      setGeoNotice(null);
                    }}
                    onSwap={handleSwap}
                    onPriorityChange={setPriority}
                    onSelectRoute={(routeId) => {
                      setSelectedRouteId(routeId);
                      setSelectedBranchId(null);
                      setFocusedStop(null);
                    }}
                    onApplyPreset={handleApplyPreset}
                    onStartMapPick={handleStartMapPick}
                    onUseCurrentLocation={(target) => {
                      void handleUseCurrentLocation(target);
                    }}
                    onDismissGeoNotice={() => setGeoNotice(null)}
                    onOpenLinesTab={() => handleTabChange('lines')}
                    onViewOnMapMobile={() => setMobileView('map')}
                    onToggleFavorite={handleToggleFavorite}
                    onApplyFavorite={handleApplyFavorite}
                    onDeleteFavorite={handleDeleteFavorite}
                    onShareRoute={(route) => {
                      void handleShareRoute(route);
                    }}
                  />
                )}

                {activeTab === 'lines' && (
                  <Suspense fallback={<PlannerLoadingSkeleton />}>
                    <SaetaLinesExplorer
                      branches={dataset.branches}
                      selectedBranchId={selectedBranchId}
                      userLocation={userLocation}
                      isLocatingUser={geoLoadingTarget === 'locate'}
                      onLocateUser={() => {
                        void handleUseCurrentLocation('locate');
                      }}
                      onFocusStopOnMap={handleFocusStopOnMap}
                      onShareBranch={(branch) => {
                        void handleShareBranch(branch);
                      }}
                      onSelectBranch={handleSelectBranch}
                      onClearBranch={() => {
                        setSelectedBranchId(null);
                        setFocusedStop(null);
                      }}
                      onSetOriginFromStop={handleSetOriginFromStop}
                      onSetDestinationFromStop={handleSetDestinationFromStop}
                      onViewBranchOnMapMobile={() => setMobileView('map')}
                    />
                  </Suspense>
                )}

                {activeTab === 'import' && (
                  <Suspense fallback={<PlannerLoadingSkeleton />}>
                    <DataImporterPanel
                      dataset={dataset}
                      onApplyImport={handleApplyImport}
                      onResetToBase={handleResetToBase}
                      onNotify={(message) => showToast(message)}
                      onResetWithUndo={handleResetWithUndo}
                    />
                  </Suspense>
                )}
              </div>
            )}
          </div>
        </section>

        <section
          aria-label="Mapa interactivo de Salta Capital"
          data-audit-section="salta_map"
          className={`${
            mobileView === 'map'
              ? 'flex flex-col flex-1 min-h-[320px] relative'
              : 'hidden md:flex md:flex-col md:h-full md:relative'
          } w-full min-w-0 min-h-[320px] bg-[#000000]`}
        >
          {mapVisible ? (
            <Suspense fallback={<MapLoadingSkeleton />}>
              <SaltaTransitMap
                origin={origin}
                destination={destination}
                selectedRoute={selectedBranch ? null : selectedRoute}
                selectedBranch={selectedBranch}
                focusedStop={focusedStop}
                mapPickTarget={mapPickTarget}
                userLocation={userLocation}
                isLocatingUser={geoLoadingTarget === 'locate'}
                onLocateUser={() => {
                  void handleUseCurrentLocation('locate');
                }}
                onMapPick={handleMapPick}
                onCancelMapPick={() => setMapPickTarget(null)}
                isVisible={mapVisible}
                onBackToDetailsMobile={() => setMobileView(selectedBranch ? 'lines' : 'plan')}
              />
            </Suspense>
          ) : null}
        </section>
      </main>

      <MobileBottomNav
        activeView={mobileView}
        onChangeView={handleMobileViewChange}
      />

      <SaltaToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
