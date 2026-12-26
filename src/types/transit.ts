export type CategoryId = 'urbano' | 'metropolitano' | 'troncal';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface NamedPlace extends GeoPoint {
  id: string;
  label: string;
  subtitle?: string;
}

export interface Landmark extends GeoPoint {
  id: string;
  name: string;
  area: string;
  kind: 'plaza' | 'salud' | 'estudio' | 'terminal' | 'barrio' | 'comercio' | 'localidad' | 'turismo';
  aliases: string[];
}

export interface BusStop extends GeoPoint {
  id: string;
  name: string;
  order: number;
  street?: string;
  pathIdx?: number;
}

export interface BusBranch {
  id: string;
  code: string;
  name: string;
  category: CategoryId;
  corridorId: string;
  corridorName: string;
  headwayMin: number;
  barrios: string[];
  recorridoLiteral: string;
  bidirectional: boolean;
  dataStatus: 'oficial' | 'base' | 'usuario';
  terminal?: string;
  pois?: string[];
  officialUrl?: string;
  stops: BusStop[];
  path: [number, number][]; // [lat, lng]
}

export interface CorridorGroup {
  id: string;
  name: string;
  category: CategoryId;
  summary: string;
  branches: BusBranch[];
}

export interface CategoryGroup {
  id: CategoryId;
  title: string;
  shortLabel: string;
  description: string;
  corridors: CorridorGroup[];
}

export interface SaetaNetworkDataset {
  version: string;
  updatedAt: string;
  sourceNote: string;
  branches: BusBranch[];
}

export type RoutePriority = 'fastest' | 'direct' | 'least_walk';

export interface WalkLeg {
  type: 'walk';
  fromLabel: string;
  toLabel: string;
  from: GeoPoint;
  to: GeoPoint;
  distanceMeters: number;
  durationMin: number;
}

export interface BusLeg {
  type: 'bus';
  branchId: string;
  branchCode: string;
  branchName: string;
  corridorName: string;
  category: CategoryId;
  directionLabel: string;
  boardStop: BusStop;
  alightStop: BusStop;
  intermediateStops: BusStop[];
  stopCount: number;
  waitMin: number;
  rideMin: number;
  distanceMeters: number;
  path: [number, number][];
}

export type RouteLeg = WalkLeg | BusLeg;

export interface ComputedRoute {
  id: string;
  totalMinutes: number;
  totalWalkMeters: number;
  transfers: number;
  busStopCount: number;
  badgeLabel: string;
  summaryLine: string;
  legs: RouteLeg[];
  usesBaseData: boolean;
}

export type WorkspaceTab = 'plan' | 'lines' | 'import';
export type MobileView = 'plan' | 'map' | 'lines' | 'import';
export type MapPickTarget = 'origin' | 'destination' | null;
export type GeoLocateTarget = 'origin' | 'destination' | 'locate';

export interface UserLocationPoint extends GeoPoint {
  accuracyMeters?: number;
}

export interface GeoNotice {
  kind: 'error' | 'warning' | 'info';
  message: string;
}

export interface QuickTripPreset {
  id: string;
  label: string;
  originId: string;
  destinationId: string;
}

export interface FavoriteTrip {
  id: string;
  label: string;
  origin: NamedPlace;
  destination: NamedPlace;
  createdAt: number;
}

export interface ToastState {
  id: number;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export interface FocusedMapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  subtitle?: string;
  accentColor?: string;
}

export const CATEGORY_META: Record<
  CategoryId,
  {
    label: string;
    color: string;
    hover: string;
    tint: string;
    tintInk: string;
    mapStroke: string;
    shortCode: string;
  }
> = {
  urbano: {
    label: 'Urbano',
    color: '#c42b23',
    hover: '#a8221b',
    tint: '#220807',
    tintInk: '#ffbeb9',
    mapStroke: '#ef443b',
    shortCode: 'URB',
  },
  metropolitano: {
    label: 'Metropolitano',
    color: '#167863',
    hover: '#115e4e',
    tint: '#06211b',
    tintInk: '#7be6cd',
    mapStroke: '#28b899',
    shortCode: 'MET',
  },
  troncal: {
    label: 'Troncales',
    color: '#a85008',
    hover: '#8a4005',
    tint: '#211103',
    tintInk: '#ffcb99',
    mapStroke: '#f08c2e',
    shortCode: 'TRK',
  },
};
