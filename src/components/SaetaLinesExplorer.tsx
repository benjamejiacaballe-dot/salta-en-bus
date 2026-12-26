import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bus,
  CircleNotch,
  Compass,
  GpsFix,
  MagnifyingGlass,
  MapPin,
  MapTrifold,
  Path,
  ShareNetwork,
  X,
} from '@phosphor-icons/react';
import { groupBranchesByCategory } from '../data/saetaNetwork';
import { haversineMeters } from '../engine/routePlanner';
import {
  CATEGORY_META,
  type BusBranch,
  type BusStop,
  type CategoryId,
  type FocusedMapPoint,
  type NamedPlace,
  type UserLocationPoint,
} from '../types/transit';

export interface SaetaLinesExplorerProps {
  branches: BusBranch[];
  selectedBranchId: string | null;
  onSelectBranch: (branch: BusBranch) => void;
  onClearBranch?: () => void;
  onSetOriginFromStop: (place: NamedPlace) => void;
  onSetDestinationFromStop: (place: NamedPlace) => void;
  onViewBranchOnMapMobile?: () => void;
  userLocation?: UserLocationPoint | null;
  isLocatingUser?: boolean;
  onLocateUser?: () => void;
  onFocusStopOnMap?: (point: FocusedMapPoint) => void;
  onShareBranch?: (branch: BusBranch) => void;
}

type DetailTab = 'stops' | 'route';

const INITIAL_VISIBLE_STOPS = 20;
const NEARBY_RADIUS_METERS = 550;
const MAX_NEARBY_BRANCHES = 8;

interface CategoryVisualStyle {
  tabActive: string;
  tabInactive: string;
  badgeBg: string;
  tintBg: string;
  tintInk: string;
  cta: string;
}

const CATEGORY_STYLES: Record<CategoryId, CategoryVisualStyle> = {
  urbano: {
    tabActive: 'border-[#c42b23] bg-[#c42b23] text-[#ffffff]',
    tabInactive:
      'border-[#5e5e5e] bg-[#220807] text-[#ffbeb9] hover:border-[#ffbeb9] hover:bg-[#330d0b]',
    badgeBg: 'bg-[#c42b23]',
    tintBg: 'bg-[#220807]',
    tintInk: 'text-[#ffbeb9]',
    cta: 'bg-[#c42b23] hover:bg-[#a8221b]',
  },
  metropolitano: {
    tabActive: 'border-[#167863] bg-[#167863] text-[#ffffff]',
    tabInactive:
      'border-[#5e5e5e] bg-[#06211b] text-[#7be6cd] hover:border-[#7be6cd] hover:bg-[#0c332b]',
    badgeBg: 'bg-[#167863]',
    tintBg: 'bg-[#06211b]',
    tintInk: 'text-[#7be6cd]',
    cta: 'bg-[#167863] hover:bg-[#115e4e]',
  },
  troncal: {
    tabActive: 'border-[#a85008] bg-[#a85008] text-[#ffffff]',
    tabInactive:
      'border-[#5e5e5e] bg-[#211103] text-[#ffcb99] hover:border-[#ffcb99] hover:bg-[#331b06]',
    badgeBg: 'bg-[#a85008]',
    tintBg: 'bg-[#211103]',
    tintInk: 'text-[#ffcb99]',
    cta: 'bg-[#a85008] hover:bg-[#8a4005]',
  },
};

const CATEGORY_ORDER: CategoryId[] = ['urbano', 'metropolitano', 'troncal'];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function expandBarrios(raw: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of raw) {
    const trimmed = entry.trim();
    if (!trimmed) continue;

    const shouldSplit = trimmed.length > 40 || /[–—]/.test(trimmed);
    const parts = shouldSplit
      ? trimmed.split(/\s*[–—]\s*|\s+-\s+/)
      : [trimmed];

    for (const part of parts) {
      const clean = part.trim();
      if (!clean) continue;
      const key = normalizeText(clean);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(clean);
      }
    }
  }

  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stopToNamedPlace(stop: BusStop, branch: BusBranch): NamedPlace {
  return {
    id: stop.id,
    label: stop.name,
    subtitle: stop.street
      ? `${stop.street} · Línea ${branch.code}`
      : `Parada de línea ${branch.code}`,
    lat: stop.lat,
    lng: stop.lng,
  };
}

