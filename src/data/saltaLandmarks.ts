import type { Landmark, QuickTripPreset } from '../types/transit';

export const SALTA_CENTER: [number, number] = [-24.78925, -65.41026];

export const SALTA_LANDMARKS: Landmark[] = [
  // Centro & Eje Histórico
  { id: 'plaza-9-de-julio', name: 'Plaza 9 de Julio', area: 'Centro', kind: 'plaza', lat: -24.78925, lng: -65.41026, aliases: ['centro', 'catedral', 'cabildo', 'microcentro'] },
  { id: 'mercado-san-miguel', name: 'Mercado San Miguel', area: 'Centro', kind: 'comercio', lat: -24.79258, lng: -65.41362, aliases: ['mercado', 'san martin', 'ituzaingo'] },
  { id: 'teleferico-san-bernardo', name: 'Teleférico San Bernardo', area: 'Parque San Martín', kind: 'turismo', lat: -24.79176, lng: -65.39706, aliases: ['cerro', 'san bernardo', 'parque san martin', 'teleferico'] },
  { id: 'terminal-omnibus', name: 'Terminal de Ómnibus de Salta', area: 'Centro Este', kind: 'terminal', lat: -24.79595, lng: -65.40015, aliases: ['terminal', 'colectivos larga distancia', 'yrigoyen'] },
  { id: 'hospital-san-bernardo', name: 'Hospital San Bernardo', area: 'Centro Este', kind: 'salud', lat: -24.79210, lng: -65.39950, aliases: ['hospital', 'tobías', 'boedo'] },
  { id: 'hospital-materno-infantil', name: 'Hospital Público Materno Infantil', area: 'Norte Centro', kind: 'salud', lat: -24.77216, lng: -65.41562, aliases: ['materno', 'infantil', 'sarmiento'] },
  { id: 'plaza-alvarado', name: 'Plaza Alvarado', area: 'Centro Oeste', kind: 'plaza', lat: -24.78923, lng: -65.42834, aliases: ['ayacucho', 'caseros', 'oeste'] },
  { id: 'plaza-espana', name: 'Plaza España', area: 'Macrocentro NO', kind: 'plaza', lat: -24.77912, lng: -65.43142, aliases: ['entre rios', 'guemes'] },
  { id: 'alto-noa', name: 'Alto NOA Shopping', area: 'Norte Centro', kind: 'comercio', lat: -24.77530, lng: -65.40550, aliases: ['shopping', 'bicentenario'] },
  { id: 'centro-civico-municipal', name: 'Centro Cívico Municipal', area: 'Av. Paraguay', kind: 'comercio', lat: -24.80471, lng: -65.42075, aliases: ['municipalidad', 'ccm', 'paraguay 1240'] },
  { id: 'grand-bourg', name: 'Centro Cívico Grand Bourg', area: 'Oeste', kind: 'comercio', lat: -24.78159, lng: -65.45101, aliases: ['casa de gobierno', 'los incas', 'grand bourg'] },
  { id: 'balneario-xamena', name: 'Balneario Carlos Xamena', area: 'Sudoeste', kind: 'turismo', lat: -24.80890, lng: -65.42880, aliases: ['camping', 'xamena', 'rio arenales'] },

  // Zona Norte (Ciudad del Milagro, UNSa, UCASAL, Tres Cerritos, El Huaico)
  { id: 'tres-cerritos', name: 'Tres Cerritos', area: 'Zona Norte', kind: 'barrio', lat: -24.76420, lng: -65.39410, aliases: ['los tarcos', 'santuario'] },
  { id: 'ucasal', name: 'UCASAL (Universidad Católica)', area: 'Campo Castañares', kind: 'estudio', lat: -24.73924, lng: -65.39239, aliases: ['catolica', 'universidad catolica', 'castañares'] },
  { id: 'unsa', name: 'UNSa (Universidad Nacional de Salta)', area: 'Zona Norte', kind: 'estudio', lat: -24.72656, lng: -65.40753, aliases: ['universidad', 'av bolivia'] },
  { id: 'ciudad-del-milagro', name: 'Ciudad del Milagro', area: 'Zona Norte', kind: 'barrio', lat: -24.72109, lng: -65.40322, aliases: ['cdad del milagro', 'milagro', 'sol castellanos'] },
  { id: 'ciudad-judicial', name: 'Ciudad Judicial', area: 'Zona Norte', kind: 'comercio', lat: -24.72890, lng: -65.41480, aliases: ['tribunales', 'av bolivia'] },
  { id: 'parque-bicentenario', name: 'Parque del Bicentenario', area: 'Zona Norte Oeste', kind: 'turismo', lat: -24.73418, lng: -65.41985, aliases: ['bicentenario', 'parque norte'] },
  { id: 'barrio-el-huaico', name: 'Barrio El Huaico', area: 'Zona Norte Oeste', kind: 'barrio', lat: -24.72840, lng: -65.42650, aliases: ['huaico', 'mirasoles', 'universidad'] },

  // Zona Sur (Paseo Salta, Limache, San Carlos, Parque La Vega)
  { id: 'paseo-salta', name: 'Paseo Salta (ex Híper Libertad)', area: 'Av. Paraguay y Tavella', kind: 'comercio', lat: -24.82998, lng: -65.43146, aliases: ['libertad', 'hiper libertad', 'rotonda tavella'] },
  { id: 'estadio-martearena', name: 'Estadio Padre Ernesto Martearena', area: 'Zona Sur', kind: 'turismo', lat: -24.82080, lng: -65.41920, aliases: ['estadio', 'centro de convenciones'] },
  { id: 'barrio-limache', name: 'Barrio Limache', area: 'Zona Sur', kind: 'barrio', lat: -24.84606, lng: -65.43161, aliases: ['limache', 'excombatientes'] },
  { id: 'barrio-san-carlos', name: 'Barrio San Carlos', area: 'Zona Sur', kind: 'barrio', lat: -24.85588, lng: -65.44184, aliases: ['san carlos', 'huayratata', '1a'] },

  // Zona Sudeste y Este (Villa Lavalle, 9 de Julio, Norte Grande, Sanidad II, Solidaridad, Autódromo)
  { id: 'villa-lavalle', name: 'Villa Lavalle', area: 'Sudeste', kind: 'barrio', lat: -24.81520, lng: -65.39820, aliases: ['lavalle', 'san felipe y santiago'] },
  { id: 'barrio-9-de-julio', name: 'Barrio 9 de Julio', area: 'Sudeste', kind: 'barrio', lat: -24.80850, lng: -65.38860, aliases: ['9 de julio', 'tavella'] },
  { id: 'norte-grande', name: 'Barrio Norte Grande', area: 'Sudeste', kind: 'barrio', lat: -24.82788, lng: -65.38310, aliases: ['felipe varela', 'norte grande', 'antojitos'] },
  { id: 'sanidad-ii', name: 'Barrio Sanidad II', area: 'Sudeste', kind: 'barrio', lat: -24.83580, lng: -65.39240, aliases: ['sanidad', 'enio pontussi'] },
  { id: 'hospital-papa-francisco', name: 'Hospital Papa Francisco', area: 'Sudeste', kind: 'salud', lat: -24.83290, lng: -65.38340, aliases: ['papa francisco', 'solidaridad hospital'] },
  { id: 'barrio-solidaridad', name: 'Barrio Solidaridad', area: 'Sudeste', kind: 'barrio', lat: -24.84120, lng: -65.37750, aliases: ['solidaridad', 'san ignacio', 'discepolo'] },
  { id: 'autodromo', name: 'Barrio Autódromo', area: 'Este', kind: 'barrio', lat: -24.80510, lng: -65.36620, aliases: ['av fangio', 'portezuelo', 'las colinas'] },

  // Zona Oeste y Metropolitanos
  { id: 'barrio-palermo', name: 'Barrio Palermo', area: 'Oeste', kind: 'barrio', lat: -24.78960, lng: -65.45850, aliases: ['palermo', 'hipodromo', 'roberto romero'] },
  { id: 'san-lorenzo', name: 'San Lorenzo', area: 'Área Metropolitana', kind: 'localidad', lat: -24.72950, lng: -65.48920, aliases: ['quebrada', 'villa san lorenzo', '7e'] },
  { id: 'vaqueros', name: 'Vaqueros', area: 'Área Metropolitana', kind: 'localidad', lat: -24.69240, lng: -65.40950, aliases: ['rio vaqueros', 'costanera', 'ruta 9'] },
  { id: 'la-caldera', name: 'La Caldera', area: 'Área Metropolitana', kind: 'localidad', lat: -24.60220, lng: -65.38120, aliases: ['caldera', 'ruta 9 norte'] },
  { id: 'cerrillos', name: 'Cerrillos', area: 'Área Metropolitana', kind: 'localidad', lat: -24.90160, lng: -65.48520, aliases: ['ruta 68', 'cerrillos centro'] },
  { id: 'la-merced', name: 'La Merced', area: 'Área Metropolitana', kind: 'localidad', lat: -24.97180, lng: -65.49060, aliases: ['merced', 'valle de lerma'] },
  { id: 'rosario-de-lerma', name: 'Rosario de Lerma', area: 'Área Metropolitana', kind: 'localidad', lat: -24.98340, lng: -65.58040, aliases: ['rosario', 'lerma', 'ruta 36'] },
  { id: 'campo-quijano', name: 'Campo Quijano', area: 'Área Metropolitana', kind: 'localidad', lat: -24.90820, lng: -65.63780, aliases: ['quijano', 'ruta 51', 'portal de los andes'] },
  { id: 'atocha-cienaga', name: 'Atocha / La Ciénaga', area: 'Área Metropolitana', kind: 'localidad', lat: -24.78780, lng: -65.48320, aliases: ['atocha', 'cienaga', 'ruta 28'] },
  { id: 'san-agustin', name: 'San Agustín', area: 'Área Metropolitana', kind: 'localidad', lat: -24.96120, lng: -65.42450, aliases: ['rp 21', 'rp 26', '7f'] },
  { id: 'la-isla', name: 'La Isla', area: 'Área Metropolitana', kind: 'localidad', lat: -24.90650, lng: -65.41520, aliases: ['la isla', 'cerrillos'] },
  { id: 'la-silleta', name: 'La Silleta', area: 'Área Metropolitana', kind: 'localidad', lat: -24.93890, lng: -65.58610, aliases: ['silleta', 'rn 51'] },
  { id: 'el-encon', name: 'El Encón', area: 'Área Metropolitana', kind: 'localidad', lat: -24.91820, lng: -65.54510, aliases: ['encon', 'rn 51'] },
  { id: 'el-carril', name: 'El Carril', area: 'Área Metropolitana', kind: 'localidad', lat: -25.07520, lng: -65.49180, aliases: ['carril', 'rn 68', 'enlace'] },
  { id: 'chicoana', name: 'Chicoana', area: 'Área Metropolitana', kind: 'localidad', lat: -25.10450, lng: -65.53350, aliases: ['chicoana', 'rp 33'] },
  { id: 'coronel-moldes', name: 'Coronel Moldes', area: 'Área Metropolitana', kind: 'localidad', lat: -25.27970, lng: -65.47920, aliases: ['moldes', 'el prestamo', 'cabra corral', 'rp 47'] },
];

export const QUICK_TRIP_PRESETS: QuickTripPreset[] = [
  { id: 'milagro-centro', label: 'Milagro → Centro', originId: 'ciudad-del-milagro', destinationId: 'plaza-9-de-julio' },
  { id: 'norte-grande-ucasal', label: 'Norte Grande → UCASAL', originId: 'norte-grande', destinationId: 'ucasal' },
  { id: 'san-carlos-teleferico', label: 'San Carlos → Teleférico', originId: 'barrio-san-carlos', destinationId: 'teleferico-san-bernardo' },
  { id: 'san-lorenzo-centro', label: 'San Lorenzo → Centro', originId: 'san-lorenzo', destinationId: 'plaza-9-de-julio' },
];
