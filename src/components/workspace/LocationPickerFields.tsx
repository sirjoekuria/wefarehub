"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, MapPin, Navigation } from "lucide-react";
import { googleMapsPinUrl, isLocationUrl, isValidCoords, parseCoordsFromInput } from "@/lib/geo";

/**
 * Reusable GPS coordinate & map link capture fields for pickup stations:
 * supports one-tap browser GPS, pasting a Google Maps link (including short maps.app.goo.gl links)
 * or "lat, lng", or manual entry.
 */
export function LocationPickerFields({
  latitude,
  longitude,
  locationUrl = "",
  previewLabel,
  onChange,
  onLocationUrlChange,
}: {
  latitude: string;
  longitude: string;
  locationUrl?: string;
  previewLabel?: string;
  onChange: (lat: string, lng: string) => void;
  onLocationUrlChange?: (url: string) => void;
}) {
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [geoErr, setGeoErr] = useState("");
  const [geoInfo, setGeoInfo] = useState("");
  const [pasteVal, setPasteVal] = useState(locationUrl);

  useEffect(() => {
    setPasteVal(locationUrl);
  }, [locationUrl]);

  const latNum = latitude.trim() ? Number(latitude) : NaN;
  const lngNum = longitude.trim() ? Number(longitude) : NaN;
  const hasValid = isValidCoords(latNum, lngNum);

  function useCurrentGps() {
    setGeoErr("");
    setGeoInfo("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoErr("GPS geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange(pos.coords.latitude.toFixed(6), pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      (err) => {
        setGeoErr(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Allow location access or paste a Google Maps link below."
            : "Could not read GPS location. Try pasting a Google Maps link instead."
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  async function handlePaste(val: string) {
    setPasteVal(val);
    setGeoErr("");
    setGeoInfo("");
    const trimmed = val.trim();

    if (!trimmed) {
      onLocationUrlChange?.("");
      return;
    }

    const isUrl = isLocationUrl(trimmed);
    if (isUrl) {
      onLocationUrlChange?.(trimmed);
    }

    const parsed = parseCoordsFromInput(trimmed);
    if (parsed) {
      onChange(String(parsed.lat), String(parsed.lng));
      if (!isUrl) {
        setPasteVal("");
      } else {
        setGeoInfo("Coordinates extracted and map link ready to save.");
      }
      return;
    }

    if (isUrl) {
      setResolving(true);
      try {
        const res = await fetch("/api/geo/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: trimmed }),
        });
        const data = await res.json();
        if (res.ok && data?.coords) {
          onChange(String(data.coords.lat), String(data.coords.lng));
          if (data.resolvedUrl) {
            onLocationUrlChange?.(data.resolvedUrl);
            setPasteVal(data.resolvedUrl);
          }
          setGeoInfo("Map link resolved and GPS coordinates extracted.");
        } else {
          setGeoInfo("Map link will be saved. You can also enter Latitude/Longitude manually if needed.");
        }
      } catch {
        setGeoInfo("Map link will be saved. Could not auto-extract coordinates right now.");
      } finally {
        setResolving(false);
      }
    }
  }

  const mapPreviewHref = hasValid
    ? googleMapsPinUrl(latNum, lngNum)
    : isLocationUrl(locationUrl)
      ? locationUrl
      : null;

  return (
    <section
      aria-labelledby="section-gps-heading"
      className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-4 space-y-4"
      data-purpose="gps-coordinates-card"
    >
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900" id="section-gps-heading">
              Exact GPS Pin &amp; Map Link
            </h2>
            <p className="text-[11px] text-slate-500">Coordinate telemetry for dispatch and route fencing</p>
          </div>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
          disabled={locating}
          onClick={useCurrentGps}
        >
          <Navigation className="w-3.5 h-3.5 text-emerald-600" />
          {locating ? "Locating…" : "Use current GPS"}
        </button>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1" htmlFor="maps-url">
          Paste Google Maps Link or Coordinates
        </label>
        <input
          id="maps-url"
          className="w-full rounded-lg border border-slate-300 bg-white text-xs text-slate-800 placeholder:text-slate-400 py-2.5 px-3 shadow-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 font-mono"
          value={pasteVal}
          onChange={(e) => handlePaste(e.target.value)}
          placeholder="Paste Google Maps URL or lat, lng..."
        />
        <p className="mt-1.5 text-[11px] text-slate-500">
          Supports{" "}
          <code className="text-slate-700 bg-slate-100 px-1 py-0.5 rounded text-[10px]">https://maps.app.goo.gl/...</code>
          ,{" "}
          <code className="text-slate-700 bg-slate-100 px-1 py-0.5 rounded text-[10px]">https://maps.google.com/?q=...</code>
          , or{" "}
          <code className="text-slate-700 bg-slate-100 px-1 py-0.5 rounded text-[10px]">-1.2014, 36.9125</code>
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1" htmlFor="station-latitude">
            Latitude
          </label>
          <div className="relative rounded-md shadow-sm">
            <input
              id="station-latitude"
              className="w-full rounded-lg border border-slate-300 bg-white text-xs font-mono font-medium text-slate-800 py-2 px-3 pr-20 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              value={latitude}
              onChange={(e) => onChange(e.target.value, longitude)}
              placeholder="-1.201400"
            />
            <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none text-slate-400 text-[10px] font-mono">
              DEG° N/S
            </div>
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1" htmlFor="station-longitude">
            Longitude
          </label>
          <div className="relative rounded-md shadow-sm">
            <input
              id="station-longitude"
              className="w-full rounded-lg border border-slate-300 bg-white text-xs font-mono font-medium text-slate-800 py-2 px-3 pr-20 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              value={longitude}
              onChange={(e) => onChange(latitude, e.target.value)}
              placeholder="36.912500"
            />
            <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none text-slate-400 text-[10px] font-mono">
              DEG° E/W
            </div>
          </div>
        </div>
      </div>

      {/* Mini Map Preview Visualizer Card */}
      <div
        className="relative h-28 w-full rounded-lg overflow-hidden border border-emerald-800/30 bg-grid-pattern shadow-inner flex items-center justify-center group"
        data-purpose="map-preview"
      >
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 to-transparent" />
        <div className="relative z-10 flex flex-col items-center">
          <span className="flex h-4 w-4 relative">
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                hasValid ? "bg-emerald-400" : isLocationUrl(locationUrl) ? "bg-teal-400" : "bg-amber-400"
              }`}
            />
            <span
              className={`relative inline-flex rounded-full h-4 w-4 border-2 border-white shadow-md ${
                hasValid ? "bg-emerald-500" : isLocationUrl(locationUrl) ? "bg-teal-500" : "bg-amber-500"
              }`}
            />
          </span>
          <span className="mt-1 px-2.5 py-0.5 rounded bg-slate-900/90 text-white text-[10px] font-mono border border-slate-700 backdrop-blur-xs">
            {previewLabel ? `${previewLabel} • ` : ""}
            {hasValid
              ? `${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`
              : isLocationUrl(locationUrl)
                ? "Map link attached"
                : "No GPS coordinates set"}
          </span>
        </div>

        {mapPreviewHref ? (
          <a
            href={mapPreviewHref}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-2 left-2 z-10 text-[10px] font-semibold text-emerald-200 hover:text-white bg-slate-900/80 px-2 py-0.5 rounded border border-slate-700/60 inline-flex items-center gap-1 transition-colors"
          >
            Preview Map <ExternalLink className="w-2.5 h-2.5" />
          </a>
        ) : null}

        <div className="absolute bottom-2 right-2 z-10">
          <span className="text-[10px] text-slate-300 bg-slate-900/80 px-2 py-0.5 rounded border border-slate-700/60 flex items-center gap-1">
            <CheckCircle2 className={`w-3 h-3 ${hasValid ? "text-emerald-400" : "text-slate-400"}`} />
            {hasValid ? "Geofence Synchronized" : isLocationUrl(locationUrl) ? "Map Link Ready" : "Awaiting GPS Pin"}
          </span>
        </div>
      </div>

      {resolving ? (
        <div className="text-[11.5px] font-semibold text-emerald-700">Resolving map link…</div>
      ) : null}
      {geoInfo ? <div className="text-[11.5px] font-semibold text-emerald-700">{geoInfo}</div> : null}
      {geoErr ? <div className="text-[11.5px] font-semibold text-red-600">{geoErr}</div> : null}
    </section>
  );
}
