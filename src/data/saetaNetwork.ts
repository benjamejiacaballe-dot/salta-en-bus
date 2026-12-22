import type {
  BusBranch,
  BusStop,
  CategoryGroup,
  CategoryId,
  CorridorGroup,
  SaetaNetworkDataset,
} from '../types/transit';

const STORAGE_KEY = 'salta_en_bus_custom_overrides_v3';

const CATEGORY_ORDER: CategoryId[] = ['urbano', 'metropolitano', 'troncal'];

const CATEGORY_HEADERS: Record<
  CategoryId,
  { title: string; shortLabel: string; description: string }
> = {
  urbano: {
    title: 'URBANO',
    shortLabel: 'Urbano',
    description: 'Corredores 1 al 8 en Salta Capital con todos sus ramales oficiales.',
  },
  metropolitano: {
    title: 'METROPOLITANO',
    shortLabel: 'Metropolitano',
    description: 'Localidades del Valle de Lerma conectadas con Salta Capital.',
  },
  troncal: {
    title: 'TRONCALES',
    shortLabel: 'Troncales',
    description: 'Líneas troncales rápidas y enlace directo (TCO, SE, TNO, TNS, TR, ENL).',
  },
};

type CompactStop = [id: string, name: string, lat: number, lng: number, pathIdx?: number, street?: string];

interface CompactBranch {
  id: string;
  code: string;
  name: string;
  category: CategoryId;
  corridorId: string;
  corridorName: string;
  headwayMin: number;
  barrios: string[];
  pois?: string[];
  terminal?: string;
  recorridoLiteral: string;
  officialUrl?: string;
  bidirectional: boolean;
  stops: CompactStop[];
  path: number[];
}

interface CompactOfficialPayload {
  version: string;
  updatedAt: string;
  sourceNote: string;
  branches: CompactBranch[];
}

function unpackBranch(cb: CompactBranch): BusBranch {
  const stops: BusStop[] = cb.stops.map((tuple, idx) => ({
    id: tuple[0],
    name: tuple[1],
    lat: tuple[2],
    lng: tuple[3],
    order: idx + 1,
    pathIdx: tuple[4],
    street: tuple[5],
  }));
  const path: [number, number][] = [];
  for (let i = 0; i + 1 < cb.path.length; i += 2) {
    path.push([cb.path[i], cb.path[i + 1]]);
  }
  return {
    id: cb.id,
    code: cb.code,
    name: cb.name,
    category: cb.category,
    corridorId: cb.corridorId,
    corridorName: cb.corridorName,
    headwayMin: cb.headwayMin,
    barrios: cb.barrios ?? [],
    pois: cb.pois,
    terminal: cb.terminal,
    recorridoLiteral: cb.recorridoLiteral,
    officialUrl: cb.officialUrl,
    bidirectional: cb.bidirectional,
    dataStatus: 'oficial',
    stops,
    path,
  };
}

export const EMPTY_DATASET: SaetaNetworkDataset = {
  version: 'cargando',
  updatedAt: '',
  sourceNote: 'Cargando red oficial SAETA…',
  branches: [],
};

function loadCustomOverrides(): BusBranch[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is BusBranch =>
        Boolean(b) &&
        typeof b === 'object' &&
        CATEGORY_ORDER.includes((b as BusBranch).category) &&
        Array.isArray((b as BusBranch).stops) &&
        (b as BusBranch).stops.length >= 2
    );
  } catch {
    return [];
  }
}

export function saveCustomOverrides(branches: BusBranch[]): void {
  try {
    const overrides = branches.filter((b) => b.dataStatus === 'usuario');
    if (overrides.length === 0) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    }
  } catch {
    // Ignore storage quota issues safely
  }
}

export function mergeBranches(
  existing: BusBranch[],
  incoming: BusBranch[]
): BusBranch[] {
  const byId = new Map<string, BusBranch>();
  for (const b of existing) {
    byId.set(b.id, b);
  }
  for (const b of incoming) {
    if (!CATEGORY_ORDER.includes(b.category)) continue;
    byId.set(b.id, { ...b, dataStatus: 'usuario' });
  }
  return Array.from(byId.values());
}

