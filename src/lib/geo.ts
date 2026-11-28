/**
 * Geographic coordinate helpers for pickup points & stations.
 */

export type Coords = { lat: number; lng: number };

export function isValidCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function isLocationUrl(raw: string): boolean {
  const s = raw.trim();
  if (!/^https?:\/\//i.test(s)) return false;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Extracts latitude and longitude from:
 * - Raw "lat, lng" strings (e.g. "-1.2014, 36.9125")
 * - Google Maps / Apple Maps / OSM / geo: URLs containing @lat,lng, ?q=lat,lng,
 *   ?ll=lat,lng, center=lat,lng, mlat=...&mlon=..., destination=lat,lng, or !3dlat!4dlng
 */
export function parseCoordsFromInput(raw: string): Coords | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // Keep original if malformed percent-encoding
  }

  const candidates = decoded === trimmed ? [trimmed] : [trimmed, decoded];
  const coordPair = "(-?\\d+(?:\\.\\d+)?)\\s*[,+\\s]\\s*(-?\\d+(?:\\.\\d+)?)";

  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    new RegExp(`[?&](?:q|ll|sll|center|query|destination)=(?:loc:)?${coordPair}`, "i"),
    /[?&]mlat=(-?\d+(?:\.\d+)?)&mlon=(-?\d+(?:\.\d+)?)/i,
    /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i,
    /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const s of candidates) {
    for (const re of patterns) {
      const m = s.match(re);
      if (m) {
        const lat = Number(m[1]);
        const lng = Number(m[2]);
        if (isValidCoords(lat, lng)) {
          return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
        }
      }
    }
  }
  return null;
}

export function googleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export function googleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export function openStreetMapEmbedUrl(lat: number, lng: number): string {
  const dLng = 0.005;
  const dLat = 0.0035;
  const bbox = `${lng - dLng},${lat - dLat},${lng + dLng},${lat + dLat}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat},${lng}`;
}
