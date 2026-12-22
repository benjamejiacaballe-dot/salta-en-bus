import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Bus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Crosshair,
  Footprints,
  GitBranch,
  Info,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  Square,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  type BusBranch,
  type BusLeg,
  type CategoryId,
  type ComputedRoute,
  type GeoLocateTarget,
  type GeoNotice,
  type MapPickTarget,
  type NamedPlace,
  type RoutePriority,
  type WalkLeg,
} from '../types/transit';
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
  onOriginChange: (place: NamedPlace) => void;
  onDestinationChange: (place: NamedPlace) => void;
  onSwap: () => void;
  onPriorityChange: (priority: RoutePriority) => void;
  onSelectRoute: (routeId: string) => void;
  onApplyPreset: (presetId: string) => void;
  onStartMapPick: (target: MapPickTarget) => void;
  onUseCurrentLocation: (target: 'origin' | 'destination') => void;
  onDismissGeoNotice: () => void;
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
}: {
  category: CategoryId;
  className?: string;
}) {
  if (category === 'urbano') {
    return <Bus className={className} aria-hidden="true" />;
  }
  if (category === 'metropolitano') {
    return <Compass className={className} aria-hidden="true" />;
  }
  return <GitBranch className={className} aria-hidden="true" />;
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
      <CategoryIcon category={category} />
      <span className="sr-only">{meta.label} </span>
      <span className="font-display tracking-tight">{branchCode}</span>
    </span>
  );
}

