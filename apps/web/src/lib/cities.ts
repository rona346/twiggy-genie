import { SUPPORTED_CITIES } from "./location";

export interface CityOption {
  name: string;
  state: string;
  country: string;
  lat: number;
  lng: number;
  supported: boolean;
}

const SUPPORTED_SET = new Set<string>(SUPPORTED_CITIES);

const RAW_INDIAN_CITIES: Array<Omit<CityOption, "supported">> = [
  // Supported Twiggy Genie dataset cities
  { name: "Bengaluru", state: "Karnataka", country: "India", lat: 12.9716, lng: 77.5946 },
  { name: "Mumbai", state: "Maharashtra", country: "India", lat: 19.076, lng: 72.8777 },
  { name: "Delhi", state: "Delhi", country: "India", lat: 28.6139, lng: 77.209 },
  { name: "Hyderabad", state: "Telangana", country: "India", lat: 17.385, lng: 78.4867 },
  { name: "Chennai", state: "Tamil Nadu", country: "India", lat: 13.0827, lng: 80.2707 },
  { name: "Pune", state: "Maharashtra", country: "India", lat: 18.5204, lng: 73.8567 },
  // Additional major Indian cities (service not yet available)
  { name: "Ahmedabad", state: "Gujarat", country: "India", lat: 23.0225, lng: 72.5714 },
  { name: "Kolkata", state: "West Bengal", country: "India", lat: 22.5726, lng: 88.3639 },
  { name: "Jaipur", state: "Rajasthan", country: "India", lat: 26.9124, lng: 75.7873 },
  { name: "Lucknow", state: "Uttar Pradesh", country: "India", lat: 26.8467, lng: 80.9462 },
  { name: "Surat", state: "Gujarat", country: "India", lat: 21.1702, lng: 72.8311 },
  { name: "Nagpur", state: "Maharashtra", country: "India", lat: 21.1458, lng: 79.0882 },
  { name: "Indore", state: "Madhya Pradesh", country: "India", lat: 22.7196, lng: 75.8577 },
  { name: "Bhopal", state: "Madhya Pradesh", country: "India", lat: 23.2599, lng: 77.4126 },
  { name: "Chandigarh", state: "Chandigarh", country: "India", lat: 30.7333, lng: 76.7794 },
  { name: "Kochi", state: "Kerala", country: "India", lat: 9.9312, lng: 76.2673 },
  { name: "Coimbatore", state: "Tamil Nadu", country: "India", lat: 11.0168, lng: 76.9558 },
  { name: "Mysuru", state: "Karnataka", country: "India", lat: 12.2958, lng: 76.6394 },
  { name: "Noida", state: "Uttar Pradesh", country: "India", lat: 28.5355, lng: 77.391 },
  { name: "Gurugram", state: "Haryana", country: "India", lat: 28.4595, lng: 77.0266 },
  { name: "Patna", state: "Bihar", country: "India", lat: 25.5941, lng: 85.1376 },
  { name: "Guwahati", state: "Assam", country: "India", lat: 26.1445, lng: 91.7362 },
  { name: "Bhubaneswar", state: "Odisha", country: "India", lat: 20.2961, lng: 85.8245 },
  { name: "Visakhapatnam", state: "Andhra Pradesh", country: "India", lat: 17.6868, lng: 83.2185 },
  { name: "Thiruvananthapuram", state: "Kerala", country: "India", lat: 8.5241, lng: 76.9366 },
  // Duplicate city names across states for disambiguation
  { name: "Aurangabad", state: "Maharashtra", country: "India", lat: 19.8762, lng: 75.3433 },
  { name: "Aurangabad", state: "Bihar", country: "India", lat: 24.7536, lng: 84.3742 },
  { name: "Bilaspur", state: "Chhattisgarh", country: "India", lat: 22.0797, lng: 82.1409 },
  { name: "Bilaspur", state: "Himachal Pradesh", country: "India", lat: 31.3396, lng: 76.76 },
  { name: "Pratapgarh", state: "Uttar Pradesh", country: "India", lat: 25.895, lng: 81.946 },
  { name: "Pratapgarh", state: "Rajasthan", country: "India", lat: 24.0322, lng: 74.7825 },
];

export const INDIAN_CITIES: CityOption[] = RAW_INDIAN_CITIES.map((c) => ({
  ...c,
  supported: SUPPORTED_SET.has(c.name),
}));

export function searchCities(query: string, limit = 8): CityOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return INDIAN_CITIES.slice(0, limit);

  return INDIAN_CITIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.state.toLowerCase().includes(q),
  )
    .sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (a.supported !== b.supported) return a.supported ? -1 : 1;
      return a.name.localeCompare(b.name) || a.state.localeCompare(b.state);
    })
    .slice(0, limit);
}

export function formatCityLabel(city: Pick<CityOption, "name" | "state" | "country">): string {
  return `${city.name}, ${city.state}, ${city.country}`;
}
