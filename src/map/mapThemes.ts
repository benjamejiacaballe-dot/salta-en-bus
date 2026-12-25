export type NativeMapThemeId = 'streets' | 'barrios' | 'contrast';

export const THEME_ORDER: NativeMapThemeId[] = ['streets', 'barrios', 'contrast'];

export interface RoadPaint {
  fill: string;
  casing: string;
}

export interface MapThemeSpec {
  id: NativeMapThemeId;
  label: string;
  land: string;
  landuse: {
    residential: string;
    industrial: string;
    commercial: string;
    retail: string;
    school: string;
    hospital: string;
    stadium: string;
    pitch: string;
    cemetery: string;
    railway: string;
    track: string;
    military: string;
  };
  landcover: {
    wood: string;
    grass: string;
    park: string;
    garden: string;
    recreation_ground: string;
    scrub: string;
    defaultGreen: string;
  };
  aeroway: {
    aerodrome: string;
    apron: string;
    runway: string;
    taxiway: string;
  };
  water: string;
  waterStroke: string;
  waterway: string;
  building: string;
  buildingStroke: string;
  roads: {
    motorway: RoadPaint;
    trunk: RoadPaint;
    primary: RoadPaint;
    secondary: RoadPaint;
    tertiary: RoadPaint;
    minor: RoadPaint;
    service: RoadPaint;
    pedestrian: RoadPaint;
    path: RoadPaint;
    raceway: RoadPaint;
    rail: string;
    aerialway: string;
  };
  labels: {
    halo: string;
    city: string;
    town: string;
    barrio: string;
    barrioHalo: string;
    landmark: string;
    landmarkSub: string;
    park: string;
    water: string;
    roadMajor: string;
    roadMinor: string;
    poi: string;
    shieldBgRN: string;
    shieldTextRN: string;
    shieldBorderRN: string;
    shieldBgRP: string;
    shieldTextRP: string;
    shieldBorderRP: string;
  };
  barrioMinZoom: number;
  barrioBold: boolean;
}

