import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { DataImporterPanel } from './components/DataImporterPanel';
import { MobileBottomNav } from './components/MobileBottomNav';
import { RoutePlannerPanel } from './components/RoutePlannerPanel';
import { SaetaLinesExplorer } from './components/SaetaLinesExplorer';
import { SaltaToast } from './components/SaltaToast';
import { SaltaTransitMap } from './components/SaltaTransitMap';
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
  saveFavoriteTrips,
} from './services/favoritesStore';
import { findNearestOfflinePlace, reverseGeocodeSalta } from './services/geocoder';
import { GeoLocationError, requestCurrentPosition } from './services/geolocation';
import type {
  BusBranch,
  ComputedRoute,
  FavoriteTrip,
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
  lines.push('', 'Calculado en Salta en Bus: https://benjamejiacaballe-dot.github.io/salta-en-bus/');
  return lines.join('\n');
}

function PlannerLoadingSkeleton() {
  return (
    <div className="space-y-5 py-2" role="status" aria-live="polite">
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

export default function App() {
  const [officialDataset, setOfficialDataset] = useState<SaetaNetworkDataset>(EMPTY_DATASET);
  const [dataset, setDataset] = useState<SaetaNetworkDataset>(EMPTY_DATASET);
  const [isLoadingNetwork, setIsLoadingNetwork] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('plan');
  const [mobileView, setMobileView] = useState<MobileView>('plan');

  // Preload a real Salta route immediately (Ciudad del Milagro -> Plaza 9 de Julio)
  const [origin, setOrigin] = useState<NamedPlace | null>(() =>
    landmarkToPlace('ciudad-del-milagro')
  );
  const [destination, setDestination] = useState<NamedPlace | null>(() =>
    landmarkToPlace('plaza-9-de-julio')
  );
  const [priority, setPriority] = useState<RoutePriority>('fastest');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [mapPickTarget, setMapPickTarget] = useState<MapPickTarget>(null);
  const [userLocation, setUserLocation] = useState<UserLocationPoint | null>(null);
  const [geoLoadingTarget, setGeoLoadingTarget] = useState<GeoLocateTarget | null>(null);
  const [geoNotice, setGeoNotice] = useState<GeoNotice | null>(null);
  const [favorites, setFavorites] = useState<FavoriteTrip[]>(() => loadFavoriteTrips());
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastSeqRef = useRef(1);
  const [isSplitView, setIsSplitView] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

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

  const handleApplyPreset = useCallback((presetId: string) => {
    const preset = QUICK_TRIP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const orig = landmarkToPlace(preset.originId);
    const dest = landmarkToPlace(preset.destinationId);
    if (orig && dest) {
      setOrigin(orig);
      setDestination(dest);
      setSelectedBranchId(null);
      setGeoNotice(null);
      setActiveTab('plan');
      setMobileView('plan');
    }
  }, []);

  const handleSelectBranch = useCallback((branch: BusBranch) => {
    setSelectedBranchId(branch.id);
  }, []);

  const handleSetOriginFromStop = useCallback((place: NamedPlace) => {
    setOrigin(place);
    setSelectedBranchId(null);
    setGeoNotice(null);
    setActiveTab('plan');
    setMobileView('plan');
  }, []);

  const handleSetDestinationFromStop = useCallback((place: NamedPlace) => {
    setDestination(place);
    setSelectedBranchId(null);
    setGeoNotice(null);
    setActiveTab('plan');
    setMobileView('plan');
  }, []);

  const handleStartMapPick = useCallback((target: MapPickTarget) => {
    setMapPickTarget(target);
    if (target) {
      setSelectedBranchId(null);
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
    []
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
      } finally {
        setGeoLoadingTarget(null);
      }
    },
    [resolvePlaceAddress]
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
          } w-full bg-[#000000] md:border-r md:border-[#262626] flex-1 min-h-0 h-full overflow-y-auto panel-scroll`}
        >
          <div className="px-4 py-4 md:px-5 md:py-5 xl:px-6 xl:py-6">
            {isLoadingNetwork ? (
              <PlannerLoadingSkeleton />
            ) : (
              <>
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
                    onOriginChange={(place) => {
                      setOrigin(place);
                      setSelectedBranchId(null);
                      setGeoNotice(null);
                    }}
                    onDestinationChange={(place) => {
                      setDestination(place);
                      setSelectedBranchId(null);
                      setGeoNotice(null);
                    }}
                    onSwap={handleSwap}
                    onPriorityChange={setPriority}
                    onSelectRoute={(routeId) => {
                      setSelectedRouteId(routeId);
                      setSelectedBranchId(null);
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
                  <SaetaLinesExplorer
                    branches={dataset.branches}
                    selectedBranchId={selectedBranchId}
                    onSelectBranch={handleSelectBranch}
                    onClearBranch={() => setSelectedBranchId(null)}
                    onSetOriginFromStop={handleSetOriginFromStop}
                    onSetDestinationFromStop={handleSetDestinationFromStop}
                    onViewBranchOnMapMobile={() => setMobileView('map')}
                  />
                )}

                {activeTab === 'import' && (
                  <DataImporterPanel
                    dataset={dataset}
                    onApplyImport={handleApplyImport}
                    onResetToBase={handleResetToBase}
                    onNotify={(message) => showToast(message)}
                    onResetWithUndo={handleResetWithUndo}
                  />
                )}
              </>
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
          <SaltaTransitMap
            origin={origin}
            destination={destination}
            selectedRoute={selectedBranch ? null : selectedRoute}
            selectedBranch={selectedBranch}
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
