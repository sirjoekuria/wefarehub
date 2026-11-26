"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { OrgInit } from "./Workspace";
import type { StationOfficialCard, StationMemberCard, StationMembersPage } from "@/lib/rh-types";
import {
  Spinner, StatusPill, EmptyState, Modal, Field, ErrorNote, fmtDate,
} from "@/components/rh-ui";
import {
  IconSearch, IconUsers, IconStages, IconCard, IconX,
} from "@/components/icons";

// ─────────────────────────── Types ───────────────────────────

type StationSummary = {
  id: number;
  name: string;
  code: string;
  location: string | null;
  description: string | null;
  isArchived: boolean;
  memberCount: number;
  activeMemberCount: number;
  pendingApplications: number;
  chairperson: string | null;
  secretary: string | null;
  deputy: string | null;
};

type MemberDetail = {
  id: number; firstName: string; middleName: string | null; surname: string;
  phone: string | null; email: string | null; area: string | null;
  dob: string | null; gender: string | null; nationalId: string | null;
  photoUrl: string | null; idImageUrl: string | null; idType: string | null;
  idNumber: string | null; idName: string | null; idDob: string | null;
  idGender: string | null; idIssuedAt: string | null; idExpiryAt: string | null;
  bikeRegNo: string | null; bikeModel: string | null; bikeOwnership: string | null;
  membershipNumber: string | null; existingQrId: string | null; status: string;
  source: string; registrationDate: string | null; stationName: string;
  customValues: Record<string, string>; transferCount: number; altPhone: string | null;
};

type Tab = "overview" | "officials" | "members";

// ─────────────────────────── Role labels / badge colours ───────────────────────────

const ROLE_META: Record<string, { label: string; bg: string; color: string }> = {
  chairperson:        { label: "Chairperson",      bg: "#1a2744", color: "#ffffff" },
  secretary:          { label: "Secretary",         bg: "#0e4a2c", color: "#ffffff" },
  deputy_chairperson: { label: "Vice Chairperson", bg: "#7c3a00", color: "#ffffff" },
};

function roleLabel(role: string) {
  return ROLE_META[role]?.label ?? role.replace(/_/g, " ");
}

function roleBadge(role: string) {
  const m = ROLE_META[role] ?? { label: role.replace(/_/g, " "), bg: "#334155", color: "#fff" };
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold leading-tight"
      style={{ background: m.bg, color: m.color }}
    >
      {m.label}
    </span>
  );
}

// ─────────────────────────── Shared ProfilePhoto ───────────────────────────

function ProfilePhoto({
  src,
  alt,
  initials,
  sizeClass = "w-24 h-24",
  roundedClass = "rounded-xl",
  fallbackBg = "bg-[var(--pine-soft)] text-[var(--pine-deep)]",
  eager = false,
}: {
  src: string | null | undefined;
  alt: string;
  initials: string;
  sizeClass?: string;
  roundedClass?: string;
  fallbackBg?: string;
  eager?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const showImage = Boolean(src) && !failed;

  return (
    <div className={`relative ${sizeClass} ${roundedClass} overflow-hidden shrink-0 border-2 border-[var(--line-strong)] shadow-sm bg-[var(--paper)]`}>
      {showImage && !loaded ? (
        <div className="skeleton absolute inset-0" aria-hidden="true" />
      ) : null}
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src!}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      ) : (
        <span className={`w-full h-full flex items-center justify-center font-bold text-[22px] ${fallbackBg}`}>
          {initials || "?"}
        </span>
      )}
    </div>
  );
}

// ─────────────────────────── MemberPhotoCard ───────────────────────────