function getShortBranchLabel(branch: BusBranch): string {
  const rawName = branch.name.trim();
  const code = branch.code.trim();
  if (!rawName || normalizeText(rawName) === normalizeText(code)) {
    return '';
  }

  let label = rawName;

  // Strip exact code prefix followed by whitespace (e.g. "1A San Carlos", "TNS Troncal Norte - Sur")
  label = label.replace(
    new RegExp(`^${escapeRegExp(code)}(?:\\s+|$)`, 'i'),
    ''
  );

  // Strip slash-separated code prefix (e.g. "5D / 6D Huaico - Mirasoles")
  const slashParts = code
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (slashParts.length > 1) {
    const slashPattern = slashParts.map(escapeRegExp).join('\\s*/\\s*');
    label = label.replace(new RegExp(`^${slashPattern}(?:\\s+|$)`, 'i'), '');
  }

  // Strip base code before hyphen (e.g. "4A-R" -> "4A Roberto Romero", "7E-P" -> "7E Pinares")
  if (code.includes('-')) {
    const baseCode = code.split('-')[0].trim();
    label = label.replace(new RegExp(`^${escapeRegExp(baseCode)}\\s+`, 'i'), '');
  }

  // Strip leading bare digit matching code prefix (e.g. "1SA" -> "1 San Agustín (RP 21)")
  const leadDigitMatch = code.match(/^(\d+)[A-Za-z]/);
  if (leadDigitMatch) {
    const leadDigit = leadDigitMatch[1];
    label = label.replace(
      new RegExp(`^${leadDigit}\\s+(?=[A-Za-zÁÉÍÓÚÑáéíóúñ])`),
      ''
    );
  }

  // For troncal codes, remove redundant "Troncal" or "Enlace" prefix after the badge
  if (branch.category === 'troncal') {
    label = label.replace(/^(?:Troncal|Enlace)\s+/i, '');
  }

  label = label.replace(/^[-–—·/\s]+/, '').trim();
  if (!label || normalizeText(label) === normalizeText(code)) {
    return '';
  }

  return label;
}

function buildBranchSearchText(branch: BusBranch): string {
  const codeTokens = branch.code
    .split(/[/-]/)
    .map((part) => part.trim())
    .filter(Boolean);

  // Allow queries like "Corredor 6" to find combined codes such as "5D/6D"
  const extraCorridors: string[] = [];
  if (branch.code.includes('/')) {
    for (const part of codeTokens) {
      const digitMatch = part.match(/^(\d+)/);
      if (digitMatch) {
        extraCorridors.push(`corredor ${digitMatch[1]}`);
      }
    }
  }

  return [
    branch.code,
    codeTokens.join(' '),
    extraCorridors.join(' '),
    branch.name,
    branch.corridorName,
    branch.category,
    CATEGORY_META[branch.category].label,
    branch.terminal ?? '',
    branch.pois?.join(' ') ?? '',
    branch.barrios.join(' '),
    branch.recorridoLiteral,
    branch.stops.map((s) => `${s.name} ${s.street ?? ''}`).join(' '),
  ].join(' ');
}

function getStatusBadge(status: BusBranch['dataStatus']): {
  label: string;
  className: string;
} {
  if (status === 'usuario') {
    return { label: 'Propio', className: 'bg-[#06211b] text-[#7be6cd]' };
  }
  if (status === 'oficial') {
    return { label: 'Oficial', className: 'bg-[#06211b] text-[#7be6cd]' };
  }
  return { label: 'Base', className: 'bg-[#121212] text-[#c8d0cd]' };
}

function CategoryIcon({
  category,
  className,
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
    return (
      <Compass className={className} weight={weight} aria-hidden="true" />
    );
  }
  return <Path className={className} weight={weight} aria-hidden="true" />;
}

function formatBranchCount(count: number): string {
  return count === 1 ? '1 ramal' : `${count} ramales`;
}