export const MAP_THEMES: Record<NativeMapThemeId, MapThemeSpec> = {
  streets: {
    id: 'streets',
    label: 'Negro puro',
    land: '#000000',
    landuse: {
      residential: '#040404',
      industrial: '#080808',
      commercial: '#080808',
      retail: '#0a0a0a',
      school: '#070a09',
      hospital: '#0d0707',
      stadium: '#061710',
      pitch: '#082117',
      cemetery: '#060c09',
      railway: '#090909',
      track: '#0a0907',
      military: '#070907',
    },
    landcover: {
      wood: '#061710',
      grass: '#071c13',
      park: '#082217',
      garden: '#082217',
      recreation_ground: '#071e14',
      scrub: '#061610',
      defaultGreen: '#071c13',
    },
    aeroway: {
      aerodrome: '#080a0a',
      apron: '#0d1010',
      runway: '#1f2624',
      taxiway: '#151a19',
    },
    water: '#061a29',
    waterStroke: '#0d3652',
    waterway: '#0d3b5c',
    building: '#0d0d0d',
    buildingStroke: '#1a1a1a',
    roads: {
      motorway: { fill: '#8a6b38', casing: '#000000' },
      trunk: { fill: '#7c6032', casing: '#000000' },
      primary: { fill: '#614d2b', casing: '#000000' },
      secondary: { fill: '#3f3f3f', casing: '#000000' },
      tertiary: { fill: '#2e2e2e', casing: '#000000' },
      minor: { fill: '#202020', casing: '#000000' },
      service: { fill: '#171717', casing: '#000000' },
      pedestrian: { fill: '#1f1f1f', casing: '#000000' },
      path: { fill: '#1a2420', casing: 'transparent' },
      raceway: { fill: '#262626', casing: '#000000' },
      rail: '#3d4542',
      aerialway: '#52635b',
    },
    labels: {
      halo: 'rgba(0, 0, 0, 0.96)',
      city: '#ffffff',
      town: '#e6ece9',
      barrio: '#a8b6b0',
      barrioHalo: 'rgba(0, 0, 0, 0.95)',
      landmark: '#d9e3df',
      landmarkSub: '#c8d0cd',
      park: '#70c49a',
      water: '#6eb4d6',
      roadMajor: '#d0d9d5',
      roadMinor: '#a2b0aa',
      poi: '#b8c4bf',
      shieldBgRN: '#0a0a0a',
      shieldTextRN: '#ffffff',
      shieldBorderRN: '#ef443b',
      shieldBgRP: '#0a0a0a',
      shieldTextRP: '#ffffff',
      shieldBorderRP: '#28b899',
    },
    barrioMinZoom: 13,
    barrioBold: false,
  },
  barrios: {
    id: 'barrios',
    label: 'Barrios',
    land: '#000000',
    landuse: {
      residential: '#040404',
      industrial: '#080808',
      commercial: '#080808',
      retail: '#0a0a0a',
      school: '#070b09',
      hospital: '#0d0707',
      stadium: '#081f16',
      pitch: '#0a291d',
      cemetery: '#070f0b',
      railway: '#090909',
      track: '#0a0907',
      military: '#070907',
    },
    landcover: {
      wood: '#082419',
      grass: '#09261b',
      park: '#0b2c1f',
      garden: '#0a2a1d',
      recreation_ground: '#0a281c',
      scrub: '#082218',
      defaultGreen: '#09261b',
    },
    aeroway: {
      aerodrome: '#080a0a',
      apron: '#0d1010',
      runway: '#1f2624',
      taxiway: '#151a19',
    },
    water: '#061a29',
    waterStroke: '#0d3652',
    waterway: '#0d3b5c',
    building: '#0c0c0c',
    buildingStroke: '#181818',
    roads: {
      motorway: { fill: '#6e562e', casing: '#000000' },
      trunk: { fill: '#614b27', casing: '#000000' },
      primary: { fill: '#4c3d22', casing: '#000000' },
      secondary: { fill: '#333333', casing: '#000000' },
      tertiary: { fill: '#242424', casing: '#000000' },
      minor: { fill: '#1a1a1a', casing: '#000000' },
      service: { fill: '#131313', casing: '#000000' },
      pedestrian: { fill: '#191919', casing: '#000000' },
      path: { fill: '#16201c', casing: 'transparent' },
      raceway: { fill: '#202020', casing: '#000000' },
      rail: '#363d3a',
      aerialway: '#4a5952',
    },
    labels: {
      halo: 'rgba(0, 0, 0, 0.96)',
      city: '#ffffff',
      town: '#e6ece9',
      barrio: '#d2e0da',
      barrioHalo: 'rgba(0, 0, 0, 0.96)',
      landmark: '#d9e3df',
      landmarkSub: '#c8d0cd',
      park: '#7fd4a9',
      water: '#6eb4d6',
      roadMajor: '#b3bfb9',
      roadMinor: '#96a39d',
      poi: '#c8d0cd',
      shieldBgRN: '#0a0a0a',
      shieldTextRN: '#ffffff',
      shieldBorderRN: '#ef443b',
      shieldBgRP: '#0a0a0a',
      shieldTextRP: '#ffffff',
      shieldBorderRP: '#28b899',
    },
    barrioMinZoom: 12,
    barrioBold: true,
  },
  contrast: {
    id: 'contrast',
    label: 'Alto contraste',
    land: '#000000',
    landuse: {
      residential: '#050505',
      industrial: '#0a0a0a',
      commercial: '#0a0a0a',
      retail: '#0d0d0d',
      school: '#090d0b',
      hospital: '#100808',
      stadium: '#081e15',
      pitch: '#0a291d',
      cemetery: '#08100c',
      railway: '#0c0c0c',
      track: '#0d0b09',
      military: '#090c0a',
    },
    landcover: {
      wood: '#081e15',
      grass: '#092419',
      park: '#0b2b1e',
      garden: '#0b2b1e',
      recreation_ground: '#0a261b',
      scrub: '#081c14',
      defaultGreen: '#092419',
    },
    aeroway: {
      aerodrome: '#0a0c0c',
      apron: '#111515',
      runway: '#2c3633',
      taxiway: '#1e2422',
    },
    water: '#08253a',
    waterStroke: '#154e75',
    waterway: '#175a87',
    building: '#121212',
    buildingStroke: '#262626',
    roads: {
      motorway: { fill: '#d9e0dd', casing: '#000000' },
      trunk: { fill: '#bfc9c4', casing: '#000000' },
      primary: { fill: '#9aa6a1', casing: '#000000' },
      secondary: { fill: '#6e6e6e', casing: '#000000' },
      tertiary: { fill: '#4e4e4e', casing: '#000000' },
      minor: { fill: '#363636', casing: '#000000' },
      service: { fill: '#262626', casing: '#000000' },
      pedestrian: { fill: '#383838', casing: '#000000' },
      path: { fill: '#42524c', casing: 'transparent' },
      raceway: { fill: '#4a4a4a', casing: '#000000' },
      rail: '#687570',
      aerialway: '#80918a',
    },
    labels: {
      halo: 'rgba(0, 0, 0, 0.98)',
      city: '#ffffff',
      town: '#ffffff',
      barrio: '#ffffff',
      barrioHalo: 'rgba(0, 0, 0, 0.98)',
      landmark: '#ffffff',
      landmarkSub: '#e2eae7',
      park: '#8ce0b5',
      water: '#7fd1f5',
      roadMajor: '#ffffff',
      roadMinor: '#d9e3df',
      poi: '#ffffff',
      shieldBgRN: '#ffffff',
      shieldTextRN: '#000000',
      shieldBorderRN: '#ffffff',
      shieldBgRP: '#28b899',
      shieldTextRP: '#000000',
      shieldBorderRP: '#28b899',
    },
    barrioMinZoom: 13,
    barrioBold: false,
  },
};

