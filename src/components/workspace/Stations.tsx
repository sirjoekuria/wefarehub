"use client";

import { useEffect, useState } from "react";
import { Building2, Check, Info, Lock, Map, MapPin, ShieldCheck, Users } from "lucide-react";
import type { Ctx } from "./ctx";
import { Spinner, EmptyState, Modal, Field, ErrorNote } from "@/components/rh-ui";
import { IconPlus, IconLink, IconStages, IconX, IconCheck, IconSearch } from "@/components/icons";
import { StationDetail } from "./StationDetail";
import { LocationPickerFields } from "./LocationPickerFields";
import { googleMapsDirectionsUrl } from "@/lib/geo";

type Station = {
  id: number; name: string; code: string; location: string | null; locationUrl: string | null; description: string | null;
  isArchived: boolean; memberCount: number; activeMemberCount: number; pendingApplications: number;
  chairperson: string | null; secretary: string | null; deputy: string | null;
  chairpersonUserId?: number | null; secretaryUserId?: number | null; deputyUserId?: number | null;
  latitude: number | null; longitude: number | null;
};
type Candidate = { id: number; memberId: number; fullName: string; phone: string; membershipNumber: string };
type Invitation = { id: number; token: string; isRevoked: boolean; expiresAt: string; usesCount: number; maxUses: number };

