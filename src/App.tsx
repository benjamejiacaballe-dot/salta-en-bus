import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { DataImporterPanel } from './components/DataImporterPanel';
import { MobileBottomNav } from './components/MobileBottomNav';
import { RoutePlannerPanel } from './components/RoutePlannerPanel';
import { SaetaLinesExplorer } from './components/SaetaLinesExplorer';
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
import { findNearestOfflinePlace, reverseGeocodeSalta } from './services/geocoder';
import { GeoLocationError, requestCurrentPosition } from './services/geolocation';
import type {
  BusBranch,
  GeoLocateTarget,
  GeoNotice,
  MapPickTarget,
  MobileView,
  NamedPlace,
  RoutePriority,
  SaetaNetworkDataset,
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
  const [isSplitView, setIsSplitView] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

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
    setOrigin(destination);
    setDestination(origin);
    setSelectedBranchId(null);
  }, [origin, destination]);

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

  const mapVisible = isSplitView || mobileView === 'map';

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-[#000000] text-[#ffffff]">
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
              <div className="py-10 text-center space-y-2" role="status" aria-live="polite">
                <p className="font-display font-bold text-[18px] text-[#ffffff]">
                  Cargando red oficial SAETA
                </p>
                <p className="text-[14px] text-[#b5bdba]">
                  Preparando 23 corredores y sus recorridos calle por calle…
                </p>
              </div>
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
              ? 'flex flex-col flex-1 min-h-[320px]'
              : 'hidden md:flex md:flex-col md:h-full'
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
    </div>
  );
}