interface UnifiedPlaceRowProps {
  id: string;
  label: string;
  ariaSubject: string;
  value: NamedPlace | null;
  placeholder: string;
  kind: 'origin' | 'destination';
  branches: BusBranch[];
  isPickingThis: boolean;
  geoLoadingTarget: GeoLocateTarget | null;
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
  isPickingThis,
  geoLoadingTarget,
  onSelect,
  onToggleMapPick,
  onUseCurrentLocation,
}: UnifiedPlaceRowProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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

  const suggestions = useMemo(() => {
    const seen = new Set(localResults.map((item) => item.label.trim().toLowerCase()));
    const merged: PlaceSuggestion[] = [...localResults];
    for (const remote of remoteResults) {
      const key = remote.label.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(remote);
      }
    }
    return merged;
  }, [localResults, remoteResults]);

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

  function handleSelectSuggestion(item: PlaceSuggestion) {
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

  const activeDescendantId = !isOpen || activeIndex < 0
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
      className={`relative flex min-h-[54px] w-full min-w-0 items-stretch transition-colors focus-within:bg-[#101010] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#ffffff] ${
        isOrigin
          ? 'rounded-t-[15px] border-b border-[#262626]'
          : 'rounded-b-[15px]'
      } ${isOpen ? 'z-20' : 'z-0'}`}
    >
      <div className="flex w-7 shrink-0 flex-col items-center" aria-hidden="true">
        <div
          className={`flex-1 ${
            isOrigin ? '' : 'w-0 border-l-2 border-dashed border-[#404040]'
          }`}
        />
        {isOrigin ? (
          <span className="h-3.5 w-3.5 shrink-0 rounded-full border-[2.5px] border-[#ffffff] bg-[#0a0a0a]" />
        ) : (
          <span className="h-3 w-3 shrink-0 rounded-[2px] bg-[#ef443b]" />
        )}
        <div
          className={`flex-1 ${
            isOrigin ? 'w-0 border-l-2 border-dashed border-[#404040]' : ''
          }`}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <label
          htmlFor={id}
          className="pt-1 text-[12px] font-semibold leading-none text-[#b5bdba]"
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
          className="min-h-[48px] w-full min-w-0 bg-transparent pb-0.5 pr-1 text-[16px] font-medium leading-snug text-[#ffffff] placeholder:font-normal placeholder:text-[#9ca6a2] outline-none focus-visible:outline-none"
        />
      </div>

      <div className="flex shrink-0 items-center self-center">
        {inputValue.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={`Borrar ${ariaSubject}`}
            className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] text-[#b5bdba] transition-colors hover:bg-[#1a1a1a] hover:text-[#ffffff] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffffff]"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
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
          className={`flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffffff] ${
            isPickingThis
              ? 'bg-[#ffffff] text-[#000000]'
              : 'text-[#b5bdba] hover:bg-[#1a1a1a] hover:text-[#ffffff]'
          }`}
        >
          {isOrigin ? (
            <Crosshair className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          ) : (
            <MapPin className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={`Sugerencias para ${ariaSubject}`}
          className="panel-scroll absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[300px] overflow-y-auto rounded-[12px] border border-[#262626] bg-[#0a0a0a] py-1 shadow-[0_12px_32px_rgba(0,0,0,0.9)]"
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
                  ? 'bg-[#161616]'
                  : 'bg-[#0a0a0a] hover:bg-[#161616]'
              }`}
            >
              {isLocatingThis ? (
                <Loader2
                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#ffffff]"
                  aria-hidden="true"
                />
              ) : (
                <LocateFixed
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#7be6cd]"
                  aria-hidden="true"
                />
              )}
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[15px] font-semibold leading-snug text-[#ffffff]">
                  Usar mi ubicación actual
                </span>
                <span className="block break-words text-[12px] leading-snug text-[#b5bdba]">
                  Ubicación por GPS del navegador
                </span>
              </span>
            </button>

            {suggestions.map((item, idx) => {
              const isActive = activeIndex === idx + 1;
              return (
                <button
                  key={item.id}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => handleSelectSuggestion(item)}
                  className={`flex min-h-[48px] w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors ${
                    isActive
                      ? 'bg-[#161616]'
                      : 'bg-[#0a0a0a] hover:bg-[#161616]'
                  }`}
                >
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#b5bdba]"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-semibold leading-snug text-[#ffffff]">
                      {item.label}
                    </span>
                    <span className="block break-words text-[12px] leading-snug text-[#b5bdba]">
                      {item.subtitle ||
                        (item.source === 'osm' ? 'Dirección en Salta' : 'Lugar de Salta')}
                      {item.source === 'osm' ? ' · OSM' : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {isSearchingRemote && (
            <div className="flex min-h-[48px] items-center gap-2 border-t border-[#262626] px-3.5 py-2.5 text-[13px] font-medium text-[#b5bdba]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              <span>Buscando calles en Salta…</span>
            </div>
          )}

          {!isSearchingRemote && suggestions.length === 0 && (
            <div className="border-t border-[#262626] px-3.5 py-3 text-[13px] leading-relaxed text-[#b5bdba]">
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
  onViewOnMapMobile?: () => void;
}

function RouteItinerary({
  route,
  destinationLabel,
  expandedStopsMap,
  onToggleStops,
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
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#141414] text-[#9bc0d6]">
            <Footprints className="h-4 w-4" aria-hidden="true" />
          </div>
          {(!isLastLeg || showSeparateArrivalRow) && (
            <div
              className="my-1 min-h-[16px] w-0 flex-1 border-l-2 border-dashed border-[#9bc0d6]"
              aria-hidden="true"
            />
          )}
        </div>

        <div
          className={`min-w-0 flex-1 ${isLastLeg && !showSeparateArrivalRow ? 'pb-0' : 'pb-3'}`}
        >
          {isTransferWalk && (
            <span className="mb-1 inline-flex items-center rounded-full bg-[#141414] px-2.5 py-0.5 text-[12px] font-semibold text-[#ffffff]">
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
              <span className="font-semibold text-[#b5bdba]">
                {' '}
                · {hasBusLegs ? 'Llegada' : 'Destino'}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-[13px] text-[#9bc0d6]">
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
              className="mt-0.5 h-2.5 w-0 border-l-2 border-dashed border-[#404040]"
              aria-hidden="true"
            />
          )}
        </div>

        <div className={`min-w-0 flex-1 ${isLastLeg ? 'pb-0' : 'pb-3.5'}`}>
          {isDirectTransfer && (
            <span className="mb-1.5 inline-flex items-center rounded-full bg-[#141414] px-2.5 py-0.5 text-[12px] font-semibold text-[#ffffff]">
              Transbordo en parada
            </span>
          )}

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <CategoryBranchPill category={leg.category} branchCode={leg.branchCode} />
            <span className="break-words text-[13px] font-medium text-[#b5bdba]">
              {leg.directionLabel}
            </span>
          </div>

          <p className="mt-1 break-words text-[13px] text-[#b5bdba]">
            {leg.branchName}
            {displayCorridor ? ` · ${leg.corridorName}` : ''}
          </p>

          <div className="mt-1.5">
            <p className="break-words text-[14px] leading-snug text-[#ffffff]">
              <span className="text-[#b5bdba]">Subís en </span>
              <strong className="font-semibold">{leg.boardStop.name}</strong>
              {leg.boardStop.street && (
                <span className="text-[13px] text-[#b5bdba]"> · {leg.boardStop.street}</span>
              )}
            </p>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#b5bdba]">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
            <div className="mt-0.5">
              <button
                type="button"
                aria-expanded={isStopsOpen}
                aria-controls={stopsListId}
                onClick={() => onToggleStops(toggleKey)}
                className="-ml-2 inline-flex min-h-[48px] min-w-[48px] items-center gap-1.5 rounded-[10px] px-2 text-[13px] font-semibold text-[#ffffff] transition-colors hover:bg-[#141414]"
              >
                {isStopsOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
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
                      ? 'panel-scroll max-h-[260px] overflow-y-auto pr-1'
                      : ''
                  }`}
                >
                  {leg.intermediateStops.map((stop, stopIdx) => (
                    <li
                      key={stop.id}
                      className="flex items-start gap-2.5 text-[13px] text-[#b5bdba]"
                    >
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.mapStroke }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 break-words leading-snug">
                        <span className="font-tabular mr-1.5 text-[12px] text-[#b5bdba]">
                          {stopIdx + 1}.
                        </span>
                        <span className="font-medium text-[#ffffff]">{stop.name}</span>
                        {stop.street && (
                          <span className="block text-[12px] text-[#b5bdba]">{stop.street}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <p className="mt-1 break-words text-[14px] leading-snug text-[#ffffff]">
            <span className="text-[#b5bdba]">Bajás en </span>
            <strong className="font-semibold">{leg.alightStop.name}</strong>
            {isLastLeg && <span className="font-semibold text-[#b5bdba]"> · Llegada</span>}
          </p>
        </div>
      </li>
    );
  }

  return (
    <div className="mt-2 border-t border-[#262626] px-1 pt-3 pb-1.5">
      <ol className="m-0 list-none p-0">
        {route.legs.map((leg, index) =>
          leg.type === 'walk' ? renderWalkLeg(leg, index) : renderBusLeg(leg, index)
        )}

        {showSeparateArrivalRow && (
          <li className="flex items-center gap-3 pt-1">
            <div className="flex w-7 shrink-0 items-center justify-center">
              <Square
                className="h-3.5 w-3.5 shrink-0 fill-[#ef443b] stroke-[#ef443b]"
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

      {onViewOnMapMobile && (
        <button
          type="button"
          onClick={onViewOnMapMobile}
          className="mt-3 inline-flex min-h-[48px] min-w-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#ffffff] px-4 text-[14px] font-semibold text-[#000000] transition-colors hover:bg-[#e6e6e6] md:hidden"
        >
          <MapIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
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
  onOriginChange,
  onDestinationChange,
  onSwap,
  onPriorityChange,
  onSelectRoute,
  onApplyPreset,
  onStartMapPick,
  onUseCurrentLocation,
  onDismissGeoNotice,
  onOpenLinesTab,
  onViewOnMapMobile,
}: RoutePlannerPanelProps) {
  const originInputId = useId();
  const destInputId = useId();
  const [expandedStopsMap, setExpandedStopsMap] = useState<Record<string, boolean>>({});
  const [expandedMobileRouteId, setExpandedMobileRouteId] = useState<string | null>(null);

  const canCompute = Boolean(origin && destination);
  const isOriginLocating = geoLoadingTarget === 'origin';
  const isDestLocating = geoLoadingTarget === 'destination';

  const geoNoticeTone =
    geoNotice?.kind === 'error'
      ? 'bg-[#220807] text-[#ff9b95]'
      : geoNotice?.kind === 'warning'
        ? 'bg-[#211103] text-[#ffba7a]'
        : 'bg-[#06211b] text-[#7be6cd]';

  function handleToggleStops(key: string) {
    setExpandedStopsMap((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  return (
    <section
      aria-labelledby="route-planner-heading"
      className="flex w-full min-w-0 max-w-full flex-col bg-[#000000]"
    >
      <div className="w-full min-w-0 pb-2.5 md:pb-3">
        <h2
          id="route-planner-heading"
          className="font-display text-[25px] font-bold leading-tight tracking-[-0.025em] text-[#ffffff]"
        >
          ¿A dónde vas?
        </h2>

        <div className="mt-2.5 grid w-full min-w-0 grid-cols-[minmax(0,1fr)_48px] items-center gap-2 md:mt-3">
          <div className="relative w-full min-w-0 rounded-[16px] border border-[#262626] bg-[#0a0a0a]">
            <UnifiedPlaceRow
              id={originInputId}
              label="Desde"
              ariaSubject="origen"
              kind="origin"
              value={origin}
              placeholder="Desde: barrio, plaza o parada"
              branches={branches}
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
              isPickingThis={mapPickTarget === 'destination'}
              geoLoadingTarget={geoLoadingTarget}
              onSelect={onDestinationChange}
              onToggleMapPick={() =>
                onStartMapPick(mapPickTarget === 'destination' ? null : 'destination')
              }
              onUseCurrentLocation={onUseCurrentLocation}
            />
          </div>

          <button
            type="button"
            onClick={onSwap}
            aria-label="Invertir origen y destino"
            title="Invertir origen y destino"
            className="flex h-12 w-12 min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border border-[#262626] bg-[#0a0a0a] text-[#ffffff] transition-colors hover:bg-[#1a1a1a]"
          >
            <ArrowUpDown className="h-5 w-5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2.5 grid w-full min-w-0 grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUseCurrentLocation('origin')}
            disabled={geoLoadingTarget !== null}
            aria-label="Usar mi ubicación actual como origen"
            className={`inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[13px] font-semibold leading-tight transition-colors disabled:cursor-wait ${
              isOriginLocating
                ? 'border-[#ffffff] bg-[#ffffff] text-[#000000]'
                : 'border-[#262626] bg-[#0a0a0a] text-[#ffffff] hover:bg-[#161616] disabled:opacity-65'
            }`}
          >
            {isOriginLocating ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>Desde mi ubicación</span>
          </button>

          <button
            type="button"
            onClick={() => onUseCurrentLocation('destination')}
            disabled={geoLoadingTarget !== null}
            aria-label="Usar mi ubicación actual como destino"
            className={`inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[13px] font-semibold leading-tight transition-colors disabled:cursor-wait ${
              isDestLocating
                ? 'border-[#ffffff] bg-[#ffffff] text-[#000000]'
                : 'border-[#262626] bg-[#0a0a0a] text-[#ffffff] hover:bg-[#161616] disabled:opacity-65'
            }`}
          >
            {isDestLocating ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>Hasta mi ubicación</span>
          </button>
        </div>

        {geoNotice !== null && (
          <div
            role={geoNotice.kind === 'error' ? 'alert' : 'status'}
            aria-live={geoNotice.kind === 'error' ? 'assertive' : 'polite'}
            className={`mt-2 flex items-center justify-between gap-2 rounded-[12px] pl-3.5 pr-1 py-1 ${geoNoticeTone}`}
          >
            <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug">
              {geoNotice.message}
            </p>
            <button
              type="button"
              onClick={onDismissGeoNotice}
              aria-label="Cerrar aviso de ubicación"
              className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] text-current transition-colors hover:bg-white/10"
            >
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        )}

        {mapPickTarget !== null && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#262626] bg-[#0a0a0a] px-3.5 py-2"
          >
            <p className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-[#ffffff]">
              {mapPickTarget === 'origin'
                ? 'Tocá un punto en el mapa para fijar el origen.'
                : 'Tocá un punto en el mapa para fijar el destino.'}
            </p>
            <button
              type="button"
              onClick={() => onStartMapPick(null)}
              className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[10px] bg-[#161616] px-3.5 text-[14px] font-semibold text-[#ffffff] transition-colors hover:bg-[#262626]"
            >
              Cancelar
            </button>
          </div>
        )}

        <div className="mt-2.5 w-full min-w-0 md:mt-3.5">
          <p className="mb-1 text-[13px] font-semibold text-[#b5bdba] md:mb-1.5">
            Viajes frecuentes
          </p>
          <div
            className="grid w-full min-w-0 grid-cols-2 gap-2"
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
                  className={`flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] border px-2 py-1.5 text-center text-[12px] leading-tight transition-colors sm:text-[13px] ${
                    isPresetActive
                      ? 'border-[#ffffff] bg-[#ffffff] font-semibold text-[#000000]'
                      : 'border-[#262626] bg-[#0a0a0a] font-medium text-[#ffffff] hover:bg-[#161616]'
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
            className="grid w-full min-w-0 grid-cols-[1fr_0.82fr_1.38fr] gap-1 rounded-[12px] border border-[#262626] bg-[#0a0a0a] p-1 xl:grid-cols-3"
          >
            {PRIORITY_OPTIONS.map((opt) => {
              const isActive = priority === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onPriorityChange(opt.id)}
                  className={`flex min-h-[48px] min-w-[48px] items-center justify-center whitespace-nowrap rounded-[10px] px-1.5 text-center text-[13px] font-semibold leading-none transition-colors xl:px-2 xl:text-[14px] ${
                    isActive
                      ? 'bg-[#ffffff] text-[#000000]'
                      : 'bg-transparent text-[#b5bdba] hover:bg-[#161616] hover:text-[#ffffff]'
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
        <span className="font-display text-[15px] font-bold text-[#b5bdba]">Cómo llegar</span>
        {canCompute && routes.length > 0 && (
          <span className="font-tabular text-[13px] font-semibold text-[#ffffff]">
            {routes.length} {routes.length === 1 ? 'opción' : 'opciones'}
          </span>
        )}
      </div>

      {!canCompute ? (
        <div className="py-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#121212] text-[#ffffff]">
            <Search className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 font-display text-[18px] font-bold text-[#ffffff]">
            Elegí origen y destino
          </h3>
          <p className="mx-auto mt-1.5 max-w-[32ch] text-[14px] leading-relaxed text-[#b5bdba]">
            Buscá una plaza, barrio o parada, usá tu ubicación o tocá un viaje frecuente para ver qué colectivo te conviene.
          </p>
          <button
            type="button"
            onClick={onOpenLinesTab}
            className="mt-4 inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] border border-[#262626] bg-[#141414] px-4 text-[14px] font-semibold text-[#ffffff] transition-colors hover:bg-[#222222]"
          >
            Explorar líneas SAETA
          </button>
        </div>
      ) : routes.length === 0 ? (
        <div className="py-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#220807] text-[#ff9b95]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 font-display text-[18px] font-bold text-[#ffffff]">
            Sin recorridos para estos puntos
          </h3>
          <p className="mx-auto mt-1.5 max-w-[34ch] text-[14px] leading-relaxed text-[#b5bdba]">
            No encontramos una combinación directa ni con transbordo dentro del rango a pie. Probá marcar paradas más cercanas o revisá los corredores activos.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={onOpenLinesTab}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] bg-[#c42b23] px-4 text-[14px] font-semibold text-[#ffffff] transition-colors hover:bg-[#a8221b]"
            >
              Ver líneas SAETA
            </button>
            <button
              type="button"
              onClick={() => onStartMapPick('origin')}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-[12px] border border-[#262626] bg-[#141414] px-4 text-[14px] font-semibold text-[#ffffff] transition-colors hover:bg-[#222222]"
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
                  ? 'Directa'
                  : null;
            const headline = buildRouteHeadline(busLegs);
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
                  className={`flex min-h-[48px] w-full min-w-0 flex-col rounded-[14px] border px-3.5 py-3 text-left transition-colors ${
                    isSelected
                      ? 'border-[#2c2c2c] bg-[#0d0d0d]'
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
                              <ChevronRight
                                className="h-4 w-4 shrink-0 text-[#b5bdba]"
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
                          <Footprints className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>A pie</span>
                        </span>
                      )}

                      {optionBadge && (
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none whitespace-nowrap ${
                            isSelected
                              ? 'bg-[#ffffff] text-[#000000]'
                              : 'bg-[#161616] text-[#ffffff]'
                          }`}
                        >
                          {optionBadge}
                        </span>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="font-display text-[30px] font-bold leading-none tracking-tight text-[#ffffff] tabular-nums">
                        {route.totalMinutes}
                      </span>
                      <span className="ml-1 text-[14px] font-medium text-[#b5bdba]">min</span>
                    </div>
                  </div>

                  <p className="mt-2 break-words text-[15px] font-semibold leading-snug text-[#ffffff]">
                    {headline}
                  </p>

                  <p className="mt-1 break-words text-[14px] leading-snug text-[#b5bdba] tabular-nums">
                    {walkSummary} · {formatTransfers(route.transfers)}
                    {route.busStopCount > 0 &&
                      ` · ${route.busStopCount} ${
                        route.busStopCount === 1 ? 'parada' : 'paradas'
                      }`}
                  </p>
                </button>

                {isSelected && (
                  <div
                    className={`mt-3 grid gap-2 pb-6 md:hidden ${
                      onViewOnMapMobile ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {onViewOnMapMobile && (
                      <button
                        type="button"
                        onClick={onViewOnMapMobile}
                        className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded-[12px] bg-[#ffffff] px-3 text-[14px] font-semibold text-[#000000] transition-colors hover:bg-[#e6e6e6]"
                      >
                        <MapIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Ver en el mapa</span>
                      </button>
                    )}

                    <button
                      type="button"
                      aria-expanded={isMobileOpen}
                      aria-controls={detailId}
                      onClick={() =>
                        setExpandedMobileRouteId((prev) =>
                          prev === route.id ? null : route.id
                        )
                      }
                      className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-[12px] bg-[#141414] px-3 text-[14px] font-semibold text-[#ffffff] transition-colors hover:bg-[#222222]"
                    >
                      <span>{isMobileOpen ? 'Ocultar pasos' : 'Ver pasos'}</span>
                      {isMobileOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                )}

                {isSelected && (
                  <div
                    id={detailId}
                    className={isMobileOpen ? 'block' : 'hidden md:block'}
                  >
                    <RouteItinerary
                      route={route}
                      destinationLabel={destination?.label ?? 'Destino'}
                      expandedStopsMap={expandedStopsMap}
                      onToggleStops={handleToggleStops}
                      onViewOnMapMobile={onViewOnMapMobile}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-start gap-2 pt-3 pb-1 text-[12px] leading-relaxed text-[#b5bdba]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#b5bdba]" aria-hidden="true" />
        <p>
          Red oficial SAETA · 68 ramales en Urbano, Metropolitano y Troncales. Tiempos
          estimados.
        </p>
      </div>
    </section>
  );
}