export async function fetchOfficialNetwork(): Promise<{
  official: SaetaNetworkDataset;
  merged: SaetaNetworkDataset;
}> {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const prefix = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const resp = await fetch(`${prefix}data/saeta-official.json`);
  if (!resp.ok) {
    throw new Error(`No se pudo cargar saeta-official.json (HTTP ${resp.status})`);
  }
  const payload = (await resp.json()) as CompactOfficialPayload;
  const officialBranches = payload.branches
    .filter((b) => CATEGORY_ORDER.includes(b.category))
    .map(unpackBranch);

  const official: SaetaNetworkDataset = {
    version: payload.version,
    updatedAt: payload.updatedAt,
    sourceNote: payload.sourceNote,
    branches: officialBranches,
  };

  const overrides = loadCustomOverrides();
  if (overrides.length === 0) {
    return { official, merged: official };
  }

  return {
    official,
    merged: {
      version: `${payload.version}+usuario`,
      updatedAt: new Date().toISOString().slice(0, 10),
      sourceNote: `${payload.sourceNote} Combinado con ${overrides.length} ramales propios guardados en tu navegador.`,
      branches: mergeBranches(officialBranches, overrides),
    },
  };
}

export function resetNetwork(officialBase: SaetaNetworkDataset): SaetaNetworkDataset {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return officialBase;
}

function corridorSortKey(c: CorridorGroup): string {
  if (c.category === 'urbano') {
    const m = c.name.match(/\d+/);
    return m ? m[0].padStart(2, '0') : c.name;
  }
  if (c.category === 'troncal') {
    return c.id === 'troncales' ? '01' : '02';
  }
  return c.name;
}

export function groupBranchesByCategory(branches: BusBranch[]): CategoryGroup[] {
  return CATEGORY_ORDER.map((categoryId) => {
    const catBranches = branches.filter((b) => b.category === categoryId);
    const corridorMap = new Map<string, CorridorGroup>();
    for (const branch of catBranches) {
      let group = corridorMap.get(branch.corridorId);
      if (!group) {
        group = {
          id: branch.corridorId,
          name: branch.corridorName,
          category: categoryId,
          summary: '',
          branches: [],
        };
        corridorMap.set(branch.corridorId, group);
      }
      group.branches.push(branch);
    }
    const corridors = Array.from(corridorMap.values())
      .sort((a, b) => corridorSortKey(a).localeCompare(corridorSortKey(b), 'es'))
      .map((c) => ({
        ...c,
        summary: c.branches.map((b) => b.code).join(' · '),
      }));
    const header = CATEGORY_HEADERS[categoryId];
    return {
      id: categoryId,
      title: header.title,
      shortLabel: header.shortLabel,
      description: header.description,
      corridors,
    };
  });
}

export interface ImportParseResult {
  branches: BusBranch[];
  warnings: string[];
  error?: string;
}

