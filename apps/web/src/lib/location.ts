export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

export const CITY_CENTERS: Record<SupportedCity, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const MAX_SERVICE_RADIUS_KM = 40;

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Returns the nearest supported city only if within MAX_SERVICE_RADIUS_KM.
 * Returns null when outside supported service areas (never silently remaps).
 */
export function findNearestSupportedCity(
  lat: number,
  lng: number,
): { city: SupportedCity; distanceKm: number } | null {
  let best: { city: SupportedCity; distanceKm: number } | null = null;

  for (const city of SUPPORTED_CITIES) {
    const center = CITY_CENTERS[city];
    const distanceKm = haversineKm(lat, lng, center.lat, center.lng);
    if (!best || distanceKm < best.distanceKm) {
      best = { city, distanceKm };
    }
  }

  if (!best || best.distanceKm > MAX_SERVICE_RADIUS_KM) {
    return null;
  }

  return best;
}

export function formatGeolocationError(code: number): string {
  switch (code) {
    case 1:
      return "Location permission was denied. Please select your city manually.";
    case 2:
      return "Your location is currently unavailable. Please select your city manually.";
    case 3:
      return "Location request timed out. Please try again or select your city manually.";
    default:
      return "Unable to detect your location. Please select your city manually.";
  }
}

export interface BrowserCoords {
  lat: number;
  lng: number;
}

export function requestBrowserLocation(
  timeoutMs = 10_000,
): Promise<BrowserCoords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation is not supported by your browser. Please select your city manually."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (err) => {
        reject(new Error(formatGeolocationError(err.code)));
      },
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 60_000,
      },
    );
  });
}
