"use client";

import { useState } from "react";
import { MapPin, Navigation } from "lucide-react";
import { Field } from "@/components/rh-ui";
import { googleMapsPinUrl, isValidCoords, parseCoordsFromInput } from "@/lib/geo";

/**
 * Reusable GPS coordinate capture fields for pickup stations:
 * supports one-tap browser GPS, pasting a Google Maps link / "lat, lng", or manual entry.
 */
export function LocationPickerFields({
  latitude,
  longitude,
  onChange,
}: {
  latitude: string;
  longitude: string;
  onChange: (lat: string, lng: string) => void;
}) {
  const [locating, setLocating] = useState(false);
  const [geoErr, setGeoErr] = useState("");
  const [pasteVal, setPasteVal] = useState("");

  const latNum = latitude.trim() ? Number(latitude) : NaN;
  const lngNum = longitude.trim() ? Number(longitude) : NaN;
  const hasValid = isValidCoords(latNum, lngNum);

  function useCurrentGps() {
    setGeoErr("");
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

  function handlePaste(val: string) {
    setPasteVal(val);
    setGeoErr("");
    const parsed = parseCoordsFromInput(val);
    if (parsed) {
      onChange(String(parsed.lat), String(parsed.lng));
      setPasteVal("");
    }
  }

  return (
    <div className="rounded-xl border border-[var(--line)] bg-white/60 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--ink)]">
          <MapPin className="w-3.5 h-3.5 text-[var(--pine)]" />
          Exact GPS Pin
        </div>
        <div className="flex items-center gap-2">
          {hasValid ? (
            <a
              href={googleMapsPinUrl(latNum, lngNum)}
              target="_blank"
              rel="noreferrer"
              className="text-[11.5px] font-bold text-[var(--pine)] hover:underline"
            >
              Preview on map ↗
            </a>
          ) : null}
          <button
            type="button"
            className="rh-btn rh-btn-outline rh-btn-sm"
            disabled={locating}
            onClick={useCurrentGps}
          >
            <Navigation className="w-3.5 h-3.5 text-[var(--pine)]" />
            {locating ? "Locating…" : "Use current GPS"}
          </button>
        </div>
      </div>

      <Field
        label="Paste Google Maps link or coordinates"
        hint="e.g. https://maps.google.com/?q=-1.2014,36.9125 or -1.2014, 36.9125"
      >
        <input
          className="rh-input text-[13px]"
          value={pasteVal}
          onChange={(e) => handlePaste(e.target.value)}
          placeholder="Paste Google Maps URL or lat, lng…"
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Latitude">
          <input
            className="rh-input font-mono text-[13px]"
            value={latitude}
            onChange={(e) => onChange(e.target.value, longitude)}
            placeholder="-1.201400"
          />
        </Field>
        <Field label="Longitude">
          <input
            className="rh-input font-mono text-[13px]"
            value={longitude}
            onChange={(e) => onChange(latitude, e.target.value)}
            placeholder="36.912500"
          />
        </Field>
      </div>

      {geoErr ? <div className="text-[11.5px] font-semibold text-[var(--danger)]">{geoErr}</div> : null}
    </div>
  );
}