function MemberPhotoCard({
  member,
  onViewDetails,
}: {
  member: StationMemberCard;
  onViewDetails: (m: StationMemberCard) => void;
}) {
  const fullName = [member.firstName, member.middleName, member.surname].filter(Boolean).join(" ");
  const displayNumber = member.membershipNumber ?? member.existingQrId ?? "—";
  const initials = [member.firstName[0], member.surname[0]].filter(Boolean).join("").toUpperCase();

  return (
    <div className="rh-card flex flex-col items-center gap-3 p-4 transition-all hover:shadow-lg hover:-translate-y-0.5">
      <div className="relative">
        <ProfilePhoto
          src={member.photoUrl}
          alt={fullName}
          initials={initials}
          sizeClass="w-24 h-24"
          roundedClass="rounded-xl"
        />
        <span
          className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-white shadow-xs"
          style={{
            background:
              member.status === "active"
                ? "#16a34a"
                : member.status === "suspended"
                ? "#dc2626"
                : "#94a3b8",
          }}
          title={member.status}
        />
      </div>

      <div className="text-center min-w-0 w-full">
        <div className="font-bold text-[13.5px] leading-snug truncate" title={fullName}>
          {fullName}
        </div>
        <div className="font-mono text-[11.5px] text-[var(--pine-deep)] font-bold mt-0.5 truncate">
          {displayNumber !== "—" ? `#${displayNumber}` : "No number"}
        </div>
        <div className="mt-1.5 flex justify-center">
          <StatusPill status={member.status} />
        </div>
      </div>

      <button
        className="rh-btn rh-btn-primary rh-btn-sm w-full justify-center font-bold mt-auto"
        onClick={() => onViewDetails(member)}
      >
        View Details
      </button>
    </div>
  );
}

// ─────────────────────────── OfficialPhotoCard ───────────────────────────

function OfficialPhotoCard({
  official,
  onViewDetails,
}: {
  official: StationOfficialCard;
  onViewDetails: (o: StationOfficialCard) => void;
}) {
  const initials = official.fullName.split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="rh-card flex flex-col items-center gap-3 p-4 transition-all hover:shadow-lg hover:-translate-y-0.5">
      <ProfilePhoto
        src={official.avatarUrl}
        alt={official.fullName}
        initials={initials}
        sizeClass="w-24 h-24"
        roundedClass="rounded-xl"
        fallbackBg="bg-[#1a2744] text-white"
      />

      <div className="text-center min-w-0 w-full">
        <div className="font-bold text-[13.5px] leading-snug truncate" title={official.fullName}>
          {official.fullName}
        </div>
        <div className="mt-1.5">{roleBadge(official.role)}</div>
      </div>

      <button
        className="rh-btn rh-btn-sm w-full justify-center font-bold mt-auto text-white"
        style={{ background: "#1a2744" }}
        onClick={() => onViewDetails(official)}
      >
        View Details
      </button>
    </div>
  );
}

// ─────────────────────────── OfficialDetailModal ───────────────────────────

