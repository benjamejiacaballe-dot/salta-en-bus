export type GeoLocationErrorCode =
  | 'UNSUPPORTED'
  | 'INSECURE_CONTEXT'
  | 'PERMISSION_DENIED'
  | 'POSITION_UNAVAILABLE'
  | 'TIMEOUT'
  | 'UNKNOWN';

export interface GeoLocationResult {
  lat: number;
  lng: number;
  accuracyMeters: number;
  isInSaltaArea: boolean;
}

export class GeoLocationError extends Error {
  public readonly code: GeoLocationErrorCode;

  constructor(code: GeoLocationErrorCode, message: string) {
    super(message);
    this.name = 'GeoLocationError';
    this.code = code;
  }
}

export const SALTA_AREA_BOUNDS = {
  minLat: -25.45,
  maxLat: -24.45,
  minLng: -65.85,
  maxLng: -65.1,
};

export function isInsideSaltaArea(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= SALTA_AREA_BOUNDS.minLat &&
    lat <= SALTA_AREA_BOUNDS.maxLat &&
    lng >= SALTA_AREA_BOUNDS.minLng &&
    lng <= SALTA_AREA_BOUNDS.maxLng
  );
}

export function requestCurrentPosition(): Promise<GeoLocationResult> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      reject(
        new GeoLocationError(
          'UNSUPPORTED',
          'La geolocalización no está disponible en este entorno.'
        )
      );
      return;
    }

    if (!window.isSecureContext) {
      reject(
        new GeoLocationError(
          'INSECURE_CONTEXT',
          'Para pedir tu ubicación, abrí el sitio desde una conexión segura (HTTPS) o localhost.'
        )
      );
      return;
    }

    if (!navigator.geolocation) {
      reject(
        new GeoLocationError(
          'UNSUPPORTED',
          'Tu navegador no permite obtener la ubicación actual. Probá buscar tu barrio o marcarlo en el mapa.'
        )
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(5));
        const lng = Number(position.coords.longitude.toFixed(5));
        const accuracyMeters = Math.round(position.coords.accuracy || 0);
        resolve({
          lat,
          lng,
          accuracyMeters,
          isInSaltaArea: isInsideSaltaArea(lat, lng),
        });
      },
      (error) => {
        switch (error.code) {
          case error.PERMISSION_DENIED:
            reject(
              new GeoLocationError(
                'PERMISSION_DENIED',
                'No diste permiso de ubicación. Activá el permiso de GPS en tu navegador para usar tu punto actual.'
              )
            );
            break;
          case error.POSITION_UNAVAILABLE:
            reject(
              new GeoLocationError(
                'POSITION_UNAVAILABLE',
                'No pudimos detectar tu señal de ubicación en este momento. Verificá que el GPS esté encendido.'
              )
            );
            break;
          case error.TIMEOUT:
            reject(
              new GeoLocationError(
                'TIMEOUT',
                'Se agotó el tiempo buscando tu ubicación. Intentá de nuevo o elegí un punto en el mapa.'
              )
            );
            break;
          default:
            reject(
              new GeoLocationError(
                'UNKNOWN',
                'Ocurrió un problema al obtener tu ubicación. Probá de nuevo en unos segundos.'
              )
            );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  });
}