export function SaetaLinesExplorer({
  branches,
  selectedBranchId,
  onSelectBranch,
  onClearBranch,
  onSetOriginFromStop,
  onSetDestinationFromStop,
  onViewBranchOnMapMobile,
  userLocation = null,
  isLocatingUser = false,
  onLocateUser,
  onFocusStopOnMap,
  onShareBranch,
}: SaetaLinesExplorerProps) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryId>('urbano');
  const [dismissedBranchId, setDismissedBranchId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('stops');
  const [stopQuery, setStopQuery] = useState('');
  const [visibleStopsCount, setVisibleStopsCount] = useState(INITIAL_VISIBLE_STOPS);
  const [showNearby, setShowNearby] = useState(false);

  useEffect(() => {
    setDismissedBranchId(null);
  }, [selectedBranchId]);

  const selectedBranch = useMemo(() => {
    if (!selectedBranchId || selectedBranchId === dismissedBranchId) return null;
    return branches.find((branch) => branch.id === selectedBranchId) ?? null;
  }, [branches, selectedBranchId, dismissedBranchId]);

  const expandedSelectedBarrios = useMemo(
    () => (selectedBranch ? expandBarrios(selectedBranch.barrios) : []),
    [selectedBranch]
  );

  // Reset branch detail controls whenever the user switches to a different branch
  useEffect(() => {
    setDetailTab('stops');
    setStopQuery('');
    setVisibleStopsCount(INITIAL_VISIBLE_STOPS);
  }, [selectedBranch?.id]);

  const isNearbyPanelVisible =
    showNearby && (isLocatingUser || Boolean(userLocation));

  const nearbyBranches = useMemo(() => {
    if (!userLocation) return [];

    const results: Array<{
      branch: BusBranch;
      closestStop: BusStop;
      distanceMeters: number;
    }> = [];

    for (const branch of branches) {
      let closestStop: BusStop | null = null;
      let minDistance = Infinity;

      for (const stop of branch.stops) {
        const distance = haversineMeters(userLocation, stop);
        if (distance < minDistance) {
          minDistance = distance;
          closestStop = stop;
        }
      }

      if (closestStop && minDistance <= NEARBY_RADIUS_METERS) {
        results.push({
          branch,
          closestStop,
          distanceMeters: Math.round(minDistance),
        });
      }
    }

    results.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return results.slice(0, MAX_NEARBY_BRANCHES);
  }, [branches, userLocation]);

  const handleToggleNearby = () => {
    if (isNearbyPanelVisible) {
      setShowNearby(false);
      return;
    }
    if (!userLocation) {
      if (onLocateUser) {
        setShowNearby(true);
        onLocateUser();
      }
      return;
    }
    setShowNearby(true);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryId, number> = {
      urbano: 0,
      metropolitano: 0,
      troncal: 0,
    };
    for (const branch of branches) {
      counts[branch.category] += 1;
    }
    return counts;
  }, [branches]);

  const normalizedQuery = normalizeText(query);
  const hasQuery = normalizedQuery.length > 0;

  const filteredBranches = useMemo(() => {
    if (!hasQuery) return branches;
    return branches.filter((branch) =>
      normalizeText(buildBranchSearchText(branch)).includes(normalizedQuery)
    );
  }, [branches, hasQuery, normalizedQuery]);

  const groupedAll = useMemo(
    () => groupBranchesByCategory(filteredBranches),
    [filteredBranches]
  );

  const visibleGroups = useMemo(() => {
    if (hasQuery) {
      return groupedAll.filter((group) => group.corridors.length > 0);
    }
    return groupedAll.filter((group) => group.id === activeCategory);
  }, [groupedAll, hasQuery, activeCategory]);

  const handleBackToCatalog = () => {
    if (onClearBranch) {
      onClearBranch();
    } else {
      setDismissedBranchId(selectedBranchId);
    }
  };

  // ===================== MODO 2: FICHA ENFOCADA DEL RAMAL =====================
  if (selectedBranch) {
    const style = CATEGORY_STYLES[selectedBranch.category];
    const statusBadge = getStatusBadge(selectedBranch.dataStatus);
    const sortedStops = [...selectedBranch.stops]
      .sort((a, b) => a.order - b.order)
      .map((stop, index) => ({ stop, displayNumber: index + 1 }));

    const normalizedStopQuery = normalizeText(stopQuery);
    const hasStopQuery = normalizedStopQuery.length > 0;
    const filteredStops = hasStopQuery
      ? sortedStops.filter(({ stop }) =>
          normalizeText(`${stop.name} ${stop.street ?? ''}`).includes(
            normalizedStopQuery
          )
        )
      : sortedStops;

    const displayedStops = hasStopQuery
      ? filteredStops
      : filteredStops.slice(0, visibleStopsCount);
    const remainingStopsCount = Math.max(
      0,
      filteredStops.length - displayedStops.length
    );

    const hasTerminal = Boolean(
      selectedBranch.terminal && selectedBranch.terminal.trim().length > 0
    );

    return (
      <section
        aria-labelledby="saeta-branch-heading"
        className="w-full min-w-0 space-y-4"
      >
        <div>
          <button
            type="button"
            onClick={handleBackToCatalog}
            className="salta-press -ml-3 inline-flex min-h-[48px] items-center gap-2 rounded-[12px] px-3 text-[14px] font-semibold text-[#ffffff] hover:bg-[#121212]"
          >
            <ArrowLeft
              className="h-[18px] w-[18px] shrink-0"
              weight="regular"
              aria-hidden="true"
            />
            Todas las líneas
          </button>
        </div>

        {/* Branch hero header */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`font-display inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-1.5 text-[15px] font-bold leading-none text-[#ffffff] tabular-nums ${style.badgeBg}`}
              >
                <CategoryIcon
                  category={selectedBranch.category}
                  className="h-4 w-4 shrink-0"
                  weight="bold"
                />
                {selectedBranch.code}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none ${statusBadge.className}`}
              >
                {statusBadge.label}
              </span>
            </div>

            {onShareBranch && (
              <button
                type="button"
                onClick={() => onShareBranch(selectedBranch)}
                className="salta-press inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-3 text-[13px] font-semibold text-[#ffffff] hover:bg-[#121212]"
              >
                <ShareNetwork
                  className="h-4 w-4 shrink-0 text-[#c8d0cd]"
                  weight="regular"
                  aria-hidden="true"
                />
                Compartir
              </button>
            )}
          </div>

          <h2
            id="saeta-branch-heading"
            className="font-display mt-2.5 text-[22px] font-bold leading-tight text-[#ffffff] break-words"
          >
            {selectedBranch.name.trim().toLowerCase() ===
            selectedBranch.code.trim().toLowerCase()
              ? `${selectedBranch.code} · ${selectedBranch.corridorName}`
              : selectedBranch.name}
          </h2>

          <p className="mt-1.5 text-[14px] leading-snug text-[#c8d0cd] tabular-nums">
            {selectedBranch.corridorName} · Cada ~{selectedBranch.headwayMin}{' '}
            min · {sortedStops.length} paradas ·{' '}
            {selectedBranch.bidirectional ? 'Ida y vuelta' : 'Circuito oficial'}
          </p>

          {onViewBranchOnMapMobile && (
            <button
              type="button"
              onClick={onViewBranchOnMapMobile}
              className={`salta-press mt-3.5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[12px] px-4 font-display text-[15px] font-semibold text-[#ffffff] md:hidden ${style.cta}`}
            >
              <MapTrifold
                className="h-[19px] w-[19px] shrink-0"
                weight="bold"
                aria-hidden="true"
              />
              Ver en el mapa
            </button>
          )}
        </div>

        {/* 2-tab clean selector */}
        <div
          role="tablist"
          aria-label="Información del ramal"
          className="grid grid-cols-2 gap-2 rounded-[12px] border border-[#262626] bg-[#0a0a0a] p-1"
        >
          <button
            type="button"
            role="tab"
            id="saeta-detail-tab-stops"
            aria-selected={detailTab === 'stops'}
            aria-controls="saeta-detail-panel-stops"
            onClick={() => setDetailTab('stops')}
            className={`salta-press min-h-[48px] rounded-[10px] px-2 text-[13px] leading-tight tabular-nums sm:text-[14px] ${
              detailTab === 'stops'
                ? 'bg-[#ffffff] font-semibold text-[#000000]'
                : 'font-medium text-[#c8d0cd] hover:bg-[#121212] hover:text-[#ffffff]'
            }`}
          >
            Paradas ({sortedStops.length})
          </button>
          <button
            type="button"
            role="tab"
            id="saeta-detail-tab-route"
            aria-selected={detailTab === 'route'}
            aria-controls="saeta-detail-panel-route"
            onClick={() => setDetailTab('route')}
            className={`salta-press min-h-[48px] rounded-[10px] px-2 text-[13px] leading-tight sm:text-[14px] ${
              detailTab === 'route'
                ? 'bg-[#ffffff] font-semibold text-[#000000]'
                : 'font-medium text-[#c8d0cd] hover:bg-[#121212] hover:text-[#ffffff]'
            }`}
          >
            Recorrido y barrios
          </button>
        </div>

        {/* Tab 1: Paradas */}
        {detailTab === 'stops' && (
          <div
            role="tabpanel"
            id="saeta-detail-panel-stops"
            aria-labelledby="saeta-detail-tab-stops"
            className="min-w-0 space-y-3"
          >
            {sortedStops.length > 10 && (
              <div className="space-y-1.5">
                <label htmlFor="saeta-stop-filter" className="sr-only">
                  Filtrar parada o calle
                </label>
                <div className="flex min-h-[48px] w-full items-center rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] transition-colors hover:border-[#666666] focus-within:border-[#ffffff] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#ffffff] focus-within:shadow-[0_0_0_4px_#000000]">
                  <MagnifyingGlass
                    className="ml-3 h-[18px] w-[18px] shrink-0 text-[#c8d0cd]"
                    weight="regular"
                    aria-hidden="true"
                  />
                  <input
                    id="saeta-stop-filter"
                    type="text"
                    value={stopQuery}
                    onChange={(event) => setStopQuery(event.target.value)}
                    placeholder="Filtrar parada o calle…"
                    autoComplete="off"
                    className="min-h-[48px] min-w-0 flex-1 bg-transparent px-2 text-[15px] text-[#ffffff] placeholder:text-[#c8d0cd] outline-none focus-visible:outline-none focus-visible:shadow-none"
                  />
                  {hasStopQuery && (
                    <button
                      type="button"
                      onClick={() => setStopQuery('')}
                      aria-label="Limpiar filtro de paradas"
                      title="Limpiar filtro de paradas"
                      className="salta-press flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-r-[11px] text-[#c8d0cd] hover:bg-[#121212] hover:text-[#ffffff]"
                    >
                      <X
                        className="h-[18px] w-[18px]"
                        weight="regular"
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>
                {hasStopQuery && (
                  <p
                    aria-live="polite"
                    className="text-[12px] text-[#c8d0cd] tabular-nums"
                  >
                    {filteredStops.length === 0
                      ? `Sin paradas para «${stopQuery.trim()}».`
                      : `${filteredStops.length} ${
                          filteredStops.length === 1
                            ? 'parada encontrada'
                            : 'paradas encontradas'
                        }.`}
                  </p>
                )}
              </div>
            )}

            <p className="text-[13px] leading-snug text-[#c8d0cd]">
              {onFocusStopOnMap
                ? 'Tocá una parada para verla en el mapa, o “Salir” / “Llegar” para calcular tu viaje.'
                : 'Tocá “Salir” o “Llegar” para calcular tu viaje desde esa parada.'}
            </p>

            {displayedStops.length === 0 ? (
              <div className="rounded-[16px] border border-[#262626] bg-[#0a0a0a] px-4 py-4 text-[14px] text-[#ffffff]">
                <p>No encontramos paradas para &laquo;{stopQuery.trim()}&raquo;.</p>
                <button
                  type="button"
                  onClick={() => setStopQuery('')}
                  className="salta-press mt-3 inline-flex min-h-[48px] items-center justify-center rounded-[12px] bg-[#ffffff] px-4 font-display text-[14px] font-semibold text-[#000000] hover:bg-[#c8d0cd]"
                >
                  Ver todas las paradas
                </button>
              </div>
            ) : (
              <>
                <ol className="divide-y divide-[#262626]">
                  {displayedStops.map(({ stop, displayNumber }, stopIndex) => {
                    const isFirstVisible = stopIndex === 0;
                    const isLastVisible = stopIndex === displayedStops.length - 1;
                    const isCabecera = displayNumber === 1;
                    const isTerminal =
                      sortedStops.length >= 2 &&
                      displayNumber === sortedStops.length;
                    const strokeColor =
                      CATEGORY_META[selectedBranch.category].mapStroke;

                    const stopContent = (
                      <>
                        <span className="relative flex w-8 shrink-0 items-center justify-center self-stretch -my-3">
                          {!isFirstVisible && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-0 bottom-1/2 left-1/2 w-[2px] -translate-x-1/2"
                              style={{ backgroundColor: strokeColor }}
                            />
                          )}
                          {!isLastVisible && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 bottom-0 left-1/2 w-[2px] -translate-x-1/2"
                              style={{ backgroundColor: strokeColor }}
                            />
                          )}
                          <span
                            className={`font-tabular relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-semibold ${style.tintBg} ${style.tintInk} ${
                              isCabecera || isTerminal ? 'border-2' : ''
                            }`}
                            style={
                              isCabecera || isTerminal
                                ? { borderColor: strokeColor }
                                : undefined
                            }
                          >
                            {displayNumber}
                          </span>
                        </span>
                        <div className="min-w-0 flex-1">
                          {(isCabecera || isTerminal) && (
                            <span className="block text-[12px] font-semibold leading-tight text-[#c8d0cd]">
                              {isCabecera ? 'Cabecera' : 'Terminal'}
                            </span>
                          )}
                          <p className="text-[15px] font-medium leading-snug text-[#ffffff] break-words">
                            {stop.name}
                            {onFocusStopOnMap && (
                              <MapPin
                                className="ml-1 -mt-0.5 inline-block h-3.5 w-3.5 align-middle text-[#c8d0cd]"
                                weight="regular"
                                aria-hidden="true"
                              />
                            )}
                          </p>
                          {stop.street &&
                            normalizeText(stop.street) !==
                              normalizeText(stop.name) && (
                              <p className="text-[12px] leading-snug text-[#c8d0cd] break-words">
                                {stop.street}
                              </p>
                            )}
                        </div>
                      </>
                    );

                    return (
                      <li
                        key={stop.id}
                        className="salta-list-item flex min-w-0 items-stretch justify-between gap-2"
                      >
                        {onFocusStopOnMap ? (
                          <button
                            type="button"
                            onClick={() =>
                              onFocusStopOnMap({
                                id: stop.id,
                                lat: stop.lat,
                                lng: stop.lng,
                                label: stop.name,
                                subtitle: stop.street
                                  ? `${stop.street} · Línea ${selectedBranch.code}`
                                  : `Parada ${displayNumber} · Línea ${selectedBranch.code}`,
                                accentColor: strokeColor,
                              })
                            }
                            aria-label={`Ver parada ${stop.name} en el mapa`}
                            className="salta-press min-h-[48px] min-w-0 flex-1 flex items-center gap-2.5 text-left rounded-[10px] px-1.5 -ml-1.5 py-3 hover:bg-[#121212]"
                          >
                            {stopContent}
                          </button>
                        ) : (
                          <div className="min-h-[48px] min-w-0 flex-1 flex items-center gap-2.5 py-3">
                            {stopContent}
                          </div>
                        )}

                        <div className="flex shrink-0 items-center gap-2 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              onSetOriginFromStop(
                                stopToNamedPlace(stop, selectedBranch)
                              )
                            }
                            aria-label={`Salir desde ${stop.name}`}
                            className="salta-press min-h-[48px] min-w-[66px] rounded-[12px] border border-[#5e5e5e] bg-[#121212] px-2.5 text-[13px] font-semibold text-[#ffffff] hover:border-[#c8d0cd] hover:bg-[#1f1f1f]"
                          >
                            Salir
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSetDestinationFromStop(
                                stopToNamedPlace(stop, selectedBranch)
                              )
                            }
                            aria-label={`Llegar hasta ${stop.name}`}
                            className="salta-press min-h-[48px] min-w-[66px] rounded-[12px] border border-[#5e5e5e] bg-[#220807] px-2.5 text-[13px] font-semibold text-[#ffbeb9] hover:border-[#ffbeb9] hover:bg-[#330d0b]"
                          >
                            Llegar
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>

                {remainingStopsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setVisibleStopsCount(sortedStops.length)}
                    className="salta-press flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-4 font-display text-[14px] font-semibold text-[#ffffff] hover:border-[#666666] hover:bg-[#121212]"
                  >
                    Mostrar todas las paradas ({remainingStopsCount} más)
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 2: Recorrido y barrios */}
        {detailTab === 'route' && (
          <div
            role="tabpanel"
            id="saeta-detail-panel-route"
            aria-labelledby="saeta-detail-tab-route"
            className="min-w-0 divide-y divide-[#262626]"
          >
            {hasTerminal && (
              <div className="space-y-1.5 py-3.5 first:pt-1">
                <h3 className="font-display text-[14px] font-bold text-[#ffffff]">
                  Terminal de línea
                </h3>
                <p className="max-w-[65ch] text-[14px] leading-relaxed text-[#c8d0cd] break-words">
                  {selectedBranch.terminal}
                </p>
              </div>
            )}

            {expandedSelectedBarrios.length > 0 && (
              <div className="space-y-2 py-3.5 first:pt-1">
                <h3 className="font-display text-[14px] font-bold text-[#ffffff]">
                  Barrios y zonas
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {expandedSelectedBarrios.map((barrio, barrioIndex) => (
                    <span
                      key={`${barrio}-${barrioIndex}`}
                      className="rounded-full bg-[#121212] px-3 py-1 text-[13px] font-medium text-[#ffffff]"
                    >
                      {barrio}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5 py-3.5 first:pt-1">
              <h3 className="font-display text-[14px] font-bold text-[#ffffff]">
                Recorrido oficial calle por calle
              </h3>
              <p className="max-w-[65ch] text-[14px] leading-relaxed text-[#c8d0cd] break-words">
                {selectedBranch.recorridoLiteral}
              </p>
            </div>
          </div>
        )}
      </section>
    );
  }

  // ===================== MODO 1: CATÁLOGO DIRECTO =====================
  return (
    <section
      aria-labelledby="saeta-lines-heading"
      className="w-full min-w-0 space-y-4"
    >
      <div>
        <h2
          id="saeta-lines-heading"
          className="font-display text-[25px] font-bold leading-tight tracking-[-0.025em] text-[#ffffff]"
        >
          Líneas SAETA
        </h2>
        <p className="mt-1 text-[15px] leading-snug text-[#c8d0cd]">
          Elegí una línea para ver su recorrido y paradas.
        </p>
      </div>

      {/* Wide search field */}
      <div className="space-y-1.5">
        <label htmlFor="saeta-lines-search" className="sr-only">
          Buscá línea, barrio o calle
        </label>
        <div className="flex min-h-[48px] w-full items-center rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] transition-colors hover:border-[#666666] focus-within:border-[#ffffff] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#ffffff] focus-within:shadow-[0_0_0_4px_#000000]">
          <MagnifyingGlass
            className="ml-3.5 h-[19px] w-[19px] shrink-0 text-[#c8d0cd]"
            weight="regular"
            aria-hidden="true"
          />
          <input
            id="saeta-lines-search"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscá línea, barrio o calle…"
            autoComplete="off"
            className="min-h-[48px] min-w-0 flex-1 bg-transparent px-2.5 text-[16px] text-[#ffffff] placeholder:text-[#c8d0cd] outline-none focus-visible:outline-none focus-visible:shadow-none"
          />
          {hasQuery && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              title="Limpiar búsqueda"
              className="salta-press flex h-[48px] min-h-[48px] w-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-r-[11px] text-[#c8d0cd] hover:bg-[#121212] hover:text-[#ffffff]"
            >
              <X
                className="h-[19px] w-[19px]"
                weight="regular"
                aria-hidden="true"
              />
            </button>
          )}
        </div>
        {hasQuery && (
          <p
            aria-live="polite"
            className="text-[13px] text-[#c8d0cd] tabular-nums"
          >
            {filteredBranches.length === 0
              ? `No encontramos ramales para «${query.trim()}».`
              : `${formatBranchCount(filteredBranches.length)} ${
                  filteredBranches.length === 1 ? 'encontrado' : 'encontrados'
                } en las 3 categorías.`}
          </p>
        )}
      </div>

      {/* Offline opt-in GPS: nearby branches within 550 m */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={handleToggleNearby}
          aria-expanded={isNearbyPanelVisible}
          aria-controls="saeta-nearby-panel"
          className="salta-press flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-3.5 text-[14px] font-semibold text-[#ffffff] hover:bg-[#121212]"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            {isLocatingUser ? (
              <CircleNotch
                className="h-[18px] w-[18px] shrink-0 animate-spin text-[#96d5ff]"
                weight="bold"
                aria-hidden="true"
              />
            ) : (
              <GpsFix
                className="h-[18px] w-[18px] shrink-0 text-[#96d5ff]"
                weight="bold"
                aria-hidden="true"
              />
            )}
            <span className="truncate">Qué pasa cerca mío</span>
          </span>
          <span className="shrink-0 whitespace-nowrap text-[12px] font-medium text-[#c8d0cd] tabular-nums">
            {isLocatingUser
              ? 'Ubicando…'
              : isNearbyPanelVisible && userLocation
                ? `${nearbyBranches.length} ${
                    nearbyBranches.length === 1 ? 'línea' : 'líneas'
                  }`
                : 'GPS local'}
          </span>
        </button>

        {isNearbyPanelVisible && (
          <div
            id="saeta-nearby-panel"
            aria-live="polite"
            className="space-y-2 rounded-[16px] border border-[#5e5e5e] bg-[#0a0a0a] p-3.5"
          >
            <div className="-my-1.5 -mr-1.5 flex items-center justify-between gap-2">
              <h3 className="font-display text-[14px] font-bold text-[#ffffff]">
                Líneas cerca tuyo (≤ 550 m)
              </h3>
              <button
                type="button"
                onClick={() => setShowNearby(false)}
                aria-label="Cerrar líneas cerca tuyo"
                title="Cerrar líneas cerca tuyo"
                className="salta-press flex h-[48px] min-h-[48px] w-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-[12px] text-[#c8d0cd] hover:bg-[#121212] hover:text-[#ffffff]"
              >
                <X
                  className="h-[18px] w-[18px]"
                  weight="regular"
                  aria-hidden="true"
                />
              </button>
            </div>

            {isLocatingUser ? (
              <div className="flex items-center gap-2 py-2 text-[13px] text-[#c8d0cd]">
                <CircleNotch
                  className="h-4 w-4 shrink-0 animate-spin text-[#96d5ff]"
                  weight="bold"
                  aria-hidden="true"
                />
                <span>Buscando tu ubicación actual…</span>
              </div>
            ) : userLocation && nearbyBranches.length === 0 ? (
              <p className="py-1 text-[13px] leading-relaxed text-[#c8d0cd]">
                No detectamos paradas SAETA a menos de 550 m de tu ubicación
                actual.
              </p>
            ) : (
              <div className="space-y-2">
                {nearbyBranches.map(
                  ({ branch, closestStop, distanceMeters }) => {
                    const nearbyStyle = CATEGORY_STYLES[branch.category];
                    const categoryLabel = CATEGORY_META[branch.category].label;

                    return (
                      <button
                        key={branch.id}
                        type="button"
                        onClick={() => onSelectBranch(branch)}
                        className="salta-press flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-[12px] border border-[#262626] bg-[#121212] px-3 py-2 text-left hover:border-[#5e5e5e] hover:bg-[#1a1a1a]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span
                            className={`font-display inline-flex shrink-0 items-center gap-1 rounded-[8px] px-2.5 py-1 text-[12px] font-bold leading-none text-[#ffffff] whitespace-nowrap tabular-nums ${nearbyStyle.badgeBg}`}
                          >
                            <CategoryIcon
                              category={branch.category}
                              className="h-3.5 w-3.5 shrink-0"
                              weight="bold"
                            />
                            {branch.code}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold leading-snug text-[#ffffff] break-words">
                              {closestStop.name}
                            </p>
                            <p className="text-[12px] leading-snug text-[#c8d0cd]">
                              {categoryLabel}
                            </p>
                          </div>
                        </div>
                        <span className="font-tabular shrink-0 whitespace-nowrap text-[13px] font-semibold text-[#96d5ff]">
                          {distanceMeters} m
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3 always-visible category tabs when not searching */}
      {!hasQuery && (
        <div
          role="tablist"
          aria-label="Categorías de líneas SAETA"
          className="grid grid-cols-3 gap-2"
        >
          {CATEGORY_ORDER.map((categoryId) => {
            const isActive = activeCategory === categoryId;
            const style = CATEGORY_STYLES[categoryId];
            const meta = CATEGORY_META[categoryId];

            return (
              <button
                key={categoryId}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveCategory(categoryId)}
                className={`salta-press flex min-h-[54px] min-w-0 flex-col items-center justify-center rounded-[12px] border px-1 py-2 text-center leading-tight sm:px-1.5 ${
                  isActive ? style.tabActive : style.tabInactive
                }`}
              >
                <span className="font-display text-[12px] font-bold whitespace-nowrap sm:text-[13px]">
                  {meta.label}
                </span>
                <span className="font-tabular mt-1 inline-flex items-center rounded-full bg-[#000000] px-2 py-0.5 text-[12px] font-semibold leading-none text-[#ffffff]">
                  {categoryCounts[categoryId]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Empty network state */}
      {!hasQuery && branches.length === 0 && (
        <div className="rounded-[16px] border border-[#262626] bg-[#0a0a0a] px-4 py-5 text-[14px] text-[#c8d0cd]">
          Todavía no hay líneas disponibles en la red local.
        </div>
      )}

      {/* Empty search state */}
      {hasQuery && filteredBranches.length === 0 && (
        <div className="rounded-[16px] border border-[#262626] bg-[#0a0a0a] px-4 py-4 text-[14px] text-[#ffffff]">
          <p className="font-display text-[16px] font-bold text-[#ffffff]">
            No encontramos ramales para &laquo;{query.trim()}&raquo;
          </p>
          <p className="mt-1 leading-snug text-[#c8d0cd]">
            Probá con un código (1A, 6D, 7E, TNS), un corredor, un barrio o una
            localidad.
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="salta-press mt-3 inline-flex min-h-[48px] items-center justify-center rounded-[12px] bg-[#ffffff] px-4 font-display text-[14px] font-semibold text-[#000000] hover:bg-[#c8d0cd]"
          >
            Mostrar todas las líneas
          </button>
        </div>
      )}

      {/* Direct corridor & branch chips list (one tap to open any branch, strict DOM order) */}
      <div className="min-w-0">
        {visibleGroups.map((group) => {
          const style = CATEGORY_STYLES[group.id];
          const groupBranchTotal = group.corridors.reduce(
            (sum, corridor) => sum + corridor.branches.length,
            0
          );

          return (
            <div
              key={group.id}
              className={hasQuery ? 'mb-5 last:mb-0' : 'min-w-0'}
            >
              {hasQuery && (
                <div className="mb-2 flex items-center gap-2 border-b border-[#262626] pb-2">
                  <span
                    className={`font-display inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold leading-none text-[#ffffff] ${style.badgeBg}`}
                  >
                    <CategoryIcon
                      category={group.id}
                      className="h-3.5 w-3.5 shrink-0"
                      weight="bold"
                    />
                    {CATEGORY_META[group.id].label}
                  </span>
                  <span className="font-tabular text-[13px] text-[#c8d0cd]">
                    {formatBranchCount(groupBranchTotal)}
                  </span>
                </div>
              )}

              <div className="min-w-0">
                {group.corridors.map((corridor) => (
                  <div
                    key={corridor.id}
                    className="min-w-0 border-b border-[#262626] py-4 first:pt-2 last:border-b-0"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-[17px] font-bold leading-snug text-[#ffffff] break-words">
                        {corridor.name}
                      </h3>
                      <span className="font-tabular shrink-0 whitespace-nowrap text-[13px] text-[#c8d0cd]">
                        {formatBranchCount(corridor.branches.length)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {corridor.branches.map((branch) => {
                        const shortLabel = getShortBranchLabel(branch);
                        const previewBarrios = expandBarrios(
                          branch.barrios
                        ).slice(0, 3);
                        const branchTitle =
                          previewBarrios.length > 0
                            ? `${branch.code} · ${previewBarrios.join(', ')}`
                            : `${branch.code}${shortLabel ? ` · ${shortLabel}` : ''}`;

                        return (
                          <button
                            key={branch.id}
                            type="button"
                            onClick={() => onSelectBranch(branch)}
                            title={branchTitle}
                            className="salta-press inline-flex min-h-[48px] max-w-full items-center gap-2 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] px-3 py-1.5 text-left text-[#ffffff] hover:border-[#666666] hover:bg-[#121212]"
                          >
                            <span
                              className={`font-display inline-flex shrink-0 items-center justify-center rounded-[8px] px-2.5 py-1 text-[13px] font-bold leading-none text-[#ffffff] tabular-nums whitespace-nowrap ${style.badgeBg}`}
                            >
                              {branch.code}
                            </span>
                            {shortLabel && (
                              <span className="text-[14px] font-semibold leading-snug text-[#ffffff] break-words">
                                {shortLabel}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