function OfficialDetailModal({
  official,
  onClose,
}: {
  official: StationOfficialCard;
  onClose: () => void;
}) {
  const initials = official.fullName.split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase();

  return (
    <Modal title="Official Details" onClose={onClose}>
      <div className="space-y-5 max-h-[80dvh] overflow-y-auto">
        <div className="flex items-center gap-4">
          <ProfilePhoto
            src={official.avatarUrl}
            alt={official.fullName}
            initials={initials}
            sizeClass="w-20 h-20"
            roundedClass="rounded-xl"
            fallbackBg="bg-[#1a2744] text-white"
            eager
          />
          <div className="min-w-0">
            <div className="font-display font-bold text-[17px] leading-snug">{official.fullName}</div>
            <div className="mt-1.5">{roleBadge(official.role)}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-[13px] border-t border-[var(--line)] pt-4">
          <KV k="Position" v={roleLabel(official.role)} />
          {official.phone ? <KV k="Phone" v={official.phone} /> : null}
          {official.nationalId ? <KV k="ID Number" v={official.nationalId} /> : null}
          {official.email ? <KV k="Email" v={official.email} /> : null}
          {official.residentialArea ? <KV k="Residential" v={official.residentialArea} /> : null}
          {official.appointedAt ? <KV k="Appointed" v={fmtDate(official.appointedAt)} /> : null}
          {official.note ? (
            <div className="sm:col-span-2">
              <div className="rh-label mb-1">Notes</div>
              <div className="text-[13px] font-medium text-[var(--ink-soft)]">{official.note}</div>
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

// ─────────────────────────── MemberDetailModal ───────────────────────────

function MemberDetailModal({
  member,
  orgId,
  isOfficer,
  onUpdated,
  onClose,
}: {
  member: StationMemberCard;
  orgId: number;
  isOfficer: boolean;
  onUpdated: () => void;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingStatus, setEditingStatus] = useState(false);
  const [newStatus, setNewStatus] = useState(member.status);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/members/${member.id}?orgId=${orgId}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (d.error) throw new Error(d.error);
        setDetail(d);
        setNewStatus(d.status);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Failed to load member.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [member.id, orgId]);

  const fullName = detail
    ? [detail.firstName, detail.middleName, detail.surname].filter(Boolean).join(" ")
    : [member.firstName, member.middleName, member.surname].filter(Boolean).join(" ");
  const initials = [member.firstName[0], member.surname[0]].filter(Boolean).join("").toUpperCase();

  async function saveStatus() {
    if (!detail) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/members/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId, status: newStatus }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Status update failed");
      setDetail({ ...detail, status: newStatus });
      setEditingStatus(false);
      onUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status update failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal wide title={`Member · ${fullName}`} onClose={onClose}>
      <div className="max-h-[82dvh] overflow-y-auto">
        {loading ? (
          <Spinner label="Loading member details…" />
        ) : error && !detail ? (
          <ErrorNote msg={error} />
        ) : detail ? (
          <div className="grid md:grid-cols-[auto_1fr] gap-5">
            {/* Left: high-res photo + status */}
            <div className="flex flex-col items-center gap-3 md:w-28">
              <ProfilePhoto
                src={detail.photoUrl}
                alt={fullName}
                initials={initials}
                sizeClass="w-24 h-24"
                roundedClass="rounded-xl"
                eager
              />
              <StatusPill status={detail.status} />
            </div>

            {/* Right: details */}
            <div className="space-y-4 min-w-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 text-[13px]">
                <KV k="Full name" v={fullName} />
                {detail.membershipNumber ? <KV k="Membership #" v={detail.membershipNumber} /> : null}
                {detail.existingQrId ? <KV k="QR / Member #" v={detail.existingQrId} /> : null}
                {detail.phone ? <KV k="Phone" v={detail.phone} /> : null}
                {detail.altPhone ? <KV k="Alt phone" v={detail.altPhone} /> : null}
                {detail.nationalId ? <KV k="National ID" v={detail.nationalId} /> : null}
                {detail.email ? <KV k="Email" v={detail.email} /> : null}
                <KV k="Pickup station" v={detail.stationName} />
                {detail.area ? <KV k="Residential area" v={detail.area} /> : null}
                {detail.dob ? <KV k="Date of birth" v={detail.dob} /> : null}
                {detail.gender ? <KV k="Gender" v={detail.gender} /> : null}
                {detail.registrationDate ? <KV k="Registered" v={fmtDate(detail.registrationDate)} /> : null}
                {detail.bikeRegNo ? (
                  <KV k="Motorcycle" v={`${detail.bikeRegNo}${detail.bikeModel ? ` · ${detail.bikeModel}` : ""}`} />
                ) : null}
                {detail.bikeOwnership ? <KV k="Bike ownership" v={detail.bikeOwnership} /> : null}
              </div>

              {(detail.photoUrl || detail.idImageUrl) ? (
                <div className="border-t border-[var(--line)] pt-3">
                  <div className="rh-label mb-2">Verification documents</div>
                  <div className="flex items-start gap-3 flex-wrap">
                    {detail.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={detail.photoUrl}
                        alt="Passport photo"
                        className="w-16 h-16 object-cover rounded-md border border-[var(--line)]"
                      />
                    ) : null}
                    {detail.idImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={detail.idImageUrl}
                        alt="ID document"
                        className="w-24 h-16 object-cover rounded-md border border-[var(--line)]"
                      />
                    ) : null}
                  </div>
                  {detail.idType ? (
                    <div className="mt-2 text-[11px] font-semibold text-[var(--ink-faint)]">
                      {detail.idType.replace(/_/g, " ")}
                      {detail.idNumber ? ` · ${detail.idNumber}` : ""}
                      {detail.idExpiryAt ? ` · expires ${detail.idExpiryAt}` : ""}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {Object.keys(detail.customValues).length > 0 ? (
                <div className="border-t border-[var(--line)] pt-3">
                  <div className="rh-label mb-2">Association fields</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-[13px]">
                    {Object.entries(detail.customValues).map(([k, v]) => (
                      <KV key={k} k={k} v={v} />
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Actions */}
              <div className="border-t border-[var(--line)] pt-3 space-y-3">
                {error ? <ErrorNote msg={error} /> : null}
                <div className="flex flex-wrap gap-2 items-center">
                  <a
                    href={`/card/${detail.id}?orgId=${orgId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rh-btn rh-btn-outline rh-btn-sm"
                  >
                    <IconCard className="w-4 h-4" />
                    View membership card
                  </a>
                  {isOfficer && !editingStatus ? (
                    <button
                      className="rh-btn rh-btn-outline rh-btn-sm"
                      onClick={() => setEditingStatus(true)}
                    >
                      Change status
                    </button>
                  ) : null}
                </div>

                {isOfficer && editingStatus ? (
                  <div className="rounded-xl border border-[var(--line)] p-3 bg-[var(--paper)] space-y-2.5">
                    <Field label="Update membership status">
                      <select
                        className="rh-input"
                        value={newStatus}
                        onChange={(e) => setNewStatus(e.target.value)}
                      >
                        {["active", "suspended", "inactive", "deceased", "archived"].map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <div className="flex gap-2">
                      <button
                        className="rh-btn rh-btn-primary rh-btn-sm"
                        disabled={saving}
                        onClick={saveStatus}
                      >
                        {saving ? "Saving…" : "Save status"}
                      </button>
                      <button
                        className="rh-btn rh-btn-ghost rh-btn-sm"
                        onClick={() => {
                          setEditingStatus(false);
                          setNewStatus(detail.status);
                        }}
                      >
                        <IconX className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

// ─────────────────────────── StationDetail (main) ───────────────────────────

export function StationDetail({
  station,
  org,
  isOfficer,
  onBack,
}: {
  station: StationSummary;
  org: OrgInit;
  isOfficer: boolean;
  isChair: boolean;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<Tab>("overview");

  // ── Officials state ──
  const [officials, setOfficials] = useState<StationOfficialCard[] | null>(null);
  const [officialsLoading, setOfficialsLoading] = useState(false);
  const [officialsError, setOfficialsError] = useState("");
  const [selectedOfficial, setSelectedOfficial] = useState<StationOfficialCard | null>(null);

  // ── Members state ──
  const [membersPage, setMembersPage] = useState<StationMembersPage | null>(null);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [memberSort, setMemberSort] = useState<"asc" | "desc">("asc");
  const [memberPage, setMemberPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [selectedMember, setSelectedMember] = useState<StationMemberCard | null>(null);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const handleSearchChange = (v: string) => {
    setMemberSearch(v);
    setMemberPage(1);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebouncedSearch(v), 350);
  };

  const loadOfficials = useCallback(() => {
    setOfficialsLoading(true);
    setOfficialsError("");
    fetch(`/api/stations/${station.id}/officials?orgId=${org.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) throw new Error(d.error);
        setOfficials(Array.isArray(d) ? d : []);
      })
      .catch((e) => setOfficialsError(e instanceof Error ? e.message : "Failed to load officials."))
      .finally(() => setOfficialsLoading(false));
  }, [station.id, org.id]);

  const loadMembers = useCallback(() => {
    setMembersLoading(true);
    setMembersError("");
    const qs = new URLSearchParams({
      orgId: String(org.id),
      sort: memberSort,
      page: String(memberPage),
      pageSize: String(pageSize),
    });
    if (debouncedSearch.trim()) qs.set("q", debouncedSearch.trim());
    fetch(`/api/stations/${station.id}/members?${qs}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) throw new Error(d.error);
        setMembersPage(d);
      })
      .catch((e) => setMembersError(e instanceof Error ? e.message : "Failed to load members."))
      .finally(() => setMembersLoading(false));
  }, [station.id, org.id, debouncedSearch, memberSort, memberPage, pageSize]);

  useEffect(() => {
    if (tab !== "officials" || officials !== null) return;
    let active = true;
    fetch(`/api/stations/${station.id}/officials?orgId=${org.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (d?.error) throw new Error(d.error);
        setOfficials(Array.isArray(d) ? d : []);
        setOfficialsError("");
      })
      .catch((e) => {
        if (active) setOfficialsError(e instanceof Error ? e.message : "Failed to load officials.");
      })
      .finally(() => {
        if (active) setOfficialsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, officials, station.id, org.id]);

  useEffect(() => {
    if (tab !== "members") return;
    let active = true;
    const qs = new URLSearchParams({
      orgId: String(org.id),
      sort: memberSort,
      page: String(memberPage),
      pageSize: String(pageSize),
    });
    if (debouncedSearch.trim()) qs.set("q", debouncedSearch.trim());
    fetch(`/api/stations/${station.id}/members?${qs}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (d?.error) throw new Error(d.error);
        setMembersPage(d);
        setMembersError("");
      })
      .catch((e) => {
        if (active) setMembersError(e instanceof Error ? e.message : "Failed to load members.");
      })
      .finally(() => {
        if (active) setMembersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, station.id, org.id, debouncedSearch, memberSort, memberPage, pageSize]);

  const assignedOfficialsCount = [station.chairperson, station.secretary, station.deputy].filter(Boolean).length;

  return (
    <div className="w-full space-y-5 page-enter">
      {/* ── Navigation breadcrumb ── */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            className="rh-btn rh-btn-ghost rh-btn-sm"
            onClick={tab === "overview" ? onBack : () => setTab("overview")}
          >
            {tab === "overview" ? "← Back to Stations" : "← Back to Station"}
          </button>
          {tab !== "overview" ? (
            <button
              className="rh-btn rh-btn-ghost rh-btn-sm text-[var(--ink-faint)]"
              onClick={onBack}
            >
              All Stations
            </button>
          ) : null}
        </div>
        {tab === "officials" && officials && officials.length > 0 ? (
          <button
            className="rh-btn rh-btn-outline rh-btn-sm"
            onClick={() => window.print()}
          >
            Print List
          </button>
        ) : null}
      </div>

      {/* ── Association + Station header banner ── */}
      <div
        className="rh-card overflow-hidden"
        style={{ borderTop: `4px solid ${org.secondaryColor || "#1a2744"}` }}
      >
        <div
          className="px-5 py-3 flex items-center gap-3 text-white"
          style={{ background: org.secondaryColor || "#1a2744" }}
        >
          {org.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={org.logoUrl}
              alt={org.name}
              className="w-9 h-9 rounded-lg object-cover ring-1 ring-white/25 shrink-0"
            />
          ) : (
            <span
              className="w-9 h-9 rounded-lg flex items-center justify-center font-display font-extrabold text-[13px] shrink-0"
              style={{ background: org.primaryColor, color: "#fff" }}
            >
              {org.code}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-[14px] truncate">{org.name}</div>
            {org.motto ? (
              <div className="text-[11px] opacity-80 truncate">{org.motto}</div>
            ) : null}
          </div>
        </div>

        <div className="p-5 flex flex-wrap items-center gap-4">
          <span
            className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
            style={{ background: org.accentColor || "#ea580c" }}
          >
            <IconStages className="w-6 h-6" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display font-extrabold text-[20px] leading-snug">
                {station.name}
              </h1>
              {station.isArchived ? (
                <span className="rh-pill" style={{ background: "#eef0ec", color: "var(--ink-soft)" }}>
                  Archived
                </span>
              ) : (
                <span className="rh-pill" style={{ background: "var(--pine-soft)", color: "var(--pine-deep)" }}>
                  <span className="dot" /> Active
                </span>
              )}
            </div>
            {station.location ? (
              <div className="text-[13px] text-[var(--ink-soft)] font-semibold mt-0.5">
                📍 {station.location}
              </div>
            ) : null}
            <div className="text-[11.5px] font-mono text-[var(--ink-faint)] mt-0.5">{station.code}</div>
          </div>
        </div>
      </div>

      {/* ── Tab nav (Overview / Officials / Members) ── */}
      <div className="border-b border-[var(--line)] flex gap-6 overflow-x-auto" role="tablist">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "officials", label: "Officials" },
            { id: "members", label: "Members" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`relative py-3 px-1 text-[13.5px] font-bold transition-colors whitespace-nowrap ${
              tab === t.id ? "text-[#1a2744]" : "text-[var(--ink-faint)] hover:text-[var(--ink)]"
            }`}
          >
            {t.label}
            {tab === t.id && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t"
                style={{ background: "#1a2744" }}
              />
            )}
          </button>
        ))}
      </div>

      {/* ══════════════ OVERVIEW TAB ══════════════ */}
      {tab === "overview" ? (
        <div className="space-y-5">
          {/* Two prominent navigation cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              className="rounded-xl p-6 flex items-center gap-4 text-white shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all group text-left"
              style={{ background: "#1a367c" }}
              onClick={() => setTab("officials")}
            >
              <span className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <IconUsers className="w-6 h-6" />
              </span>
              <div className="min-w-0">
                <div className="font-display font-bold text-[17px]">Officials</div>
                <div className="text-[12.5px] opacity-85 font-medium mt-0.5">
                  View Station Leadership
                </div>
              </div>
              <span className="ml-auto text-lg opacity-80 group-hover:translate-x-0.5 transition-transform">→</span>
            </button>

            <button
              className="rounded-xl p-6 flex items-center gap-4 text-white shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all group text-left"
              style={{ background: "#ea7a1c" }}
              onClick={() => setTab("members")}
            >
              <span className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <IconUsers className="w-6 h-6" />
              </span>
              <div className="min-w-0">
                <div className="font-display font-bold text-[17px]">Members</div>
                <div className="text-[12.5px] opacity-90 font-medium mt-0.5">
                  View Station Members
                </div>
              </div>
              <span className="ml-auto text-lg opacity-85 group-hover:translate-x-0.5 transition-transform">→</span>
            </button>
          </div>

          {/* Station Summary */}
          <div>
            <h2 className="font-display font-bold text-[15px] mb-3">Station Summary</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatBox label="Total Members" value={station.memberCount} accent="#1a367c" />
              <StatBox label="Active Members" value={station.activeMemberCount} accent="#16a34a" />
              <StatBox label="Pending Apps" value={station.pendingApplications} accent="#d97706" />
              <StatBox
                label="Officials"
                value={officials ? officials.length : assignedOfficialsCount}
                accent="#7c3a00"
              />
            </div>
          </div>

          {/* Quick Access info */}
          <div
            className="rounded-xl border p-4 flex items-start gap-3 text-[13px]"
            style={{ background: "#eef4fc", borderColor: "rgba(26,54,124,0.18)" }}
          >
            <span className="font-bold text-[#1a367c] mt-0.5 shrink-0">ⓘ</span>
            <div>
              <div className="font-bold text-[#1a367c]">Quick Access</div>
              <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5">
                Use the Officials and Members buttons above to view station leadership or browse the
                alphabetical member directory.
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* ══════════════ OFFICIALS TAB ══════════════ */}
      {tab === "officials" ? (
        <div className="space-y-4">
          <div>
            <h2 className="font-display font-bold text-[17px]">{station.name} — Officials</h2>
            <p className="text-[12.5px] text-[var(--ink-faint)] mt-0.5 font-semibold">
              Meet our station leadership
            </p>
          </div>

          {officialsLoading ? (
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rh-card p-4 flex flex-col items-center gap-3">
                  <div className="skeleton w-24 h-24 rounded-xl" />
                  <div className="skeleton w-28 h-4 rounded" />
                  <div className="skeleton w-20 h-5 rounded-full" />
                  <div className="skeleton w-full h-8 rounded-lg" />
                </div>
              ))}
            </div>
          ) : officialsError ? (
            <div className="rh-card p-6">
              <ErrorNote msg={officialsError} />
              <button className="rh-btn rh-btn-outline rh-btn-sm mt-3" onClick={loadOfficials}>
                Retry
              </button>
            </div>
          ) : officials && officials.length === 0 ? (
            <div className="rh-card">
              <EmptyState
                title="No officials assigned"
                body="No officials have been assigned to this station yet. Use the Manage button on the station card to appoint leaders."
              />
            </div>
          ) : officials ? (
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {officials.map((o) => (
                <OfficialPhotoCard
                  key={o.id}
                  official={o}
                  onViewDetails={setSelectedOfficial}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ══════════════ MEMBERS TAB ══════════════ */}
      {tab === "members" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-[17px]">{station.name} — Members</h2>
              <p className="text-[12.5px] text-[var(--ink-faint)] mt-0.5 font-semibold">
                Our registered members
              </p>
            </div>
            {membersPage ? (
              <span className="text-[12.5px] font-semibold text-[var(--ink-faint)]">
                {membersPage.total.toLocaleString()} member{membersPage.total !== 1 ? "s" : ""}
              </span>
            ) : null}
          </div>

          {/* Search + sort + page size row */}
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <IconSearch className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-faint)]" />
              <input
                className="rh-input !pl-9"
                placeholder="Search name, member #, QR or phone…"
                value={memberSearch}
                onChange={(e) => handleSearchChange(e.target.value)}
                aria-label="Search members"
              />
            </div>

            <div className="segmented">
              <button
                className={memberSort === "asc" ? "selected" : ""}
                onClick={() => { setMemberSort("asc"); setMemberPage(1); }}
                aria-pressed={memberSort === "asc"}
              >
                A – Z
              </button>
              <button
                className={memberSort === "desc" ? "selected" : ""}
                onClick={() => { setMemberSort("desc"); setMemberPage(1); }}
                aria-pressed={memberSort === "desc"}
              >
                Z – A
              </button>
            </div>

            <select
              className="rh-input !w-auto text-[12.5px] font-semibold"
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setMemberPage(1); }}
              aria-label="Members per page"
            >
              <option value={12}>12 / page</option>
              <option value={24}>24 / page</option>
              <option value={48}>48 / page</option>
            </select>
          </div>

          {/* Members grid */}
          {membersLoading ? (
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="rh-card p-4 flex flex-col items-center gap-3">
                  <div className="skeleton w-24 h-24 rounded-xl" />
                  <div className="skeleton w-28 h-4 rounded" />
                  <div className="skeleton w-20 h-3 rounded" />
                  <div className="skeleton w-full h-8 rounded-lg" />
                </div>
              ))}
            </div>
          ) : membersError ? (
            <div className="rh-card p-6">
              <ErrorNote msg={membersError} />
              <button className="rh-btn rh-btn-outline rh-btn-sm mt-3" onClick={loadMembers}>
                Retry
              </button>
            </div>
          ) : membersPage && membersPage.items.length === 0 ? (
            <div className="rh-card">
              <EmptyState
                title={debouncedSearch ? "No matching members found" : "No members registered"}
                body={
                  debouncedSearch
                    ? `No members match "${debouncedSearch}". Try a different name, membership number, QR ID, or phone.`
                    : "No members have been registered to this station yet."
                }
              />
            </div>
          ) : membersPage ? (
            <>
              <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {membersPage.items.map((m) => (
                  <MemberPhotoCard key={m.id} member={m} onViewDetails={setSelectedMember} />
                ))}
              </div>

              {/* Pagination */}
              {membersPage.total > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <span className="text-[12.5px] font-semibold text-[var(--ink-faint)]">
                    Showing {(membersPage.page - 1) * membersPage.pageSize + 1}–
                    {Math.min(membersPage.page * membersPage.pageSize, membersPage.total)} of{" "}
                    {membersPage.total.toLocaleString()}
                  </span>
                  {membersPage.totalPages > 1 ? (
                    <div className="flex items-center gap-2">
                      <button
                        className="rh-btn rh-btn-outline rh-btn-sm"
                        disabled={memberPage <= 1}
                        onClick={() => setMemberPage((p) => p - 1)}
                      >
                        ← Previous
                      </button>
                      <span className="text-[12.5px] font-bold px-2">
                        {membersPage.page} / {membersPage.totalPages}
                      </span>
                      <button
                        className="rh-btn rh-btn-outline rh-btn-sm"
                        disabled={memberPage >= membersPage.totalPages}
                        onClick={() => setMemberPage((p) => p + 1)}
                      >
                        Next →
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {/* ══════════════ MODALS ══════════════ */}
      {selectedOfficial ? (
        <OfficialDetailModal official={selectedOfficial} onClose={() => setSelectedOfficial(null)} />
      ) : null}

      {selectedMember ? (
        <MemberDetailModal
          member={selectedMember}
          orgId={org.id}
          isOfficer={isOfficer}
          onUpdated={loadMembers}
          onClose={() => setSelectedMember(null)}
        />
      ) : null}
    </div>
  );
}

// ─────────────────────────── Helpers ───────────────────────────

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="rh-label !text-[10px]">{k}</div>
      <div className="font-bold mt-0.5 break-words">{v}</div>
    </div>
  );
}

function StatBox({ label, value, accent }: { label: string; value: number | string; accent?: string }) {
  return (
    <div className="rh-card p-4 text-center">
      <div className="font-display font-bold text-[26px] leading-none" style={{ color: accent ?? "var(--pine-deep)" }}>
        {value}
      </div>
      <div className="rh-label mt-1.5">{label}</div>
    </div>
  );
}