export type RoadClassKey =
  | 'motorway'
  | 'trunk'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'minor'
  | 'service'
  | 'pedestrian'
  | 'path'
  | 'raceway';

export const ROAD_DRAW_ORDER: RoadClassKey[] = [
  'path',
  'service',
  'pedestrian',
  'raceway',
  'minor',
  'tertiary',
  'secondary',
  'primary',
  'trunk',
  'motorway',
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function getRoadWidth(roadClass: RoadClassKey, zoom: number): {
  fill: number;
  casing: number;
} {
  const z = Math.max(10, Math.min(18, zoom));
  const t10_14 = Math.max(0, Math.min(1, (z - 10) / 4));
  const t14_18 = Math.max(0, Math.min(1, (z - 14) / 4));

  switch (roadClass) {
    case 'motorway':
    case 'trunk': {
      const fill = z <= 14 ? lerp(2.2, 6.2, t10_14) : lerp(6.2, 16, t14_18);
      return { fill, casing: fill + (z >= 14 ? 2.6 : 1.6) };
    }
    case 'primary': {
      const fill = z <= 14 ? lerp(1.6, 5.2, t10_14) : lerp(5.2, 14, t14_18);
      return { fill, casing: fill + (z >= 14 ? 2.2 : 1.4) };
    }
    case 'secondary': {
      const fill = z <= 14 ? lerp(1.1, 4.0, t10_14) : lerp(4.0, 11.5, t14_18);
      return { fill, casing: fill + (z >= 14 ? 1.8 : 1.2) };
    }
    case 'tertiary': {
      const fill = z <= 14 ? lerp(0.8, 3.0, t10_14) : lerp(3.0, 9.5, t14_18);
      return { fill, casing: fill + (z >= 14 ? 1.6 : 1.1) };
    }
    case 'minor': {
      if (z < 12) return { fill: 0, casing: 0 };
      const tm = Math.max(0, Math.min(1, (z - 12) / 2));
      const fill = z <= 14 ? lerp(0.9, 2.2, tm) : lerp(2.2, 7.6, t14_18);
      return { fill, casing: fill + (z >= 14 ? 1.4 : z >= 13 ? 1.0 : 0.7) };
    }
    case 'pedestrian': {
      if (z < 14) return { fill: 0, casing: 0 };
      const fill = lerp(1.8, 5.8, t14_18);
      return { fill, casing: fill + 1.0 };
    }
    case 'service': {
      if (z < 15) return { fill: 0, casing: 0 };
      const ts = Math.max(0, Math.min(1, (z - 15) / 3));
      const fill = lerp(1.5, 4.4, ts);
      return { fill, casing: fill + 0.8 };
    }
    case 'raceway': {
      if (z < 12) return { fill: 0, casing: 0 };
      const fill = z <= 14 ? 2.0 : lerp(2.0, 5.0, t14_18);
      return { fill, casing: fill + 1.0 };
    }
    case 'path': {
      if (z < 14) return { fill: 0, casing: 0 };
      return { fill: lerp(0.8, 1.8, t14_18), casing: 0 };
    }
  }
}