function normalizeCategory(raw: string): CategoryId | null {
  const v = raw.trim().toLowerCase();
  if (v.includes('sumalao') || v.includes('tren')) return null;
  if (v === 'urbano' || v === 'urban' || v.startsWith('u')) return 'urbano';
  if (v === 'metropolitano' || v === 'metro' || v.startsWith('m')) return 'metropolitano';
  if (v === 'troncal' || v === 'troncales' || v.startsWith('t')) return 'troncal';
  return null;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseImportedText(filename: string, text: string): ImportParseResult {
  const warnings: string[] = [];
  const lower = filename.toLowerCase();

  try {
    if (lower.endsWith('.json') || lower.endsWith('.geojson')) {
      const json = JSON.parse(text);
      if (json && json.type === 'FeatureCollection' && Array.isArray(json.features)) {
        const branchMap = new Map<string, BusBranch>();
        for (const f of json.features) {
          const props = f.properties || {};
          const cat = normalizeCategory(String(props.category || 'urbano'));
          if (!cat) {
            warnings.push(`Omitido elemento con categoría no habilitada: ${props.category || 'desconocida'}.`);
            continue;
          }
          const code = String(props.code || props.ramal || props.name || 'RAM');
          const id = String(props.id || `${cat}-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
          const existing: BusBranch = branchMap.get(id) ?? {
            id,
            code,
            name: String(props.name || code),
            category: cat,
            corridorId: String(props.corridorId || `${cat}-${String(props.corridorName || 'general').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
            corridorName: String(props.corridorName || 'Corredor importado'),
            headwayMin: Number(props.headwayMin) || 12,
            barrios: Array.isArray(props.barrios) ? props.barrios.map(String) : [],
            recorridoLiteral: String(props.recorridoLiteral || ''),
            bidirectional: props.bidirectional !== false,
            dataStatus: 'usuario' as const,
            stops: [],
            path: [],
          };
          if (f.geometry?.type === 'Point' && Array.isArray(f.geometry.coordinates)) {
            const [lng, lat] = f.geometry.coordinates.map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lng)) {
              existing.stops.push({
                id: `${id}-s${existing.stops.length + 1}`,
                name: String(props.stopName || props.name || `Parada ${existing.stops.length + 1}`),
                lat,
                lng,
                order: Number(props.order) || existing.stops.length + 1,
                street: props.street ? String(props.street) : undefined,
              });
            }
          } else if (f.geometry?.type === 'LineString' && Array.isArray(f.geometry.coordinates)) {
            existing.path = f.geometry.coordinates
              .map((c: number[]) => [Number(c[1]), Number(c[0])] as [number, number])
              .filter(([lat, lng]: [number, number]) => Number.isFinite(lat) && Number.isFinite(lng));
          }
          branchMap.set(id, existing);
        }
        const branches = Array.from(branchMap.values()).map((b) => ({
          ...b,
          stops: b.stops.sort((x, y) => x.order - y.order),
          path: b.path.length >= 2 ? b.path : b.stops.map((s) => [s.lat, s.lng] as [number, number]),
        })).filter((b) => b.stops.length >= 2);
        if (!branches.length) {
          return { branches: [], warnings, error: 'El archivo GeoJSON no contiene ramales con al menos 2 paradas válidas.' };
        }
        return { branches, warnings };
      }

      const rawList = Array.isArray(json) ? json : Array.isArray(json?.branches) ? json.branches : [];
      if (!rawList.length) {
        return { branches: [], warnings, error: 'El JSON debe ser un arreglo de ramales o un objeto con la clave "branches".' };
      }
      const branches: BusBranch[] = [];
      for (const item of rawList) {
        const cat = normalizeCategory(String(item.category || ''));
        if (!cat) {
          warnings.push(`Ramal omitido (${item.code || item.name || '?'}) por categoría no incluida.`);
          continue;
        }
        if (!Array.isArray(item.stops) || item.stops.length < 2) {
          warnings.push(`Ramal ${item.code || item.name || '?'} omitido: necesita al menos 2 paradas.`);
          continue;
        }
        const stops: BusStop[] = item.stops
          .map((s: Partial<BusStop>, idx: number) => ({
            id: String(s.id || `${item.id || item.code}-s${idx + 1}`),
            name: String(s.name || `Parada ${idx + 1}`),
            lat: Number(s.lat),
            lng: Number(s.lng),
            order: Number(s.order) || idx + 1,
            street: s.street ? String(s.street) : undefined,
          }))
          .filter((s: BusStop) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
          .sort((a: BusStop, b: BusStop) => a.order - b.order);

        if (stops.length < 2) {
          warnings.push(`Ramal ${item.code || '?'} omitido: coordenadas inválidas.`);
          continue;
        }
        const code = String(item.code || item.id || 'RAM');
        const id = String(item.id || `${cat}-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
        branches.push({
          id,
          code,
          name: String(item.name || code),
          category: cat,
          corridorId: String(item.corridorId || `${cat}-${String(item.corridorName || 'general').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
          corridorName: String(item.corridorName || 'Corredor'),
          headwayMin: Number(item.headwayMin) || 12,
          barrios: Array.isArray(item.barrios) ? item.barrios.map(String) : [],
          recorridoLiteral: String(item.recorridoLiteral || ''),
          bidirectional: item.bidirectional !== false,
          dataStatus: 'usuario',
          stops,
          path:
            Array.isArray(item.path) && item.path.length >= 2
              ? item.path.map((p: number[]) => [Number(p[0]), Number(p[1])] as [number, number])
              : stops.map((s) => [s.lat, s.lng] as [number, number]),
        });
      }
      if (!branches.length) {
        return { branches: [], warnings, error: 'No se encontraron ramales válidos para importar.' };
      }
      return { branches, warnings };
    }

    if (lower.endsWith('.csv')) {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        return { branches: [], warnings, error: 'El CSV debe incluir fila de encabezados y al menos una parada.' };
      }
      const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
      const col = (name: string) => headers.indexOf(name);
      const iCat = col('category');
      const iCorId = col('corridor_id');
      const iCorName = col('corridor_name');
      const iCode = col('branch_code');
      const iName = col('branch_name');
      const iHead = col('headway_min');
      const iOrder = col('stop_order');
      const iStop = col('stop_name');
      const iLat = col('lat');
      const iLng = col('lng');
      const iStreet = col('street');

      if (iCat < 0 || iCode < 0 || iStop < 0 || iLat < 0 || iLng < 0) {
        return {
          branches: [],
          warnings,
          error: 'Faltan columnas obligatorias en el CSV: category, branch_code, stop_name, lat, lng.',
        };
      }

      const map = new Map<string, BusBranch>();
      for (let r = 1; r < lines.length; r++) {
        const vals = splitCsvLine(lines[r]);
        const cat = normalizeCategory(vals[iCat] || '');
        if (!cat) {
          warnings.push(`Fila ${r + 1}: categoría omitida (${vals[iCat] || 'vacía'}).`);
          continue;
        }
        const lat = Number(vals[iLat]);
        const lng = Number(vals[iLng]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          warnings.push(`Fila ${r + 1}: coordenadas inválidas.`);
          continue;
        }
        const code = vals[iCode];
        const branchName = iName >= 0 && vals[iName] ? vals[iName] : code;
        const corridorName = iCorName >= 0 && vals[iCorName] ? vals[iCorName] : 'Corredor importado';
        const corridorId =
          iCorId >= 0 && vals[iCorId]
            ? vals[iCorId]
            : `${cat}-${corridorName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        const id = `${cat}-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

        let branch = map.get(id);
        if (!branch) {
          branch = {
            id,
            code,
            name: branchName,
            category: cat,
            corridorId,
            corridorName,
            headwayMin: iHead >= 0 && Number(vals[iHead]) > 0 ? Number(vals[iHead]) : 12,
            barrios: [],
            recorridoLiteral: '',
            bidirectional: true,
            dataStatus: 'usuario',
            stops: [],
            path: [],
          };
          map.set(id, branch);
        }
        branch.stops.push({
          id: `${id}-s${branch.stops.length + 1}`,
          name: vals[iStop],
          lat,
          lng,
          order: iOrder >= 0 && Number(vals[iOrder]) > 0 ? Number(vals[iOrder]) : branch.stops.length + 1,
          street: iStreet >= 0 && vals[iStreet] ? vals[iStreet] : undefined,
        });
      }

      const branches = Array.from(map.values())
        .map((b) => {
          const stops = b.stops.sort((a, c) => a.order - c.order);
          return { ...b, stops, path: stops.map((s) => [s.lat, s.lng] as [number, number]) };
        })
        .filter((b) => {
          if (b.stops.length < 2) {
            warnings.push(`Ramal ${b.code} omitido: tiene menos de 2 paradas.`);
            return false;
          }
          return true;
        });

      if (!branches.length) {
        return { branches: [], warnings, error: 'El CSV no produjo ramales válidos.' };
      }
      return { branches, warnings };
    }

    return { branches: [], warnings, error: 'Formato no soportado. Usá .json, .geojson o .csv.' };
  } catch (err) {
    return {
      branches: [],
      warnings,
      error: `No se pudo leer el archivo: ${err instanceof Error ? err.message : 'formato inválido'}.`,
    };
  }
}

