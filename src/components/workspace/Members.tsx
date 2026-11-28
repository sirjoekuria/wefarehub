"use client";

import { useEffect, useMemo, useState } from "react";
import type { Ctx } from "./ctx";
import { Spinner, StatusPill, EmptyState, Modal, Field, ErrorNote, fmtDate, fmtDateTime, Avatar, PhoneLink, MailLink } from "@/components/rh-ui";
import { IconSearch, IconCard, IconTransfer, IconDownload, IconX, IconStages, IconPlus, IconLink, IconCheck, IconUsers } from "@/components/icons";
import { CsvImportModal } from "./CsvImportModal";

type Member = {
  id: number; firstName: string; middleName: string | null; surname: string; phone: string | null; altPhone: string | null;
  email: string | null; area: string | null; dob: string | null; gender: string | null;
  nationalId: string | null; photoUrl: string | null;
  idImageUrl: string | null; idType: string | null; idNumber: string | null; idName: string | null;
  idDob: string | null; idGender: string | null; idIssuedAt: string | null; idExpiryAt: string | null;
  bikeRegNo: string | null; bikeModel: string | null; bikeOwnership: string | null;
  membershipNumber: string | null; existingQrId: string | null; status: string; source: string;
  registrationDate: string | null; approvedAt: string | null; stationId: number; stationName: string;
  customValues: Record<string, string>; transferCount: number;
};
type Transfer = {
  id: number; memberId: number; memberName: string; membershipNumber: string | null;
  fromStation: string; toStation: string; reason: string; status: string; decidedAt: string | null; createdAt: string;
};

