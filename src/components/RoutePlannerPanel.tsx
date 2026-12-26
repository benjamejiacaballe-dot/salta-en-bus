import { type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowsDownUp,
  BookmarkSimple,
  Bus,
  CaretDown,
  CaretRight,
  CaretUp,
  CircleNotch,
  Clock,
  ClockCounterClockwise,
  Compass,
  Footprints,
  GitBranch,
  GpsFix,
  Info,
  MagnifyingGlass,
  MapPin,
  MapTrifold,
  ShareNetwork,
  Square,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  CATEGORY_META,
  type BusBranch,
  type BusLeg,
  type CategoryId,
  type ComputedRoute,
  type FavoriteTrip,
  type FocusedMapPoint,
  type GeoLocateTarget,
  type GeoNotice,
  type MapPickTarget,
  type NamedPlace,
  type RoutePriority,
  type WalkLeg,
} from '../types/transit';
import { haversineMeters } from '../engine/routePlanner';
import { QUICK_TRIP_PRESETS } from '../data/saltaLandmarks';
import {
  searchLocalPlaces,
  searchRemoteSaltaAddress,
  type PlaceSuggestion,
} from '../services/geocoder';

export interface RoutePlannerPanelProps {
  origin: NamedPlace | null;
  destination: NamedPlace | null;
  branches: BusBranch[];
  routes: ComputedRoute[];
  selectedRouteId: string | null;
  priority: RoutePriority;
  mapPickTarget: MapPickTarget;
  geoLoadingTarget: GeoLocateTarget | null;
  geoNotice: GeoNotice | null;
  favorites?: FavoriteTrip[];
  isCurrentFavorite?: boolean;
  recentPlaces?: NamedPlace[];
  onOriginChange: (place: NamedPlace) => void;
  onDestinationChange: (place: NamedPlace) => void;
  onSwap: () => void;
  onPriorityChange: (priority: RoutePriority) => void;
  onSelectRoute: (routeId: string) => void;
  onApplyPreset: (presetId: string) => void;
  onStartMapPick: (target: MapPickTarget) => void;
  onUseCurrentLocation: (target: 'origin' | 'destination') => void;
  onDismissGeoNotice: () => void;
  onToggleFavorite?: () => void;
  onApplyFavorite?: (fav: FavoriteTrip) => void;
  onDeleteFavorite?: (favId: string) => void;
  onShareRoute?: (route: ComputedRoute) => void;
  onFocusStopOnMap?: (point: FocusedMapPoint) => void;
  onOpenLinesTab: () => void;
  onViewOnMapMobile?: () => void;
}

const PRIORITY_OPTIONS: { id: RoutePriority; label: string }[] = [
  { id: 'fastest', label: 'Más rápida' },
  { id: 'direct', label: 'Directa' },
  { id: 'least_walk', label: 'Menos caminata' },
];

function formatMeters(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
  }
  return `${Math.round(meters)} m`;
}

function formatTransfers(transfers: number): string {
  if (transfers === 0) return 'Directo';
  if (transfers === 1) return '1 transbordo';
  return `${transfers} transbordos`;
}

function formatArrivalTime(totalMinutes: number, nowMs: number): string {
  const arrival = new Date(nowMs + totalMinutes * 60_000);
  const hh = String(arrival.getHours()).padStart(2, '0');
  const mm = String(arrival.getMinutes()).padStart(2, '0');
  return `Llega ~${hh}:${mm}`;
}

function buildStopFocusPoint(
  stop: BusLeg['boardStop'],
  branchCode: string,
  accentColor: string
): FocusedMapPoint {
  return {
    id: stop.id,
    lat: stop.lat,
    lng: stop.lng,
    label: stop.name,
    subtitle: stop.street
      ? `${stop.street} · Línea ${branchCode}`
      : `Parada · Línea ${branchCode}`,
    accentColor,
  };
}

function buildRouteHeadline(busLegs: BusLeg[]): string {
  if (busLegs.length === 0) return 'Caminata directa';
  if (busLegs.length === 1) return `Tomá el ${busLegs[0].branchCode} directo`;
  return `Combiná ${busLegs.map((leg) => leg.branchCode).join(' y ')}`;
}

function shouldShowCorridor(branchName: string, corridorName: string): boolean {
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 3);

  const corridorWords = normalize(corridorName);
  if (corridorWords.length === 0) return false;
  const branchWords = new Set(normalize(branchName));
  return !corridorWords.every((word) => branchWords.has(word));
}

function CategoryIcon({
  category,
  className = 'h-4 w-4 shrink-0',
  weight = 'bold',
}: {
  category: CategoryId;
  className?: string;
  weight?: 'regular' | 'bold';
}) {
  if (category === 'urbano') {
    return <Bus className={className} weight={weight} aria-hidden="true" />;
  }
  if (category === 'metropolitano') {
    return <Compass className={className} weight={weight} aria-hidden="true" />;
  }
  return <GitBranch className={className} weight={weight} aria-hidden="true" />;
}

function CategoryBranchPill({
  category,
  branchCode,
}: {
  category: CategoryId;
  branchCode: string;
}) {
  const meta = CATEGORY_META[category];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold leading-none whitespace-nowrap text-[#ffffff]"
      style={{ backgroundColor: meta.color }}
    >
      <CategoryIcon category={category} weight="bold" />
      <span className="sr-only">{meta.label} </span>
      <span className="font-display tracking-tight">{branchCode}</span>
    </span>
  );
}

type ComboboxSuggestion = PlaceSuggestion | (NamedPlace & { source: 'recent' });

interface UnifiedPlaceRowProps {
  id: string;
  label: string;
  ariaSubject: string;
  value: NamedPlace | null;
  placeholder: string;
  kind: 'origin' | 'destination';
  branches: BusBranch[];
  recentPlaces?: NamedPlace[];
  isPickingThis: boolean;
  geoLoadingTarget: GeoLocateTarget | null;
  externalInputRef?: RefObject<HTMLInputElement | null>;
  onSelect: (place: NamedPlace) => void;
  onToggleMapPick: () => void;
  onUseCurrentLocation: (target: 'origin' | 'destination') => void;
}