export function Stations({
  org,
  refreshKey,
  refresh,
  isOfficer,
  initialStationId,
  onClearInitialStation,
}: Ctx & {
  initialStationId?: number | null;
  onClearInitialStation?: () => void;
}) {
  const [rows, setRows] = useState<Station[] | null>(null);
  const [invites, setInvites] = useState<Record<number, Invitation>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [edit, setEdit] = useState<Station | null>(null);
  const [form, setForm] = useState({ name: "", code: "", location: "", locationUrl: "", description: "", latitude: "", longitude: "" });
  const [officials, setOfficials] = useState({ chairpersonUserId: 0, secretaryUserId: 0, deputyUserId: 0 });
  const [candidates, setCandidates] = useState<Candidate[]>([]);

  // ── New: selected station for drill-down view ──
  const [selectedStationId, setSelectedStationId] = useState<number | null>(null);
  const [search, setSearch] = useState("");

  const load = () => {
    fetch(`/api/stations?orgId=${org.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setRows(Array.isArray(d) ? d : []);
        const map: Record<number, Invitation> = {};
        (Array.isArray(d) ? d : []).forEach((s: any) => {
          if (s.invitation) map[s.id] = s.invitation;
        });
        setInvites(map);
      })
      .catch(() => setRows([]));
  };
  useEffect(load, [org.id, refreshKey]);

  useEffect(() => {
    if (edit && isOfficer) {
      setCandidates([]);
      fetch(`/api/org/candidates?orgId=${org.id}&stationId=${edit.id}`)
        .then((r) => r.json())
        .then((d) => setCandidates(Array.isArray(d) ? d : []))
        .catch(() => setCandidates([]));
    }
  }, [edit?.id, org.id, isOfficer]);

  async function createStation() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/stations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: org.id,
          ...form,
          latitude: form.latitude ? Number(form.latitude) : null,
          longitude: form.longitude ? Number(form.longitude) : null,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Create failed");
      setCreateOpen(false);
      setForm({ name: "", code: "", location: "", locationUrl: "", description: "", latitude: "", longitude: "" });
      load();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (!edit) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/stations/${edit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: org.id,
          name: form.name,
          code: form.code,
          location: form.location,
          locationUrl: form.locationUrl || null,
          description: form.description,
          latitude: form.latitude ? Number(form.latitude) : null,
          longitude: form.longitude ? Number(form.longitude) : null,
          chairpersonUserId: officials.chairpersonUserId || null,
          secretaryUserId: officials.secretaryUserId || null,
          deputy_chairpersonUserId: officials.deputyUserId || null,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Save failed");
      setEdit(null);
      load();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function invite(stationId: number, action: "create" | "revoke") {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/stations/${stationId}/invitation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId: org.id, action }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Action failed");
      if (action === "create") setInvites((m) => ({ ...m, [stationId]: d as Invitation }));
      else setInvites((m) => ({ ...m, [stationId]: undefined as never }));
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  if (!rows) return <Spinner />;

  const sampleStation: Station = {
    id: 1,
    name: "Kimwi Stage",
    code: "GKA-KM1",
    location: "Githurai, Nairobi County",
    locationUrl: null,
    description: "Primary pickup point for Kimwi riders",
    isArchived: false,
    memberCount: 245,
    activeMemberCount: 220,
    pendingApplications: 15,
    chairperson: "John Mwangi",
    secretary: "Jane Wanjiku",
    deputy: "Mary Njeri",
    latitude: null,
    longitude: null,
  };

  const selectedStation = selectedStationId != null ? rows.find((r) => r.id === selectedStationId) ?? null : null;
  const activeStation =
    selectedStation ??
    (initialStationId ? rows.find((r) => r.id === initialStationId) ?? null : null) ??
    (rows.length === 1 ? rows[0] : (rows.length === 0 ? sampleStation : null));

  // ── Drill-down: show StationDetail instead of list ──
  if (activeStation) {
    return (
      <StationDetail
        station={activeStation}
        org={org}
        isOfficer={isOfficer}
        isChair={!isOfficer}
        onBack={() => {
          setSelectedStationId(null);
          onClearInitialStation?.();
        }}
      />
    );
  }

  return (
    <div className="w-full space-y-5">
      {/* ── Header: info text + search bar + New station button ── */}
      <div className="rh-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="text-[13px] text-[var(--ink-soft)] font-semibold flex-1 min-w-[240px]">
          Every station belongs to this association only. A station can have at most <b>one active chairperson</b> (enforced in the database).
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* Search input */}
          <div className="relative">
            <IconSearch className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              className="pl-9 pr-8 py-2 rounded-xl border border-slate-300 bg-white text-[13px] font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--org-primary,#1d4ed8)] focus:border-transparent shadow-xs w-[220px] sm:w-[260px] transition-all"
              placeholder="Search pickup station…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search pickup stations"
            />
            {search ? (
              <button
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <IconX className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
          {isOfficer ? (
            <button className="rh-btn rh-btn-primary shrink-0" onClick={() => { setCreateOpen(true); setError(""); }}>
              <IconPlus className="w-4 h-4" /> New station
            </button>
          ) : null}
        </div>
      </div>

      {/* Filtered station grid */}
      {(() => {
        const term = search.trim().toLowerCase();
        const filtered = term
          ? rows.filter(
              (s) =>
                s.name.toLowerCase().includes(term) ||
                s.code.toLowerCase().includes(term) ||
                (s.location ?? "").toLowerCase().includes(term)
            )
          : rows;

        if (filtered.length === 0) {
          return (
            <div className="rh-card">
              {term ? (
                <EmptyState
                  title={`No stations match "${search}"`}
                  body="Try a different station name, code, or location."
                />
              ) : (
                <EmptyState title="No stations yet" />
              )}
            </div>
          );
        }

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(340px,1fr))] gap-5">
            {filtered.map((s) => {
              const inv = invites[s.id];
              const active = inv && !inv.isRevoked && new Date(inv.expiresAt) > new Date();
              return (
              <div key={s.id} className="rh-card p-5 flex flex-col gap-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-lg flex items-center justify-center text-white" style={{ background: "var(--org-primary)" }}>
                      <IconStages className="w-5 h-5" />
                    </span>
                    <div>
                      <div className="font-display font-bold text-[15.5px]">{s.name}</div>
                      <div className="text-[11.5px] font-semibold text-[var(--ink-faint)]">
                        {s.code} · {s.location ?? "no location"} {s.isArchived ? "· archived" : ""}
                      </div>
                      {(s.latitude != null && s.longitude != null) || s.locationUrl ? (
                        <a
                          href={
                            s.latitude != null && s.longitude != null
                              ? googleMapsDirectionsUrl(s.latitude, s.longitude)
                              : s.locationUrl!
                          }
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--pine)] hover:underline mt-0.5"
                        >
                          📍 {s.latitude != null && s.longitude != null ? "Get Directions ↗" : "Open Map Link ↗"}
                        </a>
                      ) : null}
                    </div>
                  </div>
                  {isOfficer ? (
                    <button
                      className="rh-btn rh-btn-outline rh-btn-sm"
                      onClick={() => {
                        setEdit(s);
                        setForm({ name: s.name, code: s.code, location: s.location ?? "", locationUrl: s.locationUrl ?? "", description: s.description ?? "", latitude: s.latitude != null ? String(s.latitude) : "", longitude: s.longitude != null ? String(s.longitude) : "" });
                        setOfficials({
                          chairpersonUserId: s.chairpersonUserId ?? 0,
                          secretaryUserId: s.secretaryUserId ?? 0,
                          deputyUserId: s.deputyUserId ?? 0,
                        });
                        setError("");
                      }}
                    >
                      Manage
                    </button>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <MiniStat label="Members" value={s.memberCount} />
                  <MiniStat label="Active" value={s.activeMemberCount} />
                  <MiniStat label="Pending" value={s.pendingApplications} />
                </div>

                <div className="text-[12.5px] space-y-1">
                  <OfficialRow label="Chairperson" value={s.chairperson} />
                  <OfficialRow label="Secretary" value={s.secretary} />
                  <OfficialRow label="Deputy" value={s.deputy} />
                </div>

                <InviteBox
                  stationId={s.id}
                  stationCode={s.code}
                  stationName={s.name}
                  invite={inv}
                  active={!!active}
                  isOfficer={isOfficer}
                  busy={busy}
                  onAction={(a) => invite(s.id, a)}
                />

                {/* ── View Station button — opens StationDetail drill-down ── */}
                <button
                  className="rh-btn rh-btn-primary w-full justify-center font-bold"
                  onClick={() => setSelectedStationId(s.id)}
                >
                  <IconStages className="w-4 h-4" />
                  Open Station
                </button>
              </div>
              );
            })}
          </div>
        );
      })()}

      {error ? <ErrorNote msg={error} /> : null}

      {createOpen ? (
        <Modal title="New pickup station" onClose={() => setCreateOpen(false)}>
          <div className="space-y-3">
            <Field label="Station name">
              <input className="rh-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Kimwi Stage" />
            </Field>
            <Field label="Station code" hint="Unique within this association, e.g. GKA-NEW">
              <input className="rh-input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Location (text address)">
              <input className="rh-input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </Field>
            <LocationPickerFields
              latitude={form.latitude}
              longitude={form.longitude}
              locationUrl={form.locationUrl}
              previewLabel={form.name || "New Station"}
              onChange={(lat, lng) => setForm((prev) => ({ ...prev, latitude: lat, longitude: lng }))}
              onLocationUrlChange={(url) => setForm((prev) => ({ ...prev, locationUrl: url }))}
            />
            <Field label="Description">
              <textarea className="rh-input min-h-[60px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="flex gap-2 pt-1">
              <button className="rh-btn rh-btn-primary" disabled={busy || !form.name.trim() || !form.code.trim()} onClick={createStation}>
                Create station
              </button>
              <button className="rh-btn rh-btn-ghost" onClick={() => setCreateOpen(false)}>Cancel</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {edit ? (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 transition-opacity flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto"
          onClick={() => setEdit(null)}
        >
          <div
            aria-labelledby="station-modal-headline"
            aria-modal="true"
            className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200/80 flex flex-col max-h-[92vh] overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200"
            data-purpose="station-management-modal"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <header className="px-6 py-5 border-b border-slate-100 bg-white sticky top-0 z-20 flex-shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-xs font-semibold tracking-wide uppercase">
                    <span className="text-slate-400">{org.code || org.name}</span>
                    <span className="text-slate-300">•</span>
                    <span className="text-slate-500">Terminal Config</span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                        edit.isArchived
                          ? "bg-slate-100 text-slate-600 border-slate-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          edit.isArchived ? "bg-slate-400" : "bg-emerald-500 animate-pulse"
                        }`}
                      />
                      {edit.isArchived ? "Archived Stage" : "Operational Stage"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 truncate" id="station-modal-headline">
                      {form.name || edit.name}
                    </h1>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                      {form.code || edit.code}
                    </span>
                  </div>
                </div>
                <button
                  aria-label="Close modal"
                  className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg p-2 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500 shrink-0"
                  type="button"
                  onClick={() => setEdit(null)}
                >
                  <IconX className="w-5 h-5" />
                </button>
              </div>

              {/* Quick Info Micro-Bar */}
              <div className="mt-4 pt-3 border-t border-slate-100/80 flex items-center justify-between gap-2 flex-wrap text-xs text-slate-500">
                <div className="flex items-center gap-4 flex-wrap min-w-0">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Map className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{form.location || "No address set"}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{org.name}</span>
                  </span>
                </div>
                <span className="inline-flex items-center text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-medium border border-emerald-100 shrink-0">
                  {edit.activeMemberCount} Active Member{edit.activeMemberCount === 1 ? "" : "s"}
                </span>
              </div>
            </header>

            {/* Modal Scrollable Body */}
            <form
              id="station-edit-form"
              className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6"
              onSubmit={(e) => {
                e.preventDefault();
                saveEdit();
              }}
            >
              {/* SECTION: Basic Station Identity */}
              <section aria-labelledby="section-basic-info" className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5" htmlFor="station-name">
                      Station Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="station-name"
                      className="w-full rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 shadow-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 py-2.5 px-3 transition-colors"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="e.g. EXIT 5"
                      required
                      type="text"
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <label
                      className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                      htmlFor="station-code"
                    >
                      <span>Station Code</span>
                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                    </label>
                    <input
                      id="station-code"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 text-sm font-mono font-semibold text-slate-700 shadow-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 py-2.5 px-3"
                      value={form.code}
                      onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                      required
                      type="text"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5" htmlFor="station-address">
                    Location (Text Address)
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <input
                      id="station-address"
                      className="w-full pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 shadow-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 py-2.5 transition-colors"
                      value={form.location}
                      onChange={(e) => setForm({ ...form, location: e.target.value })}
                      placeholder="Landmark, highway exit, or street address"
                      type="text"
                    />
                  </div>
                </div>
              </section>

              {/* SECTION: Exact Geolocation & Interactive Map Preview */}
              <LocationPickerFields
                latitude={form.latitude}
                longitude={form.longitude}
                locationUrl={form.locationUrl}
                previewLabel={form.name || edit.name}
                onChange={(lat, lng) => setForm((prev) => ({ ...prev, latitude: lat, longitude: lng }))}
                onLocationUrlChange={(url) => setForm((prev) => ({ ...prev, locationUrl: url }))}
              />

              {/* SECTION: Description & Operational Notes */}
              <section aria-labelledby="section-description">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600"
                    htmlFor="station-description"
                    id="section-description"
                  >
                    Description &amp; Operational Notes
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono">{form.description.length}/300 chars</span>
                </div>
                <textarea
                  id="station-description"
                  className="w-full rounded-lg border border-slate-300 bg-white text-sm text-slate-800 shadow-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 p-3 leading-relaxed"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="State the role of this stage, operational guidelines, or passenger dispatch protocols..."
                />
              </section>

              {/* SECTION: Station Officials & Leadership Governance */}
              <section aria-labelledby="officials-heading" className="pt-2 border-t border-slate-200/80 space-y-4" data-purpose="station-governance">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5" id="officials-heading">
                      <Users className="w-4 h-4 text-emerald-700" />
                      Station Officials ({form.name || edit.name})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Per association rules, only registered members of <strong className="text-slate-700">{edit.name}</strong> can be appointed to leadership roles for this station.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    {candidates.length} registered member{candidates.length === 1 ? "" : "s"} at this stage
                  </span>
                </div>

                <div className="space-y-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/70">
                  {(
                    [
                      { key: "chairperson", label: "Chairperson", currentName: edit.chairperson, currentId: edit.chairpersonUserId, dotClass: "bg-emerald-600" },
                      { key: "secretary", label: "Secretary", currentName: edit.secretary, currentId: edit.secretaryUserId, dotClass: "bg-slate-400" },
                      { key: "deputy", label: "Deputy", currentName: edit.deputy, currentId: edit.deputyUserId, dotClass: "bg-slate-400" },
                    ] as const
                  ).map((role) => {
                    const fieldKey = `${role.key}UserId` as keyof typeof officials;
                    const currentVal = officials[fieldKey];
                    const hasFallback =
                      role.currentId &&
                      role.currentName &&
                      !candidates.some((c) => c.id === role.currentId);
                    return (
                      <div key={role.key} className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                        <label
                          className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                          htmlFor={`role-${role.key}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${role.dotClass}`} />
                          {role.label}
                        </label>
                        <div className="sm:col-span-2">
                          <select
                            id={`role-${role.key}`}
                            className="w-full text-xs rounded-lg border border-slate-300 bg-white py-2 px-3 text-slate-700 shadow-xs focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 font-medium disabled:bg-slate-100 disabled:text-slate-400"
                            disabled={candidates.length === 0 && !hasFallback}
                            value={currentVal}
                            onChange={(e) =>
                              setOfficials({ ...officials, [fieldKey]: Number(e.target.value) })
                            }
                          >
                            <option value={0}>
                              {candidates.length === 0 && !hasFallback ? "No registered members yet" : "Unassigned"}
                            </option>
                            {hasFallback ? (
                              <option value={role.currentId!}>{role.currentName} (Current)</option>
                            ) : null}
                            {candidates.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.fullName} — {c.membershipNumber} ({c.phone})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {candidates.length === 0 ? (
                  <div className="rounded-xl p-3.5 bg-amber-500/10 border border-amber-500/25 text-amber-900 text-xs space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <span>⚠️</span> No registered members at this station yet
                    </div>
                    <div className="text-[11.5px] text-amber-800">
                      Use the unique registration link <b>/join/{edit.code.toLowerCase()}</b> to register members to <b>{edit.name}</b> first. Once members are approved, they will appear here as available candidates.
                    </div>
                  </div>
                ) : null}

                <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-slate-100/80 px-3 py-2.5 rounded-lg border border-slate-200">
                  <Info className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <span>
                    <strong className="font-semibold text-slate-800">Governance Policy:</strong> A member can only serve as the active chairperson of one terminal stage at a given time.
                  </span>
                </div>
              </section>

              {error ? <ErrorNote msg={error} /> : null}
            </form>

            {/* Modal Footer */}
            <footer className="px-6 py-4 bg-slate-50 border-t border-slate-200/90 flex flex-col-reverse sm:flex-row items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Changes logged to {org.code || "association"} admin audit log</span>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 transition shadow-xs focus:outline-none focus:ring-2 focus:ring-slate-300"
                  type="button"
                  onClick={() => setEdit(null)}
                >
                  Cancel
                </button>
                <button
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm transition hover:shadow focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-1"
                  form="station-edit-form"
                  type="submit"
                  disabled={busy}
                >
                  <Check className="w-4 h-4 text-emerald-100" />
                  {busy ? "Saving…" : "Save changes"}
                </button>
              </div>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function InviteBox({
  stationId,
  stationCode,
  stationName,
  invite,
  active,
  isOfficer,
  busy,
  onAction,
}: {
  stationId: number;
  stationCode: string;
  stationName: string;
  invite?: { token: string };
  active: boolean;
  isOfficer: boolean;
  busy: boolean;
  onAction: (a: "create" | "revoke") => void;
}) {
  const [copied, setCopied] = useState(false);
  const shortSlug = stationCode.toLowerCase();
  const BASE_URL = "https://welfare-delta-nine.vercel.app";
  const url = `${BASE_URL}/join/${shortSlug}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy registration link:", url);
    }
  }

  return (
    <div className="mt-auto rounded-xl border border-[var(--line)] p-3.5 bg-[var(--paper)] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-[var(--ink-faint)] uppercase tracking-wider flex items-center gap-1.5">
            <span>🔗 Registration Link</span>
          </div>
          <div className="font-mono text-[13px] font-bold text-[var(--pine-deep)] flex items-center gap-1.5 mt-0.5">
            <span>/join/{shortSlug}</span>
            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700">
              {stationCode}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            className="rh-btn rh-btn-primary rh-btn-sm font-bold shadow-sm"
            onClick={copy}
            title={`Copy ${url} to share with riders`}
          >
            {copied ? (
              <>
                <IconCheck className="w-3.5 h-3.5" /> Copied!
              </>
            ) : (
              <>
                <IconLink className="w-3.5 h-3.5" /> Copy Link
              </>
            )}
          </button>
          <a
            className="rh-btn rh-btn-outline rh-btn-sm font-bold"
            href={`/join/${shortSlug}`}
            target="_blank"
            rel="noreferrer"
            title="Open registration page for this station"
          >
            Open ↗
          </a>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-[var(--line)] py-2" style={{ background: "#fff" }}>
      <div className="font-display font-bold text-[19px] leading-none">{value}</div>
      <div className="rh-label mt-1">{label}</div>
    </div>
  );
}

function OfficialRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between">
      <span className="text-[var(--ink-faint)] font-semibold">{label}</span>
      <span className={`font-bold ${value ? "" : "text-[#8a6400]"}`}>{value ?? "unassigned"}</span>
    </div>
  );
}
