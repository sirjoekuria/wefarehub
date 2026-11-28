import "server-only";
import { isValidCoords, parseCoordsFromInput, type Coords } from "./geo";

const ALLOWED_MAP_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "maps.google.com",
  "www.google.com",
  "google.com",
  "maps.apple.com",
  "www.openstreetmap.org",
  "openstreetmap.org",
  "osm.org",
  "waze.com",
  "ul.waze.com",
  "bing.com",
  "www.bing.com",
]);

function isAllowedMapHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return ALLOWED_MAP_HOSTS.has(host) || host.endsWith(".google.com") || host.endsWith(".goo.gl");
}

function extractCoordsFromText(text: string): Coords | null {
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:center|ll|q|query)=(-?\d+(?:\.\d+)?)(?:,|%2C)(-?\d+(?:\.\d+)?)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (isValidCoords(lat, lng)) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }
  }
  return null;
}

/**
 * Resolves a pasted map URL (including Google Maps short links like maps.app.goo.gl)
 * to its final URL and extracts GPS coordinates if available.
 */
export async function resolveMapUrl(rawUrl: string): Promise<{
  resolvedUrl: string;
  coords: Coords | null;
}> {
  const trimmed = rawUrl.trim();
  const direct = parseCoordsFromInput(trimmed);
  if (direct) {
    return { resolvedUrl: trimmed, coords: direct };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { resolvedUrl: trimmed, coords: null };
  }

  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || !isAllowedMapHost(parsed.hostname)) {
    return { resolvedUrl: trimmed, coords: null };
  }

  try {
    const res = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; WelfareMapResolver/1.0)",
      },
    });
    const finalUrl = res.url || trimmed;
    const fromFinalUrl = parseCoordsFromInput(finalUrl);
    if (fromFinalUrl) {
      return { resolvedUrl: finalUrl, coords: fromFinalUrl };
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("text/html")) {
      const html = (await res.text()).slice(0, 120_000);
      const fromHtml = extractCoordsFromText(html);
      if (fromHtml) {
        return { resolvedUrl: finalUrl, coords: fromHtml };
      }
    }
    return { resolvedUrl: finalUrl, coords: null };
  } catch {
    return { resolvedUrl: trimmed, coords: null };
  }
}
