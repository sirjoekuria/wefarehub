"use client";

import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Modal, Field, ErrorNote, StatusPill } from "@/components/rh-ui";
import { IconDownload, IconCheck, IconX } from "@/components/icons";

type StationOption = {
  id: number;
  name: string;
  code: string;
  isArchived: boolean;
  memberCount: number;
};

type ParsedRow = {
  line: number;
  name: string;
  idNumber: string;
  phone: string;
  email: string;
  bikeRegNo: string;
  bikeModel: string;
  bikeColor: string;
  existingQrId: string;
  pickupStation: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  status: string;
  suspensionReason: string;
  joinedDate: string;
  warning?: string;
};

const TEMPLATE_HEADERS = [
  "Name",
  "ID Number",
  "Phone Number",
  "Email",
  "Registration Number",
  "Motorcycle Type",
  "Motorcycle Color",
  "QR Code Number",
  "Pickup Station",
  "Emergency Contact Name",
  "Emergency Contact Phone",
  "Status",
  "Suspension Reason",
  "Joined Date",
];

function normHeader(h: string): string {
  return h
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function pick(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    const v = row[k];
    if (v != null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}

export function CsvImportModal({
  orgId,
  stations,
  initialStationId,
  onClose,
  onImported,
}: {
  orgId: number;
  stations: StationOption[];
  initialStationId?: number;
  onClose: () => void;
  onImported: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const activeStations = useMemo(() => stations.filter((s) => !s.isArchived), [stations]);
  const [defaultStationId, setDefaultStationId] = useState<number>(
    initialStationId && activeStations.some((s) => s.id === initialStationId)
      ? initialStationId
      : activeStations[0]?.id ?? 0,
  );
  const [createMissingStations, setCreateMissingStations] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [filename, setFilename] = useState("");
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [page, setPage] = useState(1);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<{
    imported: number;
    skipped: number;
    stationsCreated: number;
    skippedReasons: Array<{ row: number; name: string; reason: string }>;
  } | null>(null);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));

  const stationLookup = useMemo(() => {
    const set = new Set<string>();
    for (const s of activeStations) {
      set.add(s.name.trim().toLowerCase());
      set.add(s.code.trim().toLowerCase());
    }
    return set;
  }, [activeStations]);

  const missingStationCount = useMemo(() => {
    const missing = new Set<string>();
    for (const r of rows) {
      const st = r.pickupStation.trim().replace(/\s+/g, " ").toLowerCase();
      if (st && !stationLookup.has(st)) missing.add(st);
    }
    return missing.size;
  }, [rows, stationLookup]);

  function downloadTemplate() {
    const sampleRow = [
      "ALEX JUMA",
      "28754462",
      "+254713381156",
      "alex@example.com",
      "KMGR 225L",
      "BOXER 100",
      "RED",
      "QR 035",
      activeStations[0]?.name ?? "TRM",
      "JANE DOE",
      "0712345678",
      "Active",
      "",
      "2025-11-16",
    ];
    const csvContent = [
      TEMPLATE_HEADERS.map((h) => `"${h}"`).join(","),
      sampleRow.map((v) => `"${v}"`).join(","),
    ].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "riderhub-members-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleFile(file: File) {
    setError("");
    setSummary(null);
    setRows([]);
    setPage(1);
    setFilename(file.name);

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please choose a .csv file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("CSV file is too large (maximum 5 MB).");
      return;
    }

    setParsing(true);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: normHeader,
      complete: (res) => {
        setParsing(false);
        const fields = res.meta.fields ?? [];
        const hasName =
          fields.includes("name") ||
          fields.includes("full_name") ||
          fields.includes("member_name") ||
          (fields.includes("first_name") && fields.includes("surname"));
        if (!hasName) {
          setError('Missing required "Name" column in CSV. Download the template to see the expected headers.');
          return;
        }
        if (res.errors.length > 0 && res.data.length === 0) {
          setError(`CSV parse error on row ${(res.errors[0].row ?? 0) + 2}: ${res.errors[0].message}`);
          return;
        }
        if (res.data.length === 0) {
          setError("This CSV file has no member rows.");
          return;
        }
        if (res.data.length > 5000) {
          setError("Import up to 5,000 members at once. Please split this file into smaller batches.");
          return;
        }

        const parsed: ParsedRow[] = res.data.map((r, i) => {
          const combinedName =
            pick(r, ["name", "full_name", "member_name"]) ||
            [pick(r, ["first_name"]), pick(r, ["middle_name"]), pick(r, ["surname", "last_name"])]
              .filter(Boolean)
              .join(" ");
          const status = pick(r, ["status"]) || "Active";
          return {
            line: i + 2,
            name: combinedName,
            idNumber: pick(r, ["id_number", "national_id", "id"]),
            phone: pick(r, ["phone_number", "phone", "mobile"]),
            email: pick(r, ["email", "email_address"]),
            bikeRegNo: pick(r, ["registration_number", "bike_reg_no", "plate_number", "reg_no"]),
            bikeModel: pick(r, ["motorcycle_type", "bike_model", "motorcycle", "bike_type"]),
            bikeColor: pick(r, ["motorcycle_color", "bike_color", "color"]),
            existingQrId: pick(r, ["qr_code_number", "qr_code", "qr_number", "existing_qr_id"]),
            pickupStation: pick(r, ["pickup_station", "station", "station_name"]),
            emergencyContactName: pick(r, ["emergency_contact_name", "emergency_name"]),
            emergencyContactPhone: pick(r, ["emergency_contact_phone", "emergency_phone"]),
            status,
            suspensionReason: pick(r, ["suspension_reason"]),
            joinedDate: pick(r, ["joined_date", "registration_date", "date_joined"]),
            warning: !combinedName ? "Missing name" : undefined,
          };
        });

        setRows(parsed);
      },
      error: (err) => {
        setParsing(false);
        setError(err.message || "Failed to read CSV file.");
      },
    });
  }

  async function submitImport() {
    if (!rows.length || saving) return;
    if (!defaultStationId) {
      setError("Please select a default pickup station for rows without a station.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/members/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId,
          defaultStationId,
          createMissingStations,
          skipDuplicates,
          rows: rows.map((r) => ({
            name: r.name,
            idNumber: r.idNumber,
            phone: r.phone,
            email: r.email,
            bikeRegNo: r.bikeRegNo,
            bikeModel: r.bikeModel,
            bikeColor: r.bikeColor,
            existingQrId: r.existingQrId,
            pickupStation: r.pickupStation,
            emergencyContactName: r.emergencyContactName,
            emergencyContactPhone: r.emergencyContactPhone,
            status: r.status,
            suspensionReason: r.suspensionReason,
            joinedDate: r.joinedDate,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Import failed.");
        return;
      }
      setSummary(data);
      onImported();
    } catch {
      setError("Network error while importing members.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Import Members from CSV"
      onClose={onClose}
      wide
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3.5 py-2.5 text-[12px]">
          <span className="text-[var(--ink-soft)]">
            Supports <strong className="text-[var(--ink)]">Name, ID Number, Phone Number, Email, Registration Number, Motorcycle Type, Motorcycle Color, QR Code Number, Pickup Station, Emergency Contact, Status, Suspension Reason, Joined Date</strong>.
          </span>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 font-bold text-[var(--pine-deep)] hover:underline shrink-0"
            onClick={downloadTemplate}
          >
            <IconDownload className="w-3.5 h-3.5" />
            Download template
          </button>
        </div>

        <ErrorNote msg={error} />

        {summary ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 font-bold text-emerald-900 dark:text-emerald-300 text-[14px]">
                <IconCheck className="w-4 h-4" />
                CSV Import Complete
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1 text-center">
                <div className="rounded-lg bg-[var(--bg)] border border-[var(--line)] p-2.5">
                  <div className="text-[20px] font-extrabold text-[var(--pine-deep)]">{summary.imported}</div>
                  <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Members Imported</div>
                </div>
                <div className="rounded-lg bg-[var(--bg)] border border-[var(--line)] p-2.5">
                  <div className="text-[20px] font-extrabold text-[var(--ink)]">{summary.stationsCreated}</div>
                  <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Stations Created</div>
                </div>
                <div className="rounded-lg bg-[var(--bg)] border border-[var(--line)] p-2.5">
                  <div className="text-[20px] font-extrabold text-[var(--ink-soft)]">{summary.skipped}</div>
                  <div className="text-[11px] font-semibold text-[var(--ink-faint)]">Skipped</div>
                </div>
              </div>
            </div>

            {summary.skippedReasons.length > 0 ? (
              <div className="rounded-xl border border-[var(--line)] overflow-hidden">
                <div className="px-3.5 py-2 bg-[var(--paper)] text-[11.5px] font-bold text-[var(--ink-soft)] border-b border-[var(--line)]">
                  Skipped Rows ({summary.skippedReasons.length})
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-[var(--line)] text-[12px]">
                  {summary.skippedReasons.map((s, idx) => (
                    <div key={idx} className="px-3.5 py-2 flex items-center justify-between gap-3">
                      <span className="font-semibold">
                        Row {s.row}: {s.name || "—"}
                      </span>
                      <span className="text-[var(--ink-faint)]">{s.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex justify-end pt-1">
              <button type="button" className="rh-btn rh-btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : !rows.length ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className={`rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              dragging ? "border-[var(--pine)] bg-[var(--pine-soft)]/30" : "border-[var(--line-strong)] bg-[var(--paper)]"
            }`}
          >
            <div className="font-bold text-[14px] text-[var(--ink)]">Drop your CSV file here</div>
            <p className="mt-1 text-[12px] text-[var(--ink-faint)]">
              Up to 5,000 members per upload · CSV files up to 5 MB
            </p>
            <button
              type="button"
              className="rh-btn rh-btn-outline mt-4"
              disabled={parsing}
              onClick={() => inputRef.current?.click()}
            >
              {parsing ? "Reading CSV…" : "Choose CSV File"}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-bold">
                <span>{filename}</span>
                <span className="rh-pill" style={{ background: "var(--pine-soft)", color: "var(--pine-deep)" }}>
                  {rows.length} rows ready
                </span>
              </div>
              <button
                type="button"
                className="text-[12px] font-bold text-[var(--pine-deep)] hover:underline inline-flex items-center gap-1"
                disabled={saving}
                onClick={() => {
                  setRows([]);
                  setFilename("");
                  setError("");
                  if (inputRef.current) inputRef.current.value = "";
                }}
              >
                <IconX className="w-3.5 h-3.5" /> Choose different file
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3.5">
              <Field label="Default Pickup Station (for blank/unmatched rows)">
                <select
                  className="rh-input !w-full"
                  value={defaultStationId}
                  onChange={(e) => setDefaultStationId(Number(e.target.value))}
                >
                  {activeStations.length === 0 ? (
                    <option value={0}>No active stations — create one first</option>
                  ) : null}
                  {activeStations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex flex-col justify-center gap-2 text-[12.5px]">
                <label className="flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={createMissingStations}
                    onChange={(e) => setCreateMissingStations(e.target.checked)}
                  />
                  <span>
                    Auto-create missing stations from CSV
                    {missingStationCount > 0 ? ` (${missingStationCount} new)` : ""}
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                  />
                  <span>Skip duplicate ID Numbers &amp; QR Codes</span>
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--line)] overflow-x-auto max-h-[320px]">
              <table className="rh-table text-[12px] min-w-[720px]">
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Name</th>
                    <th>ID No.</th>
                    <th>Phone</th>
                    <th>Bike Reg</th>
                    <th>QR</th>
                    <th>Station</th>
                    <th>Status</th>
                    <th>Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((page - 1) * pageSize, page * pageSize).map((r) => {
                    const stClean = r.pickupStation.trim().replace(/\s+/g, " ");
                    const stKnown = stClean ? stationLookup.has(stClean.toLowerCase()) : false;
                    return (
                      <tr key={r.line}>
                        <td className="text-[var(--ink-faint)] font-mono">{r.line}</td>
                        <td className="font-bold">{r.name || <span className="text-[var(--danger)]">Missing</span>}</td>
                        <td className="font-mono">{r.idNumber || "—"}</td>
                        <td className="font-mono">{r.phone || "—"}</td>
                        <td className="font-mono">{r.bikeRegNo || "—"}</td>
                        <td className="font-mono">{r.existingQrId || "—"}</td>
                        <td>
                          {stClean ? (
                            <span>
                              {stClean}{" "}
                              {!stKnown && createMissingStations ? (
                                <span className="text-[10px] font-bold text-[var(--pine-deep)]">(new)</span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="text-[var(--ink-faint)] italic">Default</span>
                          )}
                        </td>
                        <td>
                          <StatusPill status={(r.status || "active").toLowerCase()} />
                        </td>
                        <td className="font-mono">{r.joinedDate || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between text-[12px] text-[var(--ink-soft)]">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    className="rh-btn rh-btn-outline rh-btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    className="rh-btn rh-btn-outline rh-btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button type="button" className="rh-btn rh-btn-ghost" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button
                type="button"
                className="rh-btn rh-btn-primary font-bold"
                disabled={saving || !defaultStationId}
                onClick={submitImport}
              >
                {saving ? "Importing members…" : `Import ${rows.length} Members`}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