function UnifiedPlaceRow({
  id,
  label,
  ariaSubject,
  value,
  placeholder,
  kind,
  branches,
  recentPlaces = [],
  isPickingThis,
  geoLoadingTarget,
  externalInputRef,
  onSelect,
  onToggleMapPick,
  onUseCurrentLocation,
}: UnifiedPlaceRowProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = externalInputRef ?? internalInputRef;

  const [inputValue, setInputValue] = useState<string>(value?.label ?? '');
  const [isOpen, setIsOpen] = useState(false);
  const [hasTyped, setHasTyped] = useState(false);
  const [remoteResults, setRemoteResults] = useState<PlaceSuggestion[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    setInputValue(value?.label ?? '');
    setHasTyped(false);
    setRemoteResults([]);
    setIsSearchingRemote(false);
    setIsOpen(false);
    setActiveIndex(-1);
  }, [value?.id, value?.label]);

  const effectiveQuery = hasTyped ? inputValue : '';

  const localResults = useMemo(
    () => searchLocalPlaces(effectiveQuery, branches, 7),
    [effectiveQuery, branches]
  );

  useEffect(() => {
    const trimmed = inputValue.trim();
    const committedLabel = (value?.label ?? '').trim();
    if (!isOpen || !hasTyped || trimmed.length < 4 || trimmed === committedLabel) {
      setRemoteResults([]);
      setIsSearchingRemote(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingRemote(true);

    const timer = window.setTimeout(async () => {
      try {
        const fetched = await searchRemoteSaltaAddress(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setRemoteResults(fetched);
          setIsSearchingRemote(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setRemoteResults([]);
          setIsSearchingRemote(false);
        }
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [inputValue, isOpen, hasTyped, value?.label]);

  const suggestions = useMemo<ComboboxSuggestion[]>(() => {
    const merged: ComboboxSuggestion[] = [];
    const seen = new Set<string>();

    if (!hasTyped && recentPlaces.length > 0) {
      for (const recent of recentPlaces) {
        const key = recent.label.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push({
          ...recent,
          source: 'recent',
        });
      }
    }

    for (const local of localResults) {
      const key = local.label.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(local);
    }

    for (const remote of remoteResults) {
      const key = remote.label.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(remote);
    }

    return merged;
  }, [hasTyped, recentPlaces, localResults, remoteResults]);

  const totalOptions = 1 + suggestions.length;
  const isLocatingThis = geoLoadingTarget === kind;

  useEffect(() => {
    if (!isOpen) return;
    function handleOutsidePointer(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
        setHasTyped(false);
        setInputValue(value?.label ?? '');
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointer);
    return () => document.removeEventListener('pointerdown', handleOutsidePointer);
  }, [isOpen, value?.label]);

  function handleSelectSuggestion(item: ComboboxSuggestion) {
    onSelect({
      id: item.id,
      label: item.label,
      subtitle: item.subtitle,
      lat: item.lat,
      lng: item.lng,
    });
    setInputValue(item.label);
    setHasTyped(false);
    setIsOpen(false);
    setRemoteResults([]);
    setActiveIndex(-1);
    inputRef.current?.blur();
  }

  function handleSelectCurrentLocation() {
    setHasTyped(false);
    setIsOpen(false);
    setRemoteResults([]);
    setActiveIndex(-1);
    inputRef.current?.blur();
    onUseCurrentLocation(kind);
  }

  function handleClear() {
    setInputValue('');
    setHasTyped(true);
    setRemoteResults([]);
    setIsOpen(true);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      setActiveIndex(-1);
      setHasTyped(false);
      setInputValue(value?.label ?? '');
      inputRef.current?.blur();
      return;
    }

    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setIsOpen(true);
      setActiveIndex(0);
      return;
    }

    if (!isOpen || totalOptions === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalOptions);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      if (activeIndex === 0) {
        if (geoLoadingTarget === null) {
          handleSelectCurrentLocation();
        }
      } else {
        const picked = suggestions[activeIndex - 1];
        if (picked) handleSelectSuggestion(picked);
      }
    }
  }

  const activeDescendantId =
    !isOpen || activeIndex < 0
      ? undefined
      : activeIndex === 0
        ? `${listboxId}-opt-gps`
        : suggestions[activeIndex - 1]
          ? `${listboxId}-opt-${activeIndex - 1}`
          : undefined;

  const isOrigin = kind === 'origin';

  return (
    <div
      ref={containerRef}
      className={`relative flex min-h-[54px] w-full min-w-0 items-stretch transition-colors focus-within:bg-[#121212] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#ffffff] ${
        isOrigin
          ? 'rounded-t-[15px] border-b border-[#262626]'
          : 'rounded-b-[15px]'
      } ${isOpen ? 'z-20' : 'z-0'}`}
    >
      <div className="flex w-7 shrink-0 flex-col items-center" aria-hidden="true">
        <div
          className={`flex-1 ${
            isOrigin ? '' : 'w-0 border-l-2 border-dashed border-[#5e5e5e]'
          }`}
        />
        {isOrigin ? (
          <span className="h-3.5 w-3.5 shrink-0 rounded-full border-[2.5px] border-[#ffffff] bg-[#0d0d0d]" />
        ) : (
          <span className="h-3 w-3 shrink-0 rounded-[2px] bg-[#ef443b]" />
        )}
        <div
          className={`flex-1 ${
            isOrigin ? 'w-0 border-l-2 border-dashed border-[#5e5e5e]' : ''
          }`}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <label
          htmlFor={id}
          className="pt-1 text-[12px] font-semibold leading-none text-[#c8d0cd]"
        >
          {label}
        </label>
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          value={inputValue}
          placeholder={placeholder}
          onFocus={() => {
            setIsOpen(true);
            setActiveIndex(-1);
          }}
          onChange={(event) => {
            setInputValue(event.target.value);
            setHasTyped(true);
            setIsOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          className="min-h-[48px] w-full min-w-0 bg-transparent pb-0.5 pr-1 text-[16px] font-medium leading-snug text-[#ffffff] placeholder:font-normal placeholder:text-[#c8d0cd] outline-none focus-visible:outline-none focus-visible:shadow-none"
        />
      </div>

      <div className="flex shrink-0 items-center self-center">
        {inputValue.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={`Borrar ${ariaSubject}`}
            className="salta-press flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] text-[#c8d0cd] hover:bg-[#1a1a1a] hover:text-[#ffffff] focus-visible:outline-offset-[-2px]"
          >
            <X className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          aria-pressed={isPickingThis}
          aria-label={
            isOrigin ? 'Elegir origen en el mapa' : 'Elegir destino en el mapa'
          }
          title={
            isOrigin ? 'Elegir origen en el mapa' : 'Elegir destino en el mapa'
          }
          onClick={onToggleMapPick}
          className={`salta-press flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] focus-visible:outline-offset-[-2px] ${
            isPickingThis
              ? 'bg-[#ffffff] text-[#000000]'
              : 'text-[#c8d0cd] hover:bg-[#1a1a1a] hover:text-[#ffffff]'
          }`}
        >
          <MapPin
            className="h-[18px] w-[18px] shrink-0"
            weight={isPickingThis ? 'bold' : 'regular'}
            aria-hidden="true"
          />
        </button>
      </div>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={`Sugerencias para ${ariaSubject}`}
          className="panel-scroll absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[300px] overflow-y-auto rounded-[12px] border border-[#666666] bg-[#0a0a0a] py-1 shadow-[0_12px_32px_rgba(0,0,0,0.9)]"
        >
          <div className="divide-y divide-[#262626]">
            <button
              id={`${listboxId}-opt-gps`}
              type="button"
              role="option"
              aria-selected={activeIndex === 0}
              disabled={geoLoadingTarget !== null}
              onClick={handleSelectCurrentLocation}
              className={`flex min-h-[48px] w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors disabled:cursor-wait ${
                activeIndex === 0
                  ? 'bg-[#121212]'
                  : 'bg-[#0a0a0a] hover:bg-[#121212]'
              }`}
            >
              {isLocatingThis ? (
                <CircleNotch
                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#ffffff]"
                  weight="bold"
                  aria-hidden="true"
                />
              ) : (
                <GpsFix
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#96d5ff]"
                  weight="bold"
                  aria-hidden="true"
                />
              )}
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[15px] font-semibold leading-snug text-[#ffffff]">
                  Usar mi ubicación actual
                </span>
                <span className="block break-words text-[12px] leading-snug text-[#c8d0cd]">
                  Ubicación por GPS del navegador
                </span>
              </span>
            </button>

            {suggestions.map((item, idx) => {
              const isActive = activeIndex === idx + 1;
              const isRecent = item.source === 'recent';
              return (
                <button
                  key={isRecent ? `recent-${item.id}` : item.id}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => handleSelectSuggestion(item)}
                  className={`flex min-h-[48px] w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors ${
                    isActive
                      ? 'bg-[#121212]'
                      : 'bg-[#0a0a0a] hover:bg-[#121212]'
                  }`}
                >
                  {isRecent ? (
                    <ClockCounterClockwise
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#c8d0cd]"
                      weight="regular"
                      aria-hidden="true"
                    />
                  ) : (
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#c8d0cd]"
                      weight="regular"
                      aria-hidden="true"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-semibold leading-snug text-[#ffffff]">
                      {item.label}
                    </span>
                    <span className="block break-words text-[12px] leading-snug text-[#c8d0cd]">
                      {isRecent
                        ? item.subtitle
                          ? `${item.subtitle} · Reciente`
                          : 'Reciente'
                        : `${
                            item.subtitle ||
                            (item.source === 'osm' ? 'Dirección en Salta' : 'Lugar de Salta')
                          }${item.source === 'osm' ? ' · OSM' : ''}`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {isSearchingRemote && (
            <div className="flex min-h-[48px] items-center gap-2 border-t border-[#262626] px-3.5 py-2.5 text-[13px] font-medium text-[#c8d0cd]">
              <CircleNotch
                className="h-4 w-4 shrink-0 animate-spin"
                weight="bold"
                aria-hidden="true"
              />
              <span>Buscando calles en Salta…</span>
            </div>
          )}

          {!isSearchingRemote && suggestions.length === 0 && (
            <div className="border-t border-[#262626] px-3.5 py-3 text-[13px] leading-relaxed text-[#c8d0cd]">
              No encontramos ese lugar. Probá con un barrio, plaza o marcalo en el mapa.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface RouteItineraryProps {
  route: ComputedRoute;
  destinationLabel: string;
  expandedStopsMap: Record<string, boolean>;
  onToggleStops: (key: string) => void;
  onShareRoute?: (route: ComputedRoute) => void;
  onFocusStopOnMap?: (point: FocusedMapPoint) => void;
  onViewOnMapMobile?: () => void;
}

function RouteItinerary({
  route,
  destinationLabel,
  expandedStopsMap,
  onToggleStops,
  onShareRoute,
  onFocusStopOnMap,
  onViewOnMapMobile,
}: RouteItineraryProps) {
  const baseStopsId = useId();
  const hasBusLegs = route.legs.some((leg) => leg.type === 'bus');
  const lastLeg = route.legs[route.legs.length - 1];
  const lastWalkMatchesDestination =
    lastLeg?.type === 'walk' &&
    lastLeg.toLabel.trim().toLowerCase() === destinationLabel.trim().toLowerCase();
  const showSeparateArrivalRow = Boolean(
    lastLeg && lastLeg.type === 'walk' && !lastWalkMatchesDestination
  );

  function renderWalkLeg(leg: WalkLeg, index: number) {
    const prevLeg = route.legs[index - 1];
    const nextLeg = route.legs[index + 1];
    const isTransferWalk = prevLeg?.type === 'bus' && nextLeg?.type === 'bus';
    const isLastLeg = index === route.legs.length - 1;
    const isTerminalWalk = isLastLeg && lastWalkMatchesDestination;

    return (
      <li key={`walk-${index}`} className="flex items-stretch gap-3">
        <div className="flex w-7 shrink-0 flex-col items-center">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#121212] text-[#b2d3e6]">
            <Footprints className="h-4 w-4" weight="regular" aria-hidden="true" />
          </div>
          {(!isLastLeg || showSeparateArrivalRow) && (
            <div
              className="my-1 min-h-[16px] w-0 flex-1 border-l-2 border-dashed border-[#b2d3e6]"
              aria-hidden="true"
            />
          )}
        </div>

        <div
          className={`min-w-0 flex-1 ${isLastLeg && !showSeparateArrivalRow ? 'pb-0' : 'pb-3'}`}
        >
          {isTransferWalk && (
            <span className="mb-1 inline-flex items-center rounded-full bg-[#121212] px-2.5 py-0.5 text-[12px] font-semibold text-[#ffffff]">
              Transbordo
            </span>
          )}
          <p className="break-words text-[14px] font-medium leading-snug text-[#ffffff]">
            {leg.distanceMeters === 0 ? (
              <>
                En la parada <span className="font-semibold">{leg.toLabel}</span>
              </>
            ) : (
              <>
                Caminá{' '}
                <span className="font-tabular font-semibold">
                  {formatMeters(leg.distanceMeters)}
                </span>{' '}
                hasta <span className="font-semibold">{leg.toLabel}</span>
              </>
            )}
            {isTerminalWalk && (
              <span className="font-semibold text-[#c8d0cd]">
                {' '}
                · {hasBusLegs ? 'Llegada' : 'Destino'}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-[13px] text-[#b2d3e6]">
            {leg.durationMin === 0 ? (
              'A pocos pasos'
            ) : (
              <>
                <span className="font-tabular">{leg.durationMin}</span> min a pie
              </>
            )}
          </p>
        </div>
      </li>
    );
  }

  function renderBusLeg(leg: BusLeg, index: number) {
    const meta = CATEGORY_META[leg.category];
    const toggleKey = `${route.id}-${index}`;
    const isStopsOpen = Boolean(expandedStopsMap[toggleKey]);
    const stopsListId = `${baseStopsId}-${index}`;
    const prevLeg = route.legs[index - 1];
    const isDirectTransfer = prevLeg?.type === 'bus';
    const isLastLeg = index === route.legs.length - 1;
    const displayCorridor = shouldShowCorridor(leg.branchName, leg.corridorName);

    return (
      <li key={`bus-${leg.branchId}-${index}`} className="flex items-stretch gap-3">
        <div className="flex w-7 shrink-0 flex-col items-center">
          <div
            className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-[3px] bg-[#000000]"
            style={{ borderColor: meta.mapStroke }}
            aria-hidden="true"
          />
          <div
            className="my-1 min-h-[20px] w-[3px] flex-1 rounded-full"
            style={{ backgroundColor: meta.mapStroke }}
            aria-hidden="true"
          />
          <div
            className={`mb-0.5 h-3.5 w-3.5 shrink-0 ${isLastLeg ? 'rounded-[3px]' : 'rounded-full'}`}
            style={{ backgroundColor: meta.mapStroke }}
            aria-hidden="true"
          />
          {!isLastLeg && (
            <div
              className="mt-0.5 h-2.5 w-0 border-l-2 border-dashed border-[#5e5e5e]"
              aria-hidden="true"
            />
          )}
        </div>

        <div className={`min-w-0 flex-1 ${isLastLeg ? 'pb-0' : 'pb-3.5'}`}>
          {isDirectTransfer && (
            <span className="mb-1.5 inline-flex items-center rounded-full bg-[#121212] px-2.5 py-0.5 text-[12px] font-semibold text-[#ffffff]">
              Transbordo en parada
            </span>
          )}

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <CategoryBranchPill category={leg.category} branchCode={leg.branchCode} />
            <span className="break-words text-[13px] font-medium text-[#c8d0cd]">
              {leg.directionLabel}
            </span>
          </div>

          <p className="mt-1 break-words text-[13px] text-[#c8d0cd]">
            {leg.branchName}
            {displayCorridor ? ` · ${leg.corridorName}` : ''}
          </p>

          <div className="mt-1.5">
            {onFocusStopOnMap ? (
              <button
                type="button"
                onClick={() =>
                  onFocusStopOnMap(
                    buildStopFocusPoint(leg.boardStop, leg.branchCode, meta.mapStroke)
                  )
                }
                aria-label={`Ver parada ${leg.boardStop.name} en el mapa`}
                className="salta-press -mx-2 flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[10px] px-2 text-left hover:bg-[#121212] focus-visible:outline-offset-[-2px]"
              >
                <span className="min-w-0 flex-1 break-words text-[14px] leading-snug text-[#ffffff]">
                  <span className="text-[#c8d0cd]">Subís en </span>
                  <strong className="font-semibold">{leg.boardStop.name}</strong>
                  {leg.boardStop.street && (
                    <span className="text-[13px] text-[#c8d0cd]"> · {leg.boardStop.street}</span>
                  )}
                </span>
                <MapPin
                  className="h-4 w-4 shrink-0 text-[#c8d0cd]"
                  weight="regular"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <p className="break-words text-[14px] leading-snug text-[#ffffff]">
                <span className="text-[#c8d0cd]">Subís en </span>
                <strong className="font-semibold">{leg.boardStop.name}</strong>
                {leg.boardStop.street && (
                  <span className="text-[13px] text-[#c8d0cd]"> · {leg.boardStop.street}</span>
                )}
              </p>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#c8d0cd]">
            <Clock className="h-3.5 w-3.5 shrink-0" weight="regular" aria-hidden="true" />
            <span>
              Espera ~
              <span className="font-tabular font-medium text-[#ffffff]">{leg.waitMin}</span> min
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Viaje ~
              <span className="font-tabular font-medium text-[#ffffff]">{leg.rideMin}</span> min
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span className="font-tabular font-medium text-[#ffffff]">{leg.stopCount}</span>{' '}
              {leg.stopCount === 1 ? 'parada' : 'paradas'}
            </span>
          </div>

          {leg.intermediateStops.length > 0 && (
            <div className="mt-1">
              <button
                type="button"
                aria-expanded={isStopsOpen}
                aria-controls={stopsListId}
                onClick={() => onToggleStops(toggleKey)}
                className="salta-press -ml-2 inline-flex min-h-[48px] min-w-[48px] items-center gap-1.5 rounded-[10px] px-2 text-[13px] font-semibold text-[#ffffff] hover:bg-[#121212]"
              >
                {isStopsOpen ? (
                  <CaretUp className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                ) : (
                  <CaretDown className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                )}
                <span>
                  {isStopsOpen ? 'Ocultar' : 'Ver'}{' '}
                  <span className="font-tabular">{leg.intermediateStops.length}</span>{' '}
                  {leg.intermediateStops.length === 1
                    ? 'parada intermedia'
                    : 'paradas intermedias'}
                </span>
              </button>

              {isStopsOpen && (
                <ol
                  id={stopsListId}
                  className={`mt-1 space-y-2 pb-2 ${
                    leg.intermediateStops.length > 12
                      ? `panel-scroll max-h-[260px] overflow-y-auto pr-1 ${
                          onFocusStopOnMap ? 'pl-2' : ''
                        }`
                      : ''
                  }`}
                >
                  {leg.intermediateStops.map((stop, stopIdx) =>
                    onFocusStopOnMap ? (
                      <li key={stop.id} className="text-[13px] text-[#c8d0cd]">
                        <button
                          type="button"
                          onClick={() =>
                            onFocusStopOnMap(
                              buildStopFocusPoint(stop, leg.branchCode, meta.mapStroke)
                            )
                          }
                          aria-label={`Ver parada ${stop.name} en el mapa`}
                          className="salta-press -mx-2 flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[10px] px-2 text-left hover:bg-[#121212] focus-visible:outline-offset-[-2px]"
                        >
                          <span className="flex min-w-0 flex-1 items-start gap-2.5">
                            <span
                              className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: meta.mapStroke }}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1 break-words leading-snug">
                              <span className="font-tabular mr-1.5 text-[12px] text-[#c8d0cd]">
                                {stopIdx + 1}.
                              </span>
                              <span className="font-medium text-[#ffffff]">{stop.name}</span>
                              {stop.street && (
                                <span className="block text-[12px] text-[#c8d0cd]">
                                  {stop.street}
                                </span>
                              )}
                            </span>
                          </span>
                          <MapPin
                            className="h-4 w-4 shrink-0 text-[#c8d0cd]"
                            weight="regular"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    ) : (
                      <li
                        key={stop.id}
                        className="flex items-start gap-2.5 text-[13px] text-[#c8d0cd]"
                      >
                        <span
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.mapStroke }}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 break-words leading-snug">
                          <span className="font-tabular mr-1.5 text-[12px] text-[#c8d0cd]">
                            {stopIdx + 1}.
                          </span>
                          <span className="font-medium text-[#ffffff]">{stop.name}</span>
                          {stop.street && (
                            <span className="block text-[12px] text-[#c8d0cd]">{stop.street}</span>
                          )}
                        </span>
                      </li>
                    )
                  )}
                </ol>
              )}
            </div>
          )}

          <div className="mt-1">
            {onFocusStopOnMap ? (
              <button
                type="button"
                onClick={() =>
                  onFocusStopOnMap(
                    buildStopFocusPoint(leg.alightStop, leg.branchCode, meta.mapStroke)
                  )
                }
                aria-label={`Ver parada ${leg.alightStop.name} en el mapa`}
                className="salta-press -mx-2 flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[10px] px-2 text-left hover:bg-[#121212] focus-visible:outline-offset-[-2px]"
              >
                <span className="min-w-0 flex-1 break-words text-[14px] leading-snug text-[#ffffff]">
                  <span className="text-[#c8d0cd]">Bajás en </span>
                  <strong className="font-semibold">{leg.alightStop.name}</strong>
                  {isLastLeg && <span className="font-semibold text-[#c8d0cd]"> · Llegada</span>}
                </span>
                <MapPin
                  className="h-4 w-4 shrink-0 text-[#c8d0cd]"
                  weight="regular"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <p className="break-words text-[14px] leading-snug text-[#ffffff]">
                <span className="text-[#c8d0cd]">Bajás en </span>
                <strong className="font-semibold">{leg.alightStop.name}</strong>
                {isLastLeg && <span className="font-semibold text-[#c8d0cd]"> · Llegada</span>}
              </p>
            )}
          </div>
        </div>
      </li>
    );
  }

  return (
    <div className="mt-2 border-t border-[#262626] px-1 pt-3 pb-2">
      <ol className="m-0 list-none p-0">
        {route.legs.map((leg, index) =>
          leg.type === 'walk' ? renderWalkLeg(leg, index) : renderBusLeg(leg, index)
        )}

        {showSeparateArrivalRow && (
          <li className="flex items-center gap-3 pt-1">
            <div className="flex w-7 shrink-0 items-center justify-center">
              <Square
                className="h-3.5 w-3.5 shrink-0 text-[#ef443b]"
                weight="fill"
                aria-hidden="true"
              />
            </div>
            <p className="min-w-0 flex-1 break-words text-[14px] font-semibold text-[#ffffff]">
              {hasBusLegs ? 'Llegada: ' : 'Destino: '}
              {destinationLabel}
            </p>
          </li>
        )}
      </ol>

      {onShareRoute && (
        <button
          type="button"
          onClick={() => onShareRoute(route)}
          className="salta-press mt-3 hidden min-h-[48px] min-w-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-4 text-[14px] font-semibold text-[#ffffff] hover:bg-[#121212] md:inline-flex"
        >
          <ShareNetwork className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span>Compartir</span>
        </button>
      )}

      {onViewOnMapMobile && (
        <button
          type="button"
          onClick={onViewOnMapMobile}
          className="salta-press mt-3 inline-flex min-h-[48px] min-w-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#ffffff] px-4 text-[14px] font-semibold text-[#000000] hover:bg-[#e6e6e6] md:hidden"
        >
          <MapTrifold className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
          <span>Ver en el mapa</span>
        </button>
      )}
    </div>
  );
}

export function RoutePlannerPanel({
  origin,
  destination,
  branches,
  routes,
  selectedRouteId,
  priority,
  mapPickTarget,
  geoLoadingTarget,
  geoNotice,
  favorites,
  isCurrentFavorite = false,
  recentPlaces,
  onOriginChange,
  onDestinationChange,
  onSwap,
  onPriorityChange,
  onSelectRoute,
  onApplyPreset,
  onStartMapPick,
  onUseCurrentLocation,
  onDismissGeoNotice,
  onToggleFavorite,
  onApplyFavorite,
  onDeleteFavorite,
  onShareRoute,
  onFocusStopOnMap,
  onOpenLinesTab,
  onViewOnMapMobile,
}: RoutePlannerPanelProps) {
  const originInputId = useId();
  const destInputId = useId();
  const destInputRef = useRef<HTMLInputElement>(null);
  const [expandedStopsMap, setExpandedStopsMap] = useState<Record<string, boolean>>({});
  const [expandedMobileRouteId, setExpandedMobileRouteId] = useState<string | null>(null);
  const [swapRotated, setSwapRotated] = useState(false);

  const canCompute = Boolean(origin && destination);
  const isSamePoint = Boolean(
    origin && destination && haversineMeters(origin, destination) < 30
  );
  const isOriginLocating = geoLoadingTarget === 'origin';
  const isDestLocating = geoLoadingTarget === 'destination';
  const isOriginGps = Boolean(origin?.id.startsWith('gps-'));
  const isDestGps = Boolean(destination?.id.startsWith('gps-'));
  const hasFavorites = Boolean(favorites && favorites.length > 0);
  const renderNowMs = routes.length > 0 ? Date.now() : 0;

  const geoNoticeTone =
    geoNotice?.kind === 'error'
      ? 'bg-[#220807] text-[#ffbeb9]'
      : geoNotice?.kind === 'warning'
        ? 'bg-[#211103] text-[#ffcb99]'
        : 'bg-[#06211b] text-[#7be6cd]';

  function handleToggleStops(key: string) {
    setExpandedStopsMap((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  function handlePickAnotherDestination() {
    destInputRef.current?.focus();
    destInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <section
      aria-labelledby="route-planner-heading"
      className="flex w-full min-w-0 max-w-full flex-col bg-[#000000] pb-6 md:pb-2"
    >
      <div className="w-full min-w-0 pb-3">
        <h2
          id="route-planner-heading"
          className="font-display text-[26px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#ffffff] md:text-[28px]"
        >
          ¿A dónde vas en Salta?
        </h2>

        <div className="mt-3 grid w-full min-w-0 grid-cols-[minmax(0,1fr)_48px] items-center gap-2">
          <div className="salta-hero-card relative w-full min-w-0 rounded-[16px] border border-[#5e5e5e] bg-[#0d0d0d]">
            <UnifiedPlaceRow
              id={originInputId}
              label="Desde"
              ariaSubject="origen"
              kind="origin"
              value={origin}
              placeholder="Desde: barrio, plaza o parada"
              branches={branches}
              recentPlaces={recentPlaces}
              isPickingThis={mapPickTarget === 'origin'}
              geoLoadingTarget={geoLoadingTarget}
              onSelect={onOriginChange}
              onToggleMapPick={() =>
                onStartMapPick(mapPickTarget === 'origin' ? null : 'origin')
              }
              onUseCurrentLocation={onUseCurrentLocation}
            />
            <UnifiedPlaceRow
              id={destInputId}
              label="Hasta"
              ariaSubject="destino"
              kind="destination"
              value={destination}
              placeholder="Hasta: barrio, destino o parada"
              branches={branches}
              recentPlaces={recentPlaces}
              isPickingThis={mapPickTarget === 'destination'}
              geoLoadingTarget={geoLoadingTarget}
              externalInputRef={destInputRef}
              onSelect={onDestinationChange}
              onToggleMapPick={() =>
                onStartMapPick(mapPickTarget === 'destination' ? null : 'destination')
              }
              onUseCurrentLocation={onUseCurrentLocation}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setSwapRotated((prev) => !prev);
              onSwap();
            }}
            aria-label="Invertir origen y destino"
            title="Invertir origen y destino"
            className="salta-press flex h-12 w-12 min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border border-[#5e5e5e] bg-[#0a0a0a] text-[#ffffff] hover:bg-[#121212]"
          >
            <ArrowsDownUp
              className={`h-5 w-5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 ${
                swapRotated ? 'rotate-180' : 'rotate-0'
              }`}
              weight="regular"
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="mt-2.5 grid w-full min-w-0 grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={isOriginGps}
            onClick={() => onUseCurrentLocation('origin')}
            disabled={geoLoadingTarget !== null}
            className={`salta-press inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[13px] font-semibold leading-tight disabled:cursor-wait ${
              isOriginLocating
                ? 'border-[#ffffff] bg-[#ffffff] text-[#000000]'
                : isOriginGps
                  ? 'border-[#96d5ff] bg-[#071822] text-[#96d5ff] hover:bg-[#0b2330] disabled:opacity-65'
                  : 'border-[#5e5e5e] bg-[#0a0a0a] text-[#ffffff] hover:bg-[#121212] disabled:opacity-65'
            }`}
          >
            {isOriginLocating ? (
              <CircleNotch
                className="h-4 w-4 shrink-0 animate-spin"
                weight="bold"
                aria-hidden="true"
              />
            ) : (
              <GpsFix
                className="h-4 w-4 shrink-0 text-[#96d5ff]"
                weight={isOriginGps ? 'bold' : 'regular'}
                aria-hidden="true"
              />
            )}
            <span>Desde mi ubicación</span>
          </button>

          <button
            type="button"
            aria-pressed={isDestGps}
            onClick={() => onUseCurrentLocation('destination')}
            disabled={geoLoadingTarget !== null}
            className={`salta-press inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[13px] font-semibold leading-tight disabled:cursor-wait ${
              isDestLocating
                ? 'border-[#ffffff] bg-[#ffffff] text-[#000000]'
                : isDestGps
                  ? 'border-[#96d5ff] bg-[#071822] text-[#96d5ff] hover:bg-[#0b2330] disabled:opacity-65'
                  : 'border-[#5e5e5e] bg-[#0a0a0a] text-[#ffffff] hover:bg-[#121212] disabled:opacity-65'
            }`}
          >
            {isDestLocating ? (
              <CircleNotch
                className="h-4 w-4 shrink-0 animate-spin"
                weight="bold"
                aria-hidden="true"
              />
            ) : (
              <GpsFix
                className="h-4 w-4 shrink-0 text-[#96d5ff]"
                weight={isDestGps ? 'bold' : 'regular'}
                aria-hidden="true"
              />
            )}
            <span>Hasta mi ubicación</span>
          </button>
        </div>

        {geoNotice !== null && (
          <div
            role="alert"
            aria-live={geoNotice.kind === 'error' ? 'assertive' : 'polite'}
            className={`mt-2.5 flex items-center justify-between gap-2 rounded-[12px] pl-3.5 pr-1 py-1 ${geoNoticeTone}`}
          >
            <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug">
              {geoNotice.message}
            </p>
            <button
              type="button"
              onClick={onDismissGeoNotice}
              aria-label="Cerrar aviso de ubicación"
              className="salta-press flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] text-current hover:bg-white/10"
            >
              <X className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
            </button>
          </div>
        )}

        {mapPickTarget !== null && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-3.5 py-2"
          >
            <p className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-[#ffffff]">
              {mapPickTarget === 'origin'
                ? 'Tocá un punto en el mapa para fijar el origen.'
                : 'Tocá un punto en el mapa para fijar el destino.'}
            </p>
            <button
              type="button"
              onClick={() => onStartMapPick(null)}
              className="salta-press inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] border border-[#666666] bg-[#121212] px-3.5 text-[14px] font-semibold text-[#ffffff] hover:bg-[#1e1e1e]"
            >
              Cancelar
            </button>
          </div>
        )}

        {hasFavorites && favorites && (
          <div className="mt-3 w-full min-w-0 max-w-full">
            <p className="mb-1.5 text-[13px] font-semibold text-[#c8d0cd]">
              Tus favoritos
            </p>
            <ul className="salta-scroll-strip m-0 flex w-full min-w-0 max-w-full flex-nowrap list-none gap-2 overflow-x-auto p-0 pb-0.5 snap-x">
              {favorites.map((fav) => (
                <li
                  key={fav.id}
                  className="flex shrink-0 snap-start items-center rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a]"
                >
                  <button
                    type="button"
                    title={fav.label}
                    onClick={() => onApplyFavorite?.(fav)}
                    className={`salta-press inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center gap-2 whitespace-nowrap px-3 text-left text-[14px] font-medium text-[#ffffff] hover:bg-[#121212] focus-visible:outline-offset-[-2px] ${
                      onDeleteFavorite ? 'rounded-l-[11px]' : 'rounded-[11px]'
                    }`}
                  >
                    <BookmarkSimple
                      className="h-4 w-4 shrink-0 text-[#ffffff]"
                      weight="fill"
                      aria-hidden="true"
                    />
                    <span className="max-w-[220px] truncate">{fav.label}</span>
                  </button>
                  {onDeleteFavorite && (
                    <button
                      type="button"
                      onClick={() => onDeleteFavorite(fav.id)}
                      aria-label={`Eliminar favorito ${fav.label}`}
                      className="salta-press flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-r-[11px] border-l border-[#262626] text-[#c8d0cd] hover:bg-[#220807] hover:text-[#ffbeb9] focus-visible:outline-offset-[-2px]"
                    >
                      <Trash
                        className="h-[18px] w-[18px] shrink-0"
                        weight="regular"
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-2.5 w-full min-w-0 max-w-full">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-[#c8d0cd]">
              Viajes frecuentes
            </p>
            {origin && destination && !isSamePoint && onToggleFavorite && (
              <button
                type="button"
                aria-pressed={isCurrentFavorite}
                onClick={onToggleFavorite}
                className={`salta-press inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] border px-3 text-[13px] font-semibold whitespace-nowrap ${
                  isCurrentFavorite
                    ? 'border-[#ffffff] bg-[#ffffff] text-[#000000]'
                    : 'border-[#5e5e5e] bg-[#0a0a0a] text-[#ffffff] hover:bg-[#121212]'
                }`}
              >
                <BookmarkSimple
                  className="h-4 w-4 shrink-0"
                  weight={isCurrentFavorite ? 'fill' : 'regular'}
                  aria-hidden="true"
                />
                <span>{isCurrentFavorite ? 'Guardado' : 'Guardar viaje'}</span>
              </button>
            )}
          </div>
          <div
            role="group"
            className="salta-scroll-strip flex w-full min-w-0 max-w-full flex-nowrap gap-2 overflow-x-auto pb-0.5 snap-x"
            aria-label="Viajes frecuentes sugeridos"
          >
            {QUICK_TRIP_PRESETS.map((preset) => {
              const isPresetActive =
                origin?.id === preset.originId && destination?.id === preset.destinationId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isPresetActive}
                  onClick={() => onApplyPreset(preset.id)}
                  className={`salta-press flex min-h-[48px] min-w-[48px] shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-full border px-3.5 text-[13px] leading-none ${
                    isPresetActive
                      ? 'border-[#ffffff] bg-[#ffffff] font-semibold text-[#000000]'
                      : 'border-[#5e5e5e] bg-[#0a0a0a] font-medium text-[#ffffff] hover:bg-[#121212]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2.5 w-full min-w-0 md:mt-3">
          <div
            role="group"
            aria-label="Prioridad del recorrido"
            className="grid w-full min-w-0 grid-cols-[1fr_0.82fr_1.38fr] gap-1 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] p-1 xl:grid-cols-3"
          >
            {PRIORITY_OPTIONS.map((opt) => {
              const isActive = priority === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onPriorityChange(opt.id)}
                  className={`salta-press flex min-h-[48px] min-w-[48px] items-center justify-center whitespace-nowrap rounded-[10px] px-1.5 text-center text-[13px] font-semibold leading-none xl:px-2 xl:text-[14px] ${
                    isActive
                      ? 'bg-[#ffffff] text-[#000000]'
                      : 'bg-transparent text-[#c8d0cd] hover:bg-[#121212] hover:text-[#ffffff]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex w-full min-w-0 items-center justify-between border-y border-[#262626] py-2">
        <span className="font-display text-[15px] font-bold text-[#c8d0cd]">Cómo llegar</span>
        {canCompute && !isSamePoint && routes.length > 0 && (
          <span className="font-tabular text-[13px] font-semibold text-[#ffffff]">
            {routes.length} {routes.length === 1 ? 'opción' : 'opciones'}
          </span>
        )}
      </div>

      {!canCompute ? (
        <div className="py-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#121212] text-[#ffffff]">
            <MagnifyingGlass className="h-5 w-5" weight="regular" aria-hidden="true" />
          </div>
          <h3 className="mt-3 font-display text-[18px] font-bold text-[#ffffff]">
            Elegí origen y destino
          </h3>
          <p className="mx-auto mt-1.5 max-w-[32ch] text-[14px] leading-relaxed text-[#c8d0cd]">
            Buscá una plaza, barrio o parada, usá tu ubicación o tocá un viaje frecuente para ver qué colectivo te conviene.
          </p>
          <button
            type="button"
            onClick={onOpenLinesTab}
            className="salta-press mt-4 inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-4 text-[14px] font-semibold text-[#ffffff] hover:bg-[#121212]"
          >
            Explorar líneas SAETA
          </button>
        </div>
      ) : isSamePoint ? (
        <div className="py-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#121212] text-[#ffffff]">
            <MapPin className="h-5 w-5" weight="bold" aria-hidden="true" />
          </div>
          <h3 className="mt-3 font-display text-[18px] font-bold text-[#ffffff]">
            Ya estás en tu destino
          </h3>
          <p className="mx-auto mt-1.5 max-w-[34ch] text-[14px] leading-relaxed text-[#c8d0cd]">
            El origen y el destino están a menos de 30 metros. Elegí otro punto para calcular tu recorrido en colectivo.
          </p>
          <button
            type="button"
            onClick={handlePickAnotherDestination}
            className="salta-press mt-4 inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] bg-[#ffffff] px-4 text-[14px] font-semibold text-[#000000] hover:bg-[#e6e6e6]"
          >
            Elegir otro destino
          </button>
        </div>
      ) : routes.length === 0 ? (
        <div className="py-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#220807] text-[#ffbeb9]">
            <WarningCircle className="h-5 w-5" weight="regular" aria-hidden="true" />
          </div>
          <h3 className="mt-3 font-display text-[18px] font-bold text-[#ffffff]">
            Sin recorridos para estos puntos
          </h3>
          <p className="mx-auto mt-1.5 max-w-[34ch] text-[14px] leading-relaxed text-[#c8d0cd]">
            No encontramos una combinación directa ni con transbordo dentro del rango a pie. Probá marcar paradas más cercanas o revisá los corredores activos.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={onOpenLinesTab}
              className="salta-press inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] bg-[#c42b23] px-4 text-[14px] font-semibold text-[#ffffff] hover:bg-[#a8221b]"
            >
              Ver líneas SAETA
            </button>
            <button
              type="button"
              onClick={() => onStartMapPick('origin')}
              className="salta-press inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-4 text-[14px] font-semibold text-[#ffffff] hover:bg-[#121212]"
            >
              Elegir parada en mapa
            </button>
          </div>
        </div>
      ) : (
        <ul className="m-0 w-full min-w-0 list-none p-0">
          {routes.map((route, routeIndex) => {
            const isSelected = route.id === selectedRouteId;
            const isMobileOpen = isSelected && expandedMobileRouteId === route.id;
            const busLegs = route.legs.filter((leg): leg is BusLeg => leg.type === 'bus');
            const detailId = `route-detail-${route.id}`;
            const optionBadge =
              routeIndex === 0
                ? 'Mejor opción'
                : route.transfers === 0 && busLegs.length > 0
                  ? 'Directo'
                  : null;
            const headline = buildRouteHeadline(busLegs);
            const nonEmptyLegs = route.legs.filter(
              (leg) => leg.type === 'bus' || leg.durationMin > 0 || leg.distanceMeters > 0
            );
            const barLegs = nonEmptyLegs.length > 0 ? nonEmptyLegs : route.legs;
            const walkSummary =
              route.totalWalkMeters === 0
                ? 'En parada'
                : `${formatMeters(route.totalWalkMeters)} a pie`;

            return (
              <li
                key={route.id}
                className="w-full min-w-0 border-b border-[#262626] py-2"
              >
                <button
                  type="button"
                  aria-expanded={isSelected}
                  aria-controls={isSelected ? detailId : undefined}
                  onClick={() => {
                    if (isSelected) {
                      setExpandedMobileRouteId((prev) =>
                        prev === route.id ? null : route.id
                      );
                    } else {
                      onSelectRoute(route.id);
                      setExpandedMobileRouteId(null);
                    }
                  }}
                  className={`salta-press flex min-h-[48px] w-full min-w-0 flex-col rounded-[14px] border px-3.5 py-3 text-left ${
                    isSelected
                      ? 'border-[#5e5e5e] bg-[#121212]'
                      : 'border-transparent bg-transparent hover:bg-[#0a0a0a]'
                  }`}
                >
                  <div className="flex w-full min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      {busLegs.length > 0 ? (
                        busLegs.map((leg, idx) => (
                          <span
                            key={`${leg.branchId}-${idx}`}
                            className="inline-flex items-center gap-1.5"
                          >
                            {idx > 0 && (
                              <CaretRight
                                className="h-4 w-4 shrink-0 text-[#c8d0cd]"
                                weight="bold"
                                aria-hidden="true"
                              />
                            )}
                            <CategoryBranchPill
                              category={leg.category}
                              branchCode={leg.branchCode}
                            />
                          </span>
                        ))
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2e4756] px-3 py-1.5 text-[13px] font-bold leading-none text-[#ffffff]">
                          <Footprints className="h-4 w-4 shrink-0" weight="bold" aria-hidden="true" />
                          <span>A pie</span>
                        </span>
                      )}

                      {optionBadge && (
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none whitespace-nowrap ${
                            isSelected
                              ? 'bg-[#ffffff] text-[#000000]'
                              : 'bg-[#121212] text-[#ffffff]'
                          }`}
                        >
                          {optionBadge}
                        </span>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="block">
                        <span className="font-display text-[30px] font-bold leading-none tracking-tight text-[#ffffff] tabular-nums">
                          {route.totalMinutes}
                        </span>
                        <span className="ml-1 text-[14px] font-medium text-[#c8d0cd]">min</span>
                      </span>
                      <span className="mt-1 block whitespace-nowrap text-[12px] leading-none text-[#c8d0cd] tabular-nums">
                        {formatArrivalTime(route.totalMinutes, renderNowMs)}
                      </span>
                    </div>
                  </div>

                  <p className="mt-2 break-words text-[15px] font-semibold leading-snug text-[#ffffff]">
                    {headline}
                  </p>

                  <span
                    className="mt-2 flex h-1.5 w-full gap-1 overflow-hidden rounded-full bg-[#121212]"
                    aria-hidden="true"
                  >
                    {barLegs.map((leg, idx) => {
                      const legDuration =
                        leg.type === 'walk' ? leg.durationMin : leg.waitMin + leg.rideMin;
                      const barColor =
                        leg.type === 'walk'
                          ? '#b2d3e6'
                          : CATEGORY_META[leg.category].mapStroke;
                      return (
                        <span
                          key={`seg-${route.id}-${idx}`}
                          className="block h-full min-w-[4px] rounded-full"
                          style={{
                            flexGrow: Math.max(1, legDuration),
                            flexBasis: 0,
                            backgroundColor: barColor,
                          }}
                        />
                      );
                    })}
                  </span>

                  <p className="mt-2 break-words text-[14px] leading-snug text-[#c8d0cd] tabular-nums">
                    {walkSummary} · {formatTransfers(route.transfers)}
                    {route.busStopCount > 0 &&
                      ` · ${route.busStopCount} ${
                        route.busStopCount === 1 ? 'parada' : 'paradas'
                      }`}
                  </p>
                </button>

                {isSelected && (
                  <div
                    className={`mt-3 flex items-center gap-2 md:hidden ${
                      isMobileOpen ? 'pb-2' : 'pb-4'
                    }`}
                  >
                    {onViewOnMapMobile && (
                      <button
                        type="button"
                        onClick={onViewOnMapMobile}
                        className="salta-press inline-flex min-h-[48px] min-w-[48px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[12px] bg-[#ffffff] px-3 text-[14px] font-semibold text-[#000000] hover:bg-[#e6e6e6]"
                      >
                        <MapTrifold
                          className="h-4 w-4 shrink-0"
                          weight="bold"
                          aria-hidden="true"
                        />
                        <span>Ver en el mapa</span>
                      </button>
                    )}

                    <button
                      type="button"
                      aria-expanded={isMobileOpen}
                      aria-controls={detailId}
                      onClick={() => {
                        const willOpen = !isMobileOpen;
                        setExpandedMobileRouteId((prev) =>
                          prev === route.id ? null : route.id
                        );
                        if (willOpen) {
                          const reduced =
                            typeof window !== 'undefined' &&
                            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                          window.requestAnimationFrame(() => {
                            window.requestAnimationFrame(() => {
                              document.getElementById(detailId)?.scrollIntoView({
                                behavior: reduced ? 'auto' : 'smooth',
                                block: 'nearest',
                              });
                            });
                          });
                        }
                      }}
                      className={`salta-press inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-3.5 text-[14px] font-semibold text-[#ffffff] hover:bg-[#121212] ${
                        onViewOnMapMobile ? 'shrink-0' : 'flex-1'
                      }`}
                    >
                      <span>{isMobileOpen ? 'Ocultar pasos' : 'Ver pasos'}</span>
                      {isMobileOpen ? (
                        <CaretUp
                          className="h-4 w-4 shrink-0"
                          weight="bold"
                          aria-hidden="true"
                        />
                      ) : (
                        <CaretDown
                          className="h-4 w-4 shrink-0"
                          weight="bold"
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    {onShareRoute && (
                      <button
                        type="button"
                        onClick={() => onShareRoute(route)}
                        aria-label="Compartir recorrido"
                        title="Compartir recorrido"
                        className="salta-press inline-flex h-12 w-12 min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] text-[#ffffff] hover:bg-[#121212]"
                      >
                        <ShareNetwork
                          className="h-[18px] w-[18px] shrink-0"
                          weight="regular"
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>
                )}

                {isSelected && (
                  <div
                    id={detailId}
                    className={isMobileOpen ? 'block pb-6 md:pb-0' : 'hidden md:block'}
                  >
                    <RouteItinerary
                      route={route}
                      destinationLabel={destination?.label ?? 'Destino'}
                      expandedStopsMap={expandedStopsMap}
                      onToggleStops={handleToggleStops}
                      onShareRoute={onShareRoute}
                      onFocusStopOnMap={onFocusStopOnMap}
                      onViewOnMapMobile={onViewOnMapMobile}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-start gap-2 pt-3 pb-1 text-[12px] leading-relaxed text-[#c8d0cd]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#c8d0cd]" weight="regular" aria-hidden="true" />
        <p>
          Red oficial SAETA · 68 ramales en Urbano, Metropolitano y Troncales. Tiempos
          estimados.
        </p>
      </div>
    </section>
  );
}