export function Members({ org, isChair, isOfficer, stationFilter, setStationFilter, refreshKey, refresh, chairStationName }: Ctx) {
  const [rows, setRows] = useState<Member[] | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [open, setOpen] = useState<Member | null>(null);
  const [expandedPhoto, setExpandedPhoto] = useState<{ src: string; title: string; subtitle?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"" | "edit" | "suspend" | "reactivate" | "status" | "transfer" | "delete">("");
  const [newStatus, setNewStatus] = useState("active");
  const [actionReason, setActionReason] = useState("");
  const [editForm, setEditForm] = useState({
    firstName: "",
    middleName: "",
    surname: "",
    phone: "",
    altPhone: "",
    email: "",
    area: "",
    dob: "",
    gender: "",
    nationalId: "",
    photoUrl: "",
    idImageUrl: "",
    idType: "",
    idNumber: "",
    bikeRegNo: "",
    bikeModel: "",
    bikeOwnership: "",
    existingQrId: "",
  });
  const [toStation, setToStation] = useState<number>(0);
  const [transferReason, setTransferReason] = useState("");
  const [stations, setStations] = useState<{ id: number; name: string; code: string; isArchived: boolean; memberCount: number }[]>([]);
  const [stationQuery, setStationQuery] = useState("");
  const [stationOpen, setStationOpen] = useState(false);
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState<number>(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const filterKey = `${org.id}|${q}|${status}|${stationFilter}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (next: number | ((p: number) => number)) =>
    setPageState((prev) => {
      const cur = prev.key === filterKey ? prev.page : 1;
      return { key: filterKey, page: typeof next === "function" ? next(cur) : next };
    });
  const pageSize = 8;

  const load = () => {
    const qs = new URLSearchParams({ orgId: String(org.id) });
    if (q.trim()) qs.set("q", q.trim());
    if (status !== "all") qs.set("status", status);
    if (!isChair && stationFilter !== "all") qs.set("stationId", String(stationFilter));
    fetch(`/api/members?${qs}`, { cache: "no-store" }).then((r) => r.json()).then((d) => setRows(Array.isArray(d) ? d : [])).catch(() => setRows([]));
    if (!isChair)
      fetch(`/api/transfers?orgId=${org.id}`, { cache: "no-store" }).then((r) => r.json()).then((d) => setTransfers(Array.isArray(d) ? d : [])).catch(() => {});
  };
  useEffect(load, [org.id, q, status, stationFilter, refreshKey]);
  useEffect(() => {
    if (isChair) return;
    fetch(`/api/stations?orgId=${org.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setStations(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [org.id, isChair]);

  const stationMatches = useMemo(
    () =>
      stations
        .filter((s) => !s.isArchived)
        .filter(
          (s) =>
            s.name.toLowerCase().includes(stationQuery.toLowerCase()) ||
            s.code.toLowerCase().includes(stationQuery.toLowerCase()),
        ),
    [stations, stationQuery],
  );
  const activeStation = stationFilter === "all" ? null : stations.find((s) => s.id === stationFilter) ?? null;

  const filtered = useMemo(() => {
    const list = [...(rows ?? [])];
    list.sort((a, b) => {
      const nameA = `${a.firstName} ${a.middleName ?? ""} ${a.surname}`.replace(/\s+/g, " ").trim();
      const nameB = `${b.firstName} ${b.middleName ?? ""} ${b.surname}`.replace(/\s+/g, " ").trim();
      return nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
    });
    return list;
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filtered, currentPage],
  );

  function startEdit(m: Member) {
    setEditForm({
      firstName: m.firstName ?? "",
      middleName: m.middleName ?? "",
      surname: m.surname ?? "",
      phone: m.phone ?? "",
      altPhone: m.altPhone ?? "",
      email: m.email ?? "",
      area: m.area ?? "",
      dob: m.dob ?? "",
      gender: m.gender ?? "",
      nationalId: m.nationalId ?? "",
      photoUrl: m.photoUrl ?? "",
      idImageUrl: m.idImageUrl ?? "",
      idType: m.idType ?? "",
      idNumber: m.idNumber ?? "",
      bikeRegNo: m.bikeRegNo ?? "",
      bikeModel: m.bikeModel ?? "",
      bikeOwnership: m.bikeOwnership ?? "",
      existingQrId: m.existingQrId ?? "",
    });
    setError("");
    setMode("edit");
  }

  async function onEditImage(field: "photoUrl" | "idImageUrl", e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file (JPG, PNG, or WEBP).");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError("Image is too large — maximum 3MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setEditForm((f) => ({ ...f, [field]: String(reader.result) }));
    reader.onerror = () => setError("Could not read that image file.");
    reader.readAsDataURL(file);
  }

  async function saveEdit() {
    if (!open) return;
    if (!editForm.firstName.trim() || !editForm.surname.trim()) {
      setError("First name and surname are required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {
        orgId: org.id,
        firstName: editForm.firstName,
        middleName: editForm.middleName,
        surname: editForm.surname,
        phone: editForm.phone,
        altPhone: editForm.altPhone,
        email: editForm.email,
        area: editForm.area,
        dob: editForm.dob,
        gender: editForm.gender,
        nationalId: editForm.nationalId,
        photoUrl: editForm.photoUrl,
        bikeRegNo: editForm.bikeRegNo,
        bikeModel: editForm.bikeModel,
        bikeOwnership: editForm.bikeOwnership,
        existingQrId: editForm.existingQrId,
      };
      // Only allow uploading missing ID documents — never overwrite an existing ID image
      if (!open.idImageUrl && editForm.idImageUrl) {
        payload.idImageUrl = editForm.idImageUrl;
        if (editForm.idType) payload.idType = editForm.idType;
        if (editForm.idNumber) payload.idNumber = editForm.idNumber;
      }
      const res = await fetch(`/api/members/${open.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Update failed");
      if (d?.member) {
        const updatedMember: Member = {
          ...open,
          ...d.member,
          customValues: open.customValues,
          transferCount: open.transferCount,
        };
        setOpen(updatedMember);
        setRows((prev) => (prev ? prev.map((r) => (r.id === updatedMember.id ? updatedMember : r)) : prev));
      } else {
        setOpen(null);
      }
      setMode("");
      load();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveStatus(targetStatus?: string, reason?: string) {
    if (!open) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/members/${open.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: org.id,
          status: targetStatus ?? newStatus,
          ...(reason?.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Update failed");
      setOpen(null);
      setMode("");
      setActionReason("");
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function deleteMember() {
    if (!open) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/members/${open.id}?orgId=${org.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: org.id,
          ...(actionReason.trim() ? { reason: actionReason.trim() } : {}),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Delete failed");
      setOpen(null);
      setMode("");
      setActionReason("");
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  async function requestTransfer() {
    if (!open) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/members/${open.id}/transfers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId: org.id, toStationId: toStation, reason: transferReason }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Transfer request failed");
      setMode("");
      setOpen(null);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transfer request failed");
    } finally {
      setBusy(false);
    }
  }

  const memberTransfers = transfers.filter((t) => open && t.memberId === open.id);

  return (
    <div className="w-full space-y-5">

      {/* ── Page Header ── */}
      <div className="rh-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-extrabold text-[20px] text-slate-900 leading-tight flex items-center gap-2">
            <IconUsers className="w-5 h-5 text-[var(--pine)]" />
            {isChair
              ? `${chairStationName ?? "My Station"} Members`
              : activeStation
              ? `${activeStation.name} — Members`
              : "All Association Members"}
          </h2>
          <p className="text-[12.5px] font-semibold text-slate-500 mt-0.5">
            {rows == null
              ? "Loading…"
              : `${filtered.length} member${filtered.length === 1 ? "" : "s"} ${
                  status !== "all" ? `· status: ${status}` : ""
                }${q.trim() ? ` · matching "${q}"` : ""}`}
          </p>
        </div>
        {/* Station breakdown pills (only when showing all, officer only) */}
        {!isChair && stationFilter === "all" && stations.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {stations.map((s) => (
              <button
                key={s.id}
                onClick={() => setStationFilter(s.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--pine-soft)] text-[var(--pine-deep)] hover:bg-[var(--pine)] hover:text-white transition-colors"
              >
                {s.name}
                <span className="ml-0.5 opacity-70">{s.memberCount}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {!isChair ? (
          <div className="relative w-full sm:w-72">
            <IconStages className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
            <input
              className="rh-input !pl-9"
              placeholder="Search pickup station…"
              value={stationQuery}
              onChange={(e) => {
                setStationQuery(e.target.value);
                setStationOpen(true);
              }}
              onFocus={() => setStationOpen(true)}
              onBlur={() => setTimeout(() => setStationOpen(false), 150)}
            />
            {stationOpen && stationMatches.length > 0 ? (
              <div className="absolute z-30 top-full mt-1 w-full rh-card shadow-lg max-h-64 overflow-y-auto">
                {stationMatches.map((s) => (
                  <button
                    key={s.id}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--paper)] flex items-center justify-between gap-3"
                    onClick={() => {
                      setStationFilter(s.id);
                      setStationQuery("");
                      setStationOpen(false);
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block font-bold text-[13px] truncate">{s.name}</span>
                      <span className="block text-[11px] text-[var(--ink-faint)] font-semibold">{s.code}</span>
                    </span>
                    <span className="text-[11.5px] font-bold text-[var(--ink-soft)] shrink-0">{s.memberCount} members</span>
                  </button>
                ))}
              </div>
            ) : stationOpen && stationQuery.trim() ? (
              <div className="absolute z-30 top-full mt-1 w-full rh-card shadow-lg px-3.5 py-3 text-[12.5px] text-[var(--ink-faint)] font-semibold">
                No stations match “{stationQuery}”.
              </div>
            ) : null}
          </div>
        ) : null}

        {activeStation ? (
          <span className="rh-pill" style={{ background: "var(--pine-soft)", color: "var(--pine-deep)" }}>
            <span className="dot" /> {activeStation.name}
            <button
              className="ml-0.5 hover:opacity-70"
              onClick={() => setStationFilter("all")}
              aria-label="Clear station filter"
            >
              <IconX className="w-3 h-3" />
            </button>
          </span>
        ) : null}

        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <a
            className="rh-btn rh-btn-outline"
            href={`/api/reports/members?orgId=${org.id}${!isChair && stationFilter !== "all" ? `&stationId=${stationFilter}` : ""}`}
            download
          >
            <IconDownload className="w-4 h-4" /> CSV register
          </a>
          {!isChair ? (
            <button
              type="button"
              className="rh-btn rh-btn-outline"
              onClick={() => setCsvImportOpen(true)}
            >
              Upload CSV
            </button>
          ) : null}
          <button
            className="rh-btn rh-btn-primary flex items-center gap-1.5 font-bold shadow-sm"
            onClick={() => {
              const initialSt = stations[0]?.id ?? (typeof stationFilter === "number" ? stationFilter : 0);
              setSelectedStationId(initialSt);
              setRegisterModalOpen(true);
            }}
          >
            <IconPlus className="w-4 h-4" />
            <span>Register New Member</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5 items-center justify-between">
        <div className="flex flex-wrap gap-2 items-center flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <IconSearch className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
            <input
              className="rh-input !w-full !pl-9"
              placeholder="Search member name, number, phone…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="rh-input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            {["all", "active", "pending", "suspended", "inactive", "transferred", "deceased", "archived"].map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "All statuses" : s}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3 text-[12px] font-bold text-[var(--ink-faint)]">
          {activeStation ? <span>Showing {activeStation.name} members</span> : null}
          {rows ? <span>{filtered.length} shown</span> : null}
        </div>
      </div>

      {!rows ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <div className="rh-card">
          <EmptyState title="No members match" body="Try a different search or filter — or approve an application to add a member." />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rh-card overflow-x-auto">
            <table className="rh-table min-w-[640px]">
              <thead>
                <tr>
                  <th>Member</th>
                  {!isChair ? <th>Station</th> : null}
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Registered</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {paginated.map((m) => (
                <tr key={m.id} className="cursor-pointer" onClick={() => { setOpen(m); setMode(""); setError(""); }}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={`${m.firstName} ${m.surname}`} />
                      <div>
                        <button
                          className="font-bold text-left hover:underline"
                          style={{ color: "var(--org-primary)" }}
                          title="Open member details"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(m);
                            setMode("");
                            setError("");
                          }}
                        >
                          {m.firstName} {m.middleName ? `${m.middleName} ` : ""}{m.surname}
                        </button>
                        <div className="font-mono text-[11.5px] text-[var(--ink-faint)]">{m.membershipNumber ?? "no number yet"}</div>
                      </div>
                    </div>
                  </td>
                  {!isChair ? <td className="text-[var(--ink-soft)]">{m.stationName}</td> : null}
                  <td className="font-mono text-[12px]"><PhoneLink phone={m.phone} /></td>
                  <td><StatusPill status={m.status} /></td>
                  <td className="text-[var(--ink-soft)] text-[12.5px]">{fmtDate(m.registrationDate)}</td>
                  <td className="text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {isOfficer ? (
                        <button
                          className="rh-btn rh-btn-outline rh-btn-sm"
                          title="Edit or manage member"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(m);
                            startEdit(m);
                          }}
                        >
                          Edit
                        </button>
                      ) : null}
                      <button
                        className="rh-btn rh-btn-ghost rh-btn-sm"
                        title="Membership card"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(m);
                          setMode("");
                          setError("");
                        }}
                      >
                        <IconCard className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {filtered.length > pageSize ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--ink-soft)] px-1">
              <span>
                Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} members
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="rh-btn rh-btn-outline rh-btn-sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="px-2 font-bold text-[var(--ink)]">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  className="rh-btn rh-btn-outline rh-btn-sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {open ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
          onClick={() => {
            setOpen(null);
            setMode("");
          }}
        >
          <div
            className="relative w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col max-h-[94vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <header className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white sticky top-0 z-30">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-teal-50 border border-teal-200/80 text-teal-700 shadow-sm font-bold text-sm shrink-0">
                  {`${open.firstName?.[0] ?? ""}${open.surname?.[0] ?? ""}`.toUpperCase() || "MB"}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg font-bold text-slate-900 tracking-tight">Member Profile</h1>
                    <span className="text-slate-300 font-light">•</span>
                    <span className="text-sm font-semibold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200 truncate max-w-[200px]">
                      {open.firstName} {open.surname}
                    </span>
                    <StatusPill status={open.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {org.name} • Member ID:{" "}
                    <span className="font-mono text-slate-700 font-semibold">{open.membershipNumber ?? "—"}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => {
                  setOpen(null);
                  setMode("");
                }}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition duration-150 shrink-0"
              >
                <IconX className="w-5 h-5" />
              </button>
            </header>

            {/* Modal Scrollable Body */}
            <main className="overflow-y-auto flex-1 p-5 sm:p-6 space-y-6 bg-slate-50/50">
              {/* Hero Overview Section */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Left: Member Metadata Card */}
                <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/70 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3 pb-5 border-b border-slate-100">
                      <div className="flex items-center space-x-4 min-w-0">
                        <div className="relative shrink-0">
                          {open.photoUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPhoto({
                                  src: open.photoUrl!,
                                  title: `${open.firstName} ${open.middleName ? `${open.middleName} ` : ""}${open.surname}`,
                                  subtitle: open.membershipNumber ?? undefined,
                                })
                              }
                              title="Click to enlarge photo"
                              className="group relative block rounded-2xl overflow-hidden border-2 border-white shadow-md cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={open.photoUrl} alt={open.firstName} className="w-16 h-16 object-cover" />
                              <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/25 transition-colors flex items-center justify-center">
                                <span className="opacity-0 group-hover:opacity-100 text-[9px] font-bold text-white bg-slate-900/70 px-1.5 py-0.5 rounded">
                                  View
                                </span>
                              </span>
                            </button>
                          ) : (
                            <Avatar name={`${open.firstName} ${open.surname}`} size={64} photoUrl={null} />
                          )}
                          <div className="absolute -bottom-1 -right-1 bg-white p-0.5 rounded-full shadow">
                            <span
                              className={`block w-3.5 h-3.5 border-2 border-white rounded-full ${
                                open.status === "active" ? "bg-emerald-500" : "bg-amber-500"
                              }`}
                            />
                          </div>
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-xl font-bold text-slate-900 truncate">
                            {open.firstName} {open.middleName ? `${open.middleName} ` : ""}
                            {open.surname}
                          </h2>
                          <p className="text-sm font-medium text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span>{open.stationName}</span>
                            <span className="text-slate-300">•</span>
                            <span className="text-teal-700 font-semibold font-mono">{open.membershipNumber ?? "—"}</span>
                          </p>
                        </div>
                      </div>
                      <StatusPill status={open.status} />
                    </div>

                    {/* Key Metadata Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-5">
                      <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-100">
                        <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider block">Station</span>
                        <span className="text-sm font-bold text-slate-800 mt-0.5 block truncate">{open.stationName}</span>
                      </div>
                      <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-100">
                        <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider block">Registered</span>
                        <span className="text-sm font-bold text-slate-800 mt-0.5 block">{fmtDate(open.registrationDate)}</span>
                      </div>
                      <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-100">
                        <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider block">Source</span>
                        <span className="text-sm font-bold text-slate-800 mt-0.5 block capitalize">{open.source}</span>
                      </div>
                      <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-100">
                        <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider block">Bike Plate</span>
                        <span className="text-sm font-bold text-slate-800 mt-0.5 block font-mono">{open.bikeRegNo ?? "—"}</span>
                      </div>
                    </div>

                    {/* Detailed Specs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-5 mt-5 border-t border-slate-100 text-xs">
                      <div className="flex justify-between py-1 border-b border-dashed border-slate-100 gap-2">
                        <span className="text-slate-500">Phone Number</span>
                        <span className="font-semibold text-slate-800 font-mono">
                          {open.phone ? <PhoneLink phone={open.phone} /> : <span className="text-slate-400 italic font-sans font-normal">Not provided</span>}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-dashed border-slate-100 gap-2">
                        <span className="text-slate-500">Alt Phone</span>
                        <span className="font-semibold text-slate-800 font-mono">
                          {open.altPhone ? <PhoneLink phone={open.altPhone} /> : <span className="text-slate-400 italic font-sans font-normal">Not provided</span>}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-dashed border-slate-100 gap-2">
                        <span className="text-slate-500">Residential Area</span>
                        <span className="font-semibold text-slate-800">
                          {open.area ?? <span className="text-slate-400 italic font-normal">Not set</span>}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-dashed border-slate-100 gap-2">
                        <span className="text-slate-500">Assigned Bike</span>
                        <span className="font-semibold text-slate-800">
                          {open.bikeModel || open.bikeOwnership
                            ? [open.bikeModel, open.bikeOwnership].filter(Boolean).join(" · ")
                            : <span className="text-slate-400 italic font-normal">Not set</span>}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-dashed border-slate-100 gap-2">
                        <span className="text-slate-500">National ID</span>
                        <span className="font-semibold text-slate-800 font-mono">
                          {open.nationalId ?? <span className="text-slate-400 italic font-sans font-normal">Not set</span>}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-dashed border-slate-100 gap-2">
                        <span className="text-slate-500">Date of Birth</span>
                        <span className="font-semibold text-slate-800">
                          {open.dob ?? <span className="text-slate-400 italic font-normal">Not registered</span>}
                        </span>
                      </div>
                    </div>

                    {open.photoUrl || open.idImageUrl ? (
                      <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Documents:</span>
                        {open.photoUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPhoto({
                                src: open.photoUrl!,
                                title: `${open.firstName} ${open.surname} · Passport Photo`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={open.photoUrl} alt="Passport" className="w-7 h-7 rounded object-cover border border-slate-200" />
                            View Passport Photo ↗
                          </button>
                        ) : null}
                        {open.idImageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPhoto({
                                src: open.idImageUrl!,
                                title: `${open.firstName} ${open.surname} · ID Document`,
                                subtitle: open.idNumber ? `${open.idType?.replace(/_/g, " ") ?? "ID"} · ${open.idNumber}` : undefined,
                              })
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={open.idImageUrl} alt="ID Document" className="w-10 h-7 rounded object-cover border border-slate-200" />
                            View ID Document ↗
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {Object.keys(open.customValues).length > 0 ? (
                      <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        {Object.entries(open.customValues).map(([k, v]) => (
                          <div key={k} className="flex justify-between py-1 border-b border-dashed border-slate-100">
                            <span className="text-slate-500">{k}</span>
                            <span className="font-semibold text-slate-800">{v}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {memberTransfers.length > 0 ? (
                      <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Transfer history</div>
                        {memberTransfers.map((t) => (
                          <div key={t.id} className="text-xs flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">
                              {t.fromStation} → {t.toStation}
                            </span>
                            <span className="flex items-center gap-2">
                              <StatusPill status={t.status} />
                              <span className="text-slate-400">{fmtDateTime(t.createdAt)}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Right: Digital Membership Card Preview */}
                <div className="lg:col-span-5 flex flex-col justify-between bg-gradient-to-b from-white to-slate-50/90 p-5 sm:p-6 rounded-2xl border border-slate-200/70 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center space-x-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">Digital Membership Card</h3>
                    </div>
                    <a
                      href={`/card/${open.id}?orgId=${org.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200/80 rounded-lg shadow-sm transition"
                    >
                      <IconCard className="w-3.5 h-3.5 text-teal-700" />
                      View / Print ID Card
                    </a>
                  </div>
                  <CardPreview
                    member={open}
                    orgCode={org.code}
                    orgName={org.name}
                    motto={org.motto}
                    primary={org.primaryColor}
                    secondary={org.secondaryColor}
                    accent={org.accentColor}
                  />
                  <p className="text-[11px] text-slate-400 text-center mt-3">
                    Present this verifiable card for patrol checkpoint validations &amp; terminal entrance.
                  </p>
                </div>
              </section>

              {/* Officer Actions & Edit Form */}
              {isOfficer ? (
                mode === "edit" ? (
                  <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">Edit Member Details</h3>
                        <p className="text-xs text-slate-500">
                          Update personal info, verification documents, and assigned fleet credentials.
                        </p>
                      </div>
                      <span className="text-xs text-slate-400 font-medium italic">* Indicates required fields</span>
                    </div>

                    <div className="p-6 space-y-8">
                      {/* 1. Documents & Photo Verification */}
                      <div className="space-y-4">
                        <div className="flex items-center space-x-2 border-b border-slate-100 pb-2">
                          <span className="w-6 h-6 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-xs">
                            1
                          </span>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Documents &amp; Photo Verification
                          </h4>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {/* Passport Photo Uploader */}
                          <div className="flex flex-col space-y-2">
                            <div className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                              <span>Passport Photo</span>
                              <span className="text-[11px] text-slate-400 font-normal">PNG, JPG, WEBP up to 3MB</span>
                            </div>
                            <div className="border-2 border-dashed border-slate-200 hover:border-teal-400 rounded-xl p-4 bg-slate-50/50 hover:bg-teal-50/30 transition duration-150 flex items-center space-x-4">
                              {editForm.photoUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedPhoto({
                                      src: editForm.photoUrl,
                                      title: `${editForm.firstName} ${editForm.surname} · Passport Photo`,
                                    })
                                  }
                                  className="shrink-0 rounded-xl overflow-hidden border border-slate-200 cursor-zoom-in"
                                  title="Click to enlarge"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={editForm.photoUrl} alt="Passport" className="w-16 h-16 object-cover" />
                                </button>
                              ) : (
                                <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-400 shrink-0">
                                  <span className="text-[10px] font-semibold">None</span>
                                </div>
                              )}
                              <div className="flex-1 space-y-1.5">
                                <div className="flex flex-wrap gap-2">
                                  <label className="text-xs font-semibold px-3 py-1.5 bg-white border border-slate-200 hover:border-teal-400 text-slate-700 rounded-lg shadow-sm transition hover:text-teal-700 cursor-pointer">
                                    {editForm.photoUrl ? "Replace photo" : "Upload photo"}
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp"
                                      className="hidden"
                                      onChange={(e) => onEditImage("photoUrl", e)}
                                    />
                                  </label>
                                  {editForm.photoUrl ? (
                                    <button
                                      type="button"
                                      onClick={() => setEditForm({ ...editForm, photoUrl: "" })}
                                      className="text-xs font-semibold px-2.5 py-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                                    >
                                      Remove
                                    </button>
                                  ) : null}
                                </div>
                                <p className="text-[11px] text-slate-400">
                                  Recommended front-facing portrait with plain background.
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* ID Card / Driving Licence Uploader */}
                          <div className="flex flex-col space-y-2">
                            <div className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                              <span>ID Card / Driving Licence</span>
                              {open.idImageUrl ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">
                                  Locked
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                                  Missing
                                </span>
                              )}
                            </div>

                            {open.idImageUrl ? (
                              <div className="border-2 border-slate-200 rounded-xl p-4 bg-slate-50/70 flex items-center gap-3.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedPhoto({
                                      src: open.idImageUrl!,
                                      title: `${open.firstName} ${open.surname} · ID Document`,
                                    })
                                  }
                                  className="shrink-0 rounded-lg overflow-hidden border border-slate-200 cursor-zoom-in"
                                  title="Click to enlarge ID"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={open.idImageUrl} alt="ID" className="w-16 h-12 object-cover" />
                                </button>
                                <span className="text-xs text-slate-500 leading-snug">
                                  ID document is locked and cannot be changed once uploaded.
                                </span>
                              </div>
                            ) : (
                              <div className="border-2 border-dashed border-amber-200/80 hover:border-amber-400 rounded-xl p-4 bg-amber-50/20 hover:bg-amber-50/40 transition duration-150 space-y-3">
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center space-x-3">
                                    {editForm.idImageUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={editForm.idImageUrl}
                                        alt="ID preview"
                                        className="w-14 h-10 rounded-lg object-cover border border-amber-200 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 font-bold text-xs">
                                        ID
                                      </div>
                                    )}
                                    <div>
                                      <span className="text-xs font-semibold text-slate-800 block">
                                        Government Issued Document
                                      </span>
                                      <span className="text-[11px] text-slate-500">Upload clear ID scan</span>
                                    </div>
                                  </div>
                                  <label className="text-xs font-semibold px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg shadow-sm transition cursor-pointer shrink-0">
                                    {editForm.idImageUrl ? "Choose another" : "Upload ID"}
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp"
                                      className="hidden"
                                      onChange={(e) => onEditImage("idImageUrl", e)}
                                    />
                                  </label>
                                </div>

                                {editForm.idImageUrl ? (
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      className="rh-input text-xs"
                                      value={editForm.idType}
                                      onChange={(e) => setEditForm({ ...editForm, idType: e.target.value })}
                                    >
                                      <option value="">ID type…</option>
                                      <option value="national_id">National ID</option>
                                      <option value="driving_licence">Driving Licence</option>
                                      <option value="passport">Passport</option>
                                    </select>
                                    <input
                                      className="rh-input text-xs font-mono"
                                      placeholder="ID / DL number"
                                      value={editForm.idNumber}
                                      onChange={(e) => setEditForm({ ...editForm, idNumber: e.target.value })}
                                    />
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 2. Personal Information */}
                      <div className="space-y-4">
                        <div className="flex items-center space-x-2 border-b border-slate-100 pb-2">
                          <span className="w-6 h-6 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-xs">
                            2
                          </span>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Personal Information</h4>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                          <Field label="First Name *">
                            <input
                              className="rh-input text-sm rounded-xl"
                              value={editForm.firstName}
                              onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                            />
                          </Field>
                          <Field label="Middle Name">
                            <input
                              className="rh-input text-sm rounded-xl"
                              placeholder="e.g. Mwangi"
                              value={editForm.middleName}
                              onChange={(e) => setEditForm({ ...editForm, middleName: e.target.value })}
                            />
                          </Field>
                          <Field label="Surname *">
                            <input
                              className="rh-input text-sm rounded-xl"
                              value={editForm.surname}
                              onChange={(e) => setEditForm({ ...editForm, surname: e.target.value })}
                            />
                          </Field>
                          <Field label="Date of Birth">
                            <input
                              className="rh-input text-sm rounded-xl"
                              type="date"
                              value={editForm.dob}
                              onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })}
                            />
                          </Field>
                          <Field label="Gender">
                            <select
                              className="rh-input text-sm rounded-xl"
                              value={editForm.gender}
                              onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
                            >
                              <option value="">Select gender…</option>
                              <option value="Male">Male</option>
                              <option value="Female">Female</option>
                            </select>
                          </Field>
                          <Field label="National ID Number">
                            <input
                              className="rh-input text-sm font-mono rounded-xl"
                              value={editForm.nationalId}
                              onChange={(e) => setEditForm({ ...editForm, nationalId: e.target.value })}
                            />
                          </Field>
                        </div>
                      </div>

                      {/* 3. Contact & Location Details */}
                      <div className="space-y-4">
                        <div className="flex items-center space-x-2 border-b border-slate-100 pb-2">
                          <span className="w-6 h-6 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-xs">
                            3
                          </span>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Contact &amp; Location Details
                          </h4>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                          <Field label="Primary Phone">
                            <input
                              className="rh-input text-sm font-mono rounded-xl"
                              type="tel"
                              value={editForm.phone}
                              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                            />
                          </Field>
                          <Field label="Alt Phone">
                            <input
                              className="rh-input text-sm font-mono rounded-xl"
                              type="tel"
                              placeholder="e.g. 254712345678"
                              value={editForm.altPhone}
                              onChange={(e) => setEditForm({ ...editForm, altPhone: e.target.value })}
                            />
                          </Field>
                          <Field label="Email Address">
                            <input
                              className="rh-input text-sm rounded-xl"
                              type="email"
                              placeholder="rider@example.com"
                              value={editForm.email}
                              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                            />
                          </Field>
                          <Field label="Area / Residential Estate">
                            <input
                              className="rh-input text-sm rounded-xl"
                              placeholder="e.g. Ruiru, Block 4"
                              value={editForm.area}
                              onChange={(e) => setEditForm({ ...editForm, area: e.target.value })}
                            />
                          </Field>
                        </div>
                      </div>

                      {/* 4. Vehicle & Fleet Assignment */}
                      <div className="space-y-4">
                        <div className="flex items-center space-x-2 border-b border-slate-100 pb-2">
                          <span className="w-6 h-6 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-xs">
                            4
                          </span>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Vehicle &amp; Fleet Assignment
                          </h4>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                          <Field label="Bike Reg No.">
                            <input
                              className="rh-input text-sm font-mono font-semibold uppercase rounded-xl"
                              value={editForm.bikeRegNo}
                              onChange={(e) => setEditForm({ ...editForm, bikeRegNo: e.target.value })}
                            />
                          </Field>
                          <Field label="Bike Model">
                            <input
                              className="rh-input text-sm rounded-xl"
                              value={editForm.bikeModel}
                              onChange={(e) => setEditForm({ ...editForm, bikeModel: e.target.value })}
                            />
                          </Field>
                          <Field label="Bike Ownership">
                            <select
                              className="rh-input text-sm rounded-xl"
                              value={editForm.bikeOwnership}
                              onChange={(e) => setEditForm({ ...editForm, bikeOwnership: e.target.value })}
                            >
                              <option value="">Select ownership…</option>
                              <option value="Owned">Owned</option>
                              <option value="Hired">Hired</option>
                              <option value="Financed">Financed</option>
                            </select>
                          </Field>
                          <Field label="Existing QR / Card ID">
                            <input
                              className="rh-input text-sm font-mono rounded-xl"
                              placeholder="Scan or enter card ID"
                              value={editForm.existingQrId}
                              onChange={(e) => setEditForm({ ...editForm, existingQrId: e.target.value })}
                            />
                          </Field>
                        </div>
                      </div>

                      {error ? <ErrorNote msg={error} /> : null}
                    </div>
                  </section>
                ) : (
                  <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
                    {mode === "" ? (
                      <div className="flex flex-wrap gap-2">
                        <button className="rh-btn rh-btn-primary rh-btn-sm" onClick={() => startEdit(open)}>
                          Edit details
                        </button>
                        {open.status === "suspended" ? (
                          <button
                            className="rh-btn rh-btn-outline rh-btn-sm !border-emerald-300 !text-emerald-700 hover:!bg-emerald-50"
                            onClick={() => {
                              setActionReason("");
                              setError("");
                              setMode("reactivate");
                            }}
                          >
                            Reactivate
                          </button>
                        ) : (
                          <button
                            className="rh-btn rh-btn-outline rh-btn-sm !border-amber-300 !text-amber-800 hover:!bg-amber-50"
                            onClick={() => {
                              setActionReason("");
                              setError("");
                              setMode("suspend");
                            }}
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          className="rh-btn rh-btn-outline rh-btn-sm"
                          onClick={() => {
                            setMode("status");
                            setNewStatus(open.status);
                            setActionReason("");
                            setError("");
                          }}
                        >
                          Change status
                        </button>
                        <button
                          className="rh-btn rh-btn-outline rh-btn-sm"
                          onClick={() => {
                            setMode("transfer");
                            setToStation(stations.find((s) => !s.isArchived)?.id ?? 0);
                            setTransferReason("");
                            setError("");
                          }}
                        >
                          <IconTransfer className="w-4 h-4" /> Request transfer
                        </button>
                        <button
                          className="rh-btn rh-btn-outline rh-btn-sm !border-red-300 !text-red-700 hover:!bg-red-50 ml-auto"
                          onClick={() => {
                            setActionReason("");
                            setError("");
                            setMode("delete");
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    ) : mode === "suspend" || mode === "reactivate" ? (
                      <div className="space-y-2.5">
                        <div
                          className={`rounded-xl p-3 text-[12.5px] font-semibold border ${
                            mode === "suspend"
                              ? "bg-amber-50 border-amber-200 text-amber-900"
                              : "bg-emerald-50 border-emerald-200 text-emerald-900"
                          }`}
                        >
                          {mode === "suspend"
                            ? `Suspend ${open.firstName} ${open.surname}? Their digital card will show as suspended, and this action will be recorded in the audit log.`
                            : `Reactivate ${open.firstName} ${open.surname}? Their membership will return to active status, and this action will be recorded in the audit log.`}
                        </div>
                        <Field label="Reason (optional, saved to audit log)">
                          <input
                            className="rh-input"
                            value={actionReason}
                            onChange={(e) => setActionReason(e.target.value)}
                            placeholder={mode === "suspend" ? "e.g. Disciplinary / unpaid dues" : "e.g. Dues cleared"}
                          />
                        </Field>
                        <div className="flex gap-2">
                          <button
                            className={`rh-btn rh-btn-sm ${
                              mode === "suspend" ? "!bg-amber-600 hover:!bg-amber-700 text-white" : "rh-btn-primary"
                            }`}
                            disabled={busy}
                            onClick={() => saveStatus(mode === "suspend" ? "suspended" : "active", actionReason)}
                          >
                            {busy ? "Saving…" : mode === "suspend" ? "Confirm Suspend" : "Confirm Reactivate"}
                          </button>
                          <button className="rh-btn rh-btn-ghost rh-btn-sm" onClick={() => setMode("")}>
                            <IconX className="w-3.5 h-3.5" /> Cancel
                          </button>
                        </div>
                      </div>
                    ) : mode === "delete" ? (
                      <div className="space-y-2.5">
                        <div className="rounded-xl p-3 text-[12.5px] font-semibold border bg-red-50 border-red-200 text-red-900">
                          Permanently delete <b>{open.firstName} {open.surname}</b> ({open.membershipNumber ?? "no number"})? This removes their member record and is recorded in the audit log.
                        </div>
                        <Field label="Reason for deletion (optional, saved to audit log)">
                          <input
                            className="rh-input"
                            value={actionReason}
                            onChange={(e) => setActionReason(e.target.value)}
                            placeholder="e.g. Duplicate record / left association"
                          />
                        </Field>
                        <div className="flex gap-2">
                          <button
                            className="rh-btn rh-btn-sm !bg-red-600 hover:!bg-red-700 text-white"
                            disabled={busy}
                            onClick={deleteMember}
                          >
                            {busy ? "Deleting…" : "Permanently Delete"}
                          </button>
                          <button className="rh-btn rh-btn-ghost rh-btn-sm" onClick={() => setMode("")}>
                            <IconX className="w-3.5 h-3.5" /> Cancel
                          </button>
                        </div>
                      </div>
                    ) : mode === "status" ? (
                      <div className="space-y-2.5">
                        <Field label="New status">
                          <select className="rh-input" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                            {["active", "suspended", "inactive", "deceased", "archived"].map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </Field>
                        <Field label="Reason (optional, saved to audit log)">
                          <input
                            className="rh-input"
                            value={actionReason}
                            onChange={(e) => setActionReason(e.target.value)}
                            placeholder="Reason for status change"
                          />
                        </Field>
                        <div className="flex gap-2">
                          <button
                            className="rh-btn rh-btn-primary rh-btn-sm"
                            disabled={busy}
                            onClick={() => saveStatus(newStatus, actionReason)}
                          >
                            Save
                          </button>
                          <button className="rh-btn rh-btn-ghost rh-btn-sm" onClick={() => setMode("")}>
                            <IconX className="w-3.5 h-3.5" /> Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <Field label="Destination station">
                          <select className="rh-input" value={toStation} onChange={(e) => setToStation(Number(e.target.value))}>
                            <option value={0}>Select…</option>
                            {stations
                              .filter((s) => !s.isArchived && s.id !== open.stationId)
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                          </select>
                        </Field>
                        <Field label="Reason (required)">
                          <textarea
                            className="rh-input min-h-[60px]"
                            value={transferReason}
                            onChange={(e) => setTransferReason(e.target.value)}
                          />
                        </Field>
                        <div className="flex gap-2">
                          <button
                            className="rh-btn rh-btn-primary rh-btn-sm"
                            disabled={busy || !toStation || !transferReason.trim()}
                            onClick={requestTransfer}
                          >
                            Submit transfer request
                          </button>
                          <button className="rh-btn rh-btn-ghost rh-btn-sm" onClick={() => setMode("")}>
                            Cancel
                          </button>
                        </div>
                        <div className="text-[11px] text-[var(--ink-faint)] font-semibold">
                          Transfers are approved separately; the member keeps their number, registration date and history.
                        </div>
                      </div>
                    )}
                    {error ? <ErrorNote msg={error} /> : null}
                  </section>
                )
              ) : (
                <div className="text-[12px] text-[var(--ink-faint)] font-semibold px-1">
                  Status changes and transfers are handled by association administrators.
                </div>
              )}
            </main>

            {/* Modal Footer Actions (shown in Edit mode) */}
            {mode === "edit" ? (
              <footer className="px-6 py-4 bg-white border-t border-slate-200/80 flex items-center justify-between z-20 shrink-0">
                <div className="hidden sm:flex items-center text-xs text-slate-500 space-x-2">
                  <span>🔒</span>
                  <span>Security audited &amp; encrypted record storage</span>
                </div>
                <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("");
                      setError("");
                    }}
                    className="w-1/2 sm:w-auto px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition duration-150"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={saveEdit}
                    className="w-1/2 sm:w-auto px-6 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 disabled:opacity-60 rounded-xl shadow-md hover:shadow-lg transition duration-200 flex items-center justify-center space-x-2"
                  >
                    <IconCheck className="w-4 h-4 text-teal-100" />
                    <span>{busy ? "Saving…" : "Save Changes"}</span>
                  </button>
                </div>
              </footer>
            ) : null}
          </div>
        </div>
      ) : null}

      {expandedPhoto ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => setExpandedPhoto(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Expanded photo of ${expandedPhoto.title}`}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-[15px] text-slate-900 truncate">{expandedPhoto.title}</h3>
                {expandedPhoto.subtitle ? (
                  <p className="text-xs font-mono font-semibold text-teal-700">{expandedPhoto.subtitle}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setExpandedPhoto(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors"
                aria-label="Close photo preview"
              >
                <IconX className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-950/5 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={expandedPhoto.src}
                alt={expandedPhoto.title}
                className="max-h-[75vh] w-auto max-w-full object-contain rounded-xl shadow-md"
              />
            </div>
          </div>
        </div>
      ) : null}

      {registerModalOpen ? (
        <Modal title="Register New Member · Station Link" onClose={() => setRegisterModalOpen(false)}>
          <div className="space-y-4">
            <p className="text-[13px] text-[var(--ink-soft)] leading-relaxed">
              Every rider application is tied to a specific pickup station. Select the stage below to get its unique short registration link or open the form directly.
            </p>

            <Field label="Choose Pickup Station">
              <select
                className="rh-input font-medium"
                value={selectedStationId}
                onChange={(e) => setSelectedStationId(Number(e.target.value))}
              >
                {stations.filter((s) => !s.isArchived).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code}) — {s.memberCount} members
                  </option>
                ))}
              </select>
            </Field>

            {(() => {
              const currentSt = stations.find((s) => s.id === selectedStationId) ?? stations[0];
              if (!currentSt) return null;
              const shortSlug = currentSt.code.toLowerCase();
              const fullUrl = `https://welfare-delta-nine.vercel.app/join/${shortSlug}`;

              return (
                <div className="rounded-2xl border-2 border-[var(--line-strong)] p-4 bg-[var(--paper)] space-y-3">
                  <div>
                    <div className="text-[11px] font-bold text-[var(--ink-faint)] uppercase tracking-wider">
                      Unique Short Registration Link for {currentSt.name}
                    </div>
                    <div className="font-mono text-[13.5px] font-bold text-[var(--pine-deep)] mt-1 break-all bg-[var(--bg)] p-2.5 rounded-lg border border-[var(--line)]">
                      {fullUrl}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      className="rh-btn rh-btn-primary flex-1 justify-center font-bold shadow-sm"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(fullUrl);
                          setCopiedLink(true);
                          setTimeout(() => setCopiedLink(false), 2000);
                        } catch {
                          window.prompt("Copy link:", fullUrl);
                        }
                      }}
                    >
                      {copiedLink ? (
                        <>
                          <IconCheck className="w-4 h-4" /> Copied to Clipboard!
                        </>
                      ) : (
                        <>
                          <IconLink className="w-4 h-4" /> Copy Short Link
                        </>
                      )}
                    </button>
                    <a
                      className="rh-btn rh-btn-outline font-bold flex-1 justify-center"
                      href={`/join/${shortSlug}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Form Now ↗
                    </a>
                  </div>

                  <div className="text-[11.5px] text-[var(--ink-soft)] bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3 space-y-1">
                    <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                      <span>✓</span> Two-Stage Approval Workflow:
                    </div>
                    <div>1. Rider submits passport photo, ID/DL photo, and motorcycle info.</div>
                    <div>2. Station chairperson reviews & recommends.</div>
                    <div>3. Association admin grants final approval and issues digital card.</div>
                  </div>
                </div>
              );
            })()}

            <div className="flex justify-end pt-2">
              <button className="rh-btn rh-btn-ghost" onClick={() => setRegisterModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {csvImportOpen ? (
        <CsvImportModal
          orgId={org.id}
          stations={stations}
          initialStationId={typeof stationFilter === "number" ? stationFilter : undefined}
          onClose={() => setCsvImportOpen(false)}
          onImported={() => {
            load();
            refresh();
            if (!isChair) {
              fetch(`/api/stations?orgId=${org.id}`, { cache: "no-store" })
                .then((r) => r.json())
                .then((d) => setStations(Array.isArray(d) ? d : []))
                .catch(() => {});
            }
          }}
        />
      ) : null}
    </div>
  );
}

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  let content = v;
  if (typeof v === "string" && v && v !== "—") {
    if (k.toLowerCase().includes("phone")) {
      content = <PhoneLink phone={v} className="text-[var(--pine-deep)] font-mono font-bold" />;
    } else if (k.toLowerCase().includes("email")) {
      content = <MailLink email={v} className="text-[var(--pine-deep)] font-bold" />;
    }
  }
  return (
    <div>
      <div className="rh-label !text-[10px]">{k}</div>
      <div className="font-bold mt-0.5">{content}</div>
    </div>
  );
}

function CardPreview({
  member, orgCode, orgName, motto, primary, secondary, accent,
}: {
  member: Member; orgCode: string; orgName: string; motto: string | null;
  primary: string; secondary: string; accent: string;
}) {
  return (
    <div
      className="rh-member-card !w-full max-w-[340px] mx-auto"
      style={{ ["--mc-primary" as never]: primary, ["--mc-secondary" as never]: secondary, ["--mc-accent" as never]: accent }}
    >
      <div className="mc-band" />
      <div className="mc-body">
        <div className="flex items-center justify-between">
          <div>
            <div className="rh-label">Membership</div>
            <div className="font-display font-bold text-[21px] tracking-tight" style={{ color: secondary }}>
              {member.membershipNumber ?? "—"}
            </div>
          </div>
          <div className="w-[84px] h-[84px] rounded-lg bg-white border border-[var(--line)] flex items-center justify-center text-[8.5px] font-bold text-[var(--ink-faint)] text-center px-1 leading-tight">
            QR
            <br />
            RIDERHUB
          </div>
        </div>
        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <div className="font-bold text-[14.5px]">
            {member.firstName} {member.middleName ? `${member.middleName} ` : ""}{member.surname}
          </div>
          <div className="text-[12px] text-[var(--ink-soft)] mt-0.5">
            {member.stationName} · {member.status} member
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <div className="text-[10.5px] font-bold" style={{ color: primary }}>{orgName}</div>
          <div className="text-[9.5px] text-[var(--ink-faint)]">{motto}</div>
        </div>
      </div>
    </div>
  );
}