export const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  {
    branches: [
      {
        id: 'u1-1a-san-carlos',
        code: '1A',
        name: '1A San Carlos (Ejemplo editable)',
        category: 'urbano',
        corridorId: 'corredor-1',
        corridorName: 'Corredor 1',
        headwayMin: 8,
        barrios: ['San Carlos', 'Limache', 'Centro'],
        recorridoLiteral: 'Huayratata – Av. Excombatientes – Av. Paraguay – Centro.',
        bidirectional: true,
        stops: [
          { name: 'Huayratata y Domuyo', lat: -24.85268, lng: -65.44317, order: 1, street: 'Huayratata' },
          { name: 'Paseo Salta', lat: -24.82998, lng: -65.43146, order: 2, street: 'Av. Paraguay y Tavella' },
          { name: 'Plaza 9 de Julio', lat: -24.78925, lng: -65.41026, order: 3, street: 'Av. Belgrano' },
        ],
      },
    ],
  },
  null,
  2
);

export const SAMPLE_CSV_TEMPLATE = [
  'category,corridor_id,corridor_name,branch_code,branch_name,headway_min,stop_order,stop_name,lat,lng,street',
  'urbano,corredor-1,Corredor 1,1A,1A San Carlos,8,1,Huayratata y Domuyo,-24.85268,-65.44317,Huayratata',
  'urbano,corredor-1,Corredor 1,1A,1A San Carlos,8,2,Paseo Salta,-24.82998,-65.43146,Av. Paraguay y Tavella',
  'urbano,corredor-1,Corredor 1,1A,1A San Carlos,8,3,Plaza 9 de Julio,-24.78925,-65.41026,Av. Belgrano',
].join('\n');
