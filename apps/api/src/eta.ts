export const MINUTES_PER_KM = 4;
export const MIN_TRAVEL_MINUTES = 5;

export const CITY_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateTravelMinutes(
  restaurantLat: number,
  restaurantLng: number,
  city: string,
  deliveryLat?: number | null,
  deliveryLng?: number | null,
): number {
  const fallback = CITY_CENTROIDS[city] ?? { lat: restaurantLat, lng: restaurantLng };
  const targetLat = deliveryLat ?? fallback.lat;
  const targetLng = deliveryLng ?? fallback.lng;
  const distanceKm = haversineDistanceKm(restaurantLat, restaurantLng, targetLat, targetLng);
  return Math.max(MIN_TRAVEL_MINUTES, Math.ceil(distanceKm * MINUTES_PER_KM));
}

export function calculateEta(
  prepMinutes: number,
  restaurantLat: number,
  restaurantLng: number,
  city: string,
  deliveryLat?: number | null,
  deliveryLng?: number | null,
): { prep_minutes: number; travel_minutes: number; estimated_eta_minutes: number } {
  const travelMinutes = calculateTravelMinutes(
    restaurantLat,
    restaurantLng,
    city,
    deliveryLat,
    deliveryLng,
  );
  return {
    prep_minutes: prepMinutes,
    travel_minutes: travelMinutes,
    estimated_eta_minutes: prepMinutes + travelMinutes,
  };
}
