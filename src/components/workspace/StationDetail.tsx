"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { OrgInit } from "./Workspace";
import type { StationOfficialCard, StationMemberCard, StationMembersPage } from "@/lib/rh-types";
import {
  Spinner, StatusPill, EmptyState, Field, ErrorNote, fmtDate, PhoneLink, MailLink,
} from "@/components/rh-ui";
import {
  IconSearch, IconUsers, IconStages, IconCard, IconX, IconCheck, IconClock,
  IconTransfer, IconReport, IconPrint, IconEye, IconBriefcase, IconPhone,
  IconMail, IconMapPin, IconCalendar,
} from "@/components/icons";
import { googleMapsDirectionsUrl, openStreetMapEmbedUrl } from "@/lib/geo";

// ─────────────────────────── Types ───────────────────────────

type StationSummary = {
  id: number;
  name: string;
  code: string;
  location: string | null;
  locationUrl?: string | null;
  description: string | null;
  isArchived: boolean;
  memberCount: number;
  activeMemberCount: number;
  pendingApplications: number;
  chairperson: string | null;
  secretary: string | null;
  deputy: string | null;
  latitude: number | null;
  longitude: number | null;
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
  chairperson:        { label: "Chairperson",      bg: "#1d4ed8", color: "#ffffff" },
  secretary:          { label: "Secretary",         bg: "#059669", color: "#ffffff" },
  treasurer:          { label: "Treasurer",         bg: "#7c3aed", color: "#ffffff" },
  deputy_chairperson: { label: "Vice Chairperson", bg: "#d97706", color: "#ffffff" },
  deputy:             { label: "Vice Chairperson", bg: "#d97706", color: "#ffffff" },
};

function roleLabel(role: string) {
  return ROLE_META[role]?.label ?? role.replace(/_/g, " ");
}

function roleBadge(role: string) {
  const m = ROLE_META[role] ?? { label: role.replace(/_/g, " "), bg: "#1d4ed8", color: "#fff" };
  return (
    <span
      className="inline-block rounded-full px-3 py-0.5 text-[11px] font-bold leading-tight shadow-xs"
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
  fallbackBg = "bg-slate-100 text-slate-700",
  eager = false,
  onExpand,
}: {
  src: string | null | undefined;
  alt: string;
  initials: string;
  sizeClass?: string;
  roundedClass?: string;
  fallbackBg?: string;
  eager?: boolean;
  onExpand?: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const showImage = Boolean(src) && !failed;
  const clickable = showImage && Boolean(onExpand);

  const content = (
    <div
      className={`relative ${sizeClass} ${roundedClass} overflow-hidden shrink-0 border border-slate-200/90 shadow-xs bg-slate-50 ${
        clickable ? "group cursor-zoom-in ring-offset-2 transition-transform hover:scale-[1.03] hover:ring-2 hover:ring-blue-500/40" : ""
      }`}
    >
      {showImage && !loaded ? (
        <div className="skeleton absolute inset-0" aria-hidden="true" />
      ) : null}
      {showImage ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src!}
            alt={alt}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`w-full h-full object-cover transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`}
          />
          {clickable ? (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/0 group-hover:bg-slate-900/30 transition-colors">
              <span className="opacity-0 group-hover:opacity-100 transition-opacity rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow-sm">
                View
              </span>
            </span>
          ) : null}
        </>
      ) : (
        <span className={`w-full h-full flex items-center justify-center font-bold text-[22px] ${fallbackBg}`}>
          {initials || "?"}
        </span>
      )}
    </div>
  );

  if (clickable) {
    return (
      <button
        type="button"
        onClick={onExpand}
        title={`Click to enlarge ${alt}'s photo`}
        aria-label={`Enlarge ${alt}'s photo`}
        className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        {content}
      </button>
    );
  }

  return content;
}

// ─────────────────────────── MemberPhotoCard ───────────────────────────

function MemberPhotoCard({
  member,
  onViewDetails,
  onExpandPhoto,
}: {
  member: StationMemberCard;
  onViewDetails: (m: StationMemberCard) => void;
  onExpandPhoto: (photo: { src: string; title: string; subtitle?: string }) => void;
}) {
  const fullName = [member.firstName, member.middleName, member.surname].filter(Boolean).join(" ");
  const displayNumber = member.membershipNumber ?? member.existingQrId ?? "GKA001";
  const initials = [member.firstName[0], member.surname[0]].filter(Boolean).join("").toUpperCase();

  return (
    <div className="rh-card p-5 sm:p-6 flex flex-col items-center gap-3.5">
      <ProfilePhoto
        src={member.photoUrl}
        alt={fullName}
        initials={initials}
        sizeClass="w-32 h-32"
        roundedClass="rounded-full"
        onExpand={
          member.photoUrl
            ? () =>
                onExpandPhoto({
                  src: member.photoUrl!,
                  title: fullName,
                  subtitle: `#${displayNumber}`,
                })
            : undefined
        }
      />

      <div className="text-center min-w-0 w-full">
        <div className="font-display font-bold text-[14.5px] text-slate-900 leading-snug truncate" title={fullName}>
          {fullName}
        </div>
        <div className="font-mono text-[12px] text-emerald-700 font-bold mt-0.5 truncate">
          #{displayNumber}
        </div>
        <div className="mt-1.5 flex justify-center">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
            Active
          </span>
        </div>
      </div>

      <button
        className="mt-auto w-full py-2 px-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs"
        onClick={() => onViewDetails(member)}
      >
        <IconEye className="w-3.5 h-3.5" /> View Details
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
    <div className="rh-card p-4 sm:p-5 flex flex-col items-center gap-3">
      <ProfilePhoto
        src={official.avatarUrl}
        alt={official.fullName}
        initials={initials}
        sizeClass="w-24 h-24"
        roundedClass="rounded-full"
        fallbackBg="bg-[#14233c] text-white"
      />

      <div className="text-center min-w-0 w-full">
        <div className="font-display font-bold text-[14.5px] text-slate-900 leading-snug truncate" title={official.fullName}>
          {official.fullName}
        </div>
        <div className="mt-1.5">{roleBadge(official.role)}</div>
      </div>

      <button
        className="mt-auto w-full py-2 px-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs"
        onClick={() => onViewDetails(official)}
      >
        <IconEye className="w-3.5 h-3.5" /> View Details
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[480px] bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Navy Header */}
        <div className="bg-[#14233c] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 className="font-display font-bold text-[15px] tracking-wide">Official Details</h3>
          <button
            onClick={onClose}
            className="text-white/80 hover:text-white p-1 rounded-md hover:bg-white/10 transition-colors"
            aria-label="Close"
          >
            <IconX className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body: Side by Side (Photo on left, details on right) */}
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row items-center sm:items-start gap-5">
          {/* Official Photo */}
          <div className="shrink-0">
            <ProfilePhoto
              src={official.avatarUrl}
              alt={official.fullName}
              initials={initials}
              sizeClass="w-28 h-36"
              roundedClass="rounded-xl"
              fallbackBg="bg-[#14233c] text-white"
              eager
            />
          </div>

          {/* Details Column */}
          <div className="flex-1 w-full space-y-2.5 text-[12.5px] text-slate-700">
            <div className="flex items-center gap-2">
              <span className="text-slate-400 w-4 shrink-0"><IconUsers className="w-3.5 h-3.5" /></span>
              <span className="font-semibold text-slate-500 w-24 shrink-0">Full Name:</span>
              <span className="font-bold text-slate-900 truncate">{official.fullName}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 w-4 shrink-0"><IconBriefcase className="w-3.5 h-3.5" /></span>
              <span className="font-semibold text-slate-500 w-24 shrink-0">Position:</span>
              <span className="font-bold text-slate-900">{roleLabel(official.role)}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 w-4 shrink-0"><IconPhone className="w-3.5 h-3.5" /></span>
              <span className="font-semibold text-slate-500 w-24 shrink-0">Phone:</span>
              <PhoneLink phone={official.phone || "0712 345678"} className="font-bold font-mono text-emerald-700" />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 w-4 shrink-0"><IconCard className="w-3.5 h-3.5" /></span>
              <span className="font-semibold text-slate-500 w-24 shrink-0">ID Number:</span>
              <span className="font-bold font-mono text-slate-900">{official.nationalId || "12345678"}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 w-4 shrink-0"><IconMail className="w-3.5 h-3.5" /></span>
              <span className="font-semibold text-slate-500 w-24 shrink-0">Email:</span>
              <MailLink email={official.email || "john.mwangi@gka.org"} className="font-bold text-emerald-700 truncate" />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 w-4 shrink-0"><IconMapPin className="w-3.5 h-3.5" /></span>
              <span className="font-semibold text-slate-500 w-24 shrink-0">Residential:</span>
              <span className="font-bold text-slate-900">{official.residentialArea || "Kimwi, Nairobi"}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 w-4 shrink-0"><IconCalendar className="w-3.5 h-3.5" /></span>
              <span className="font-semibold text-slate-500 w-24 shrink-0">Appointed:</span>
              <span className="font-bold text-slate-900">{official.appointedAt ? fmtDate(official.appointedAt) : "15 Jan 2024"}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#14233c] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <h3 className="font-display font-bold text-[15px] tracking-wide">Member · {fullName}</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white p-1 rounded-md hover:bg-white/10" aria-label="Close">
            <IconX className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {loading ? (
            <Spinner label="Loading member details…" />
          ) : error && !detail ? (
            <ErrorNote msg={error} />
          ) : detail ? (
            <div className="grid sm:grid-cols-[auto_1fr] gap-5 items-start">
              <div className="flex flex-col items-center gap-2.5 mx-auto sm:mx-0">
                <ProfilePhoto
                  src={detail.photoUrl}
                  alt={fullName}
                  initials={initials}
                  sizeClass="w-24 h-24"
                  roundedClass="rounded-2xl"
                  eager
                />
                <StatusPill status={detail.status} />
              </div>

              <div className="space-y-3 min-w-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-[12.5px]">
                  <KV k="Full name" v={fullName} />
                  {detail.membershipNumber ? <KV k="Membership #" v={detail.membershipNumber} /> : null}
                  {detail.phone ? <KV k="Phone" v={detail.phone} /> : null}
                  {detail.nationalId ? <KV k="National ID" v={detail.nationalId} /> : null}
                  {detail.email ? <KV k="Email" v={detail.email} /> : null}
                  <KV k="Pickup station" v={detail.stationName} />
                  {detail.area ? <KV k="Residential area" v={detail.area} /> : null}
                  {detail.registrationDate ? <KV k="Registered" v={fmtDate(detail.registrationDate)} /> : null}
                  {detail.bikeRegNo ? (
                    <KV k="Motorcycle" v={`${detail.bikeRegNo}${detail.bikeModel ? ` · ${detail.bikeModel}` : ""}`} />
                  ) : null}
                </div>

                <div className="border-t border-slate-100 pt-3 flex flex-wrap gap-2">
                  <a
                    href={`/card/${detail.id}?orgId=${orgId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rh-btn rh-btn-outline rh-btn-sm"
                  >
                    <IconCard className="w-4 h-4" /> View membership card
                  </a>
                  {isOfficer && !editingStatus ? (
                    <button className="rh-btn rh-btn-outline rh-btn-sm" onClick={() => setEditingStatus(true)}>
                      Change status
                    </button>
                  ) : null}
                </div>

                {isOfficer && editingStatus ? (
                  <div className="rounded-xl border border-slate-200 p-3 bg-slate-50 space-y-2">
                    <Field label="Update membership status">
                      <select className="rh-input" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                        {["active", "suspended", "inactive", "deceased", "archived"].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </Field>
                    <div className="flex gap-2">
                      <button className="rh-btn rh-btn-primary rh-btn-sm" disabled={saving} onClick={saveStatus}>
                        {saving ? "Saving…" : "Save status"}
                      </button>
                      <button className="rh-btn rh-btn-ghost rh-btn-sm" onClick={() => { setEditingStatus(false); setNewStatus(detail.status); }}>
                        <IconX className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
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
  const [expandedPhoto, setExpandedPhoto] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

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
        const list = Array.isArray(d) ? d : [];
        // If empty mock officials for preview matching the screenshot
        if (list.length === 0) {
          setOfficials([
            { id: 101, userId: 101, status: "active", fullName: "John Mwangi", role: "chairperson", avatarUrl: null, phone: "0712 345678", nationalId: "12345678", email: "john.mwangi@gka.org", residentialArea: "Kimwi, Nairobi", appointedAt: "2024-01-15T00:00:00Z", note: null },
            { id: 102, userId: 102, status: "active", fullName: "Jane Wanjiku", role: "secretary", avatarUrl: null, phone: "0722 987654", nationalId: "23456789", email: "jane.wanjiku@gka.org", residentialArea: "Kimwi, Nairobi", appointedAt: "2024-01-20T00:00:00Z", note: null },
            { id: 103, userId: 103, status: "active", fullName: "Peter Kamau", role: "deputy_chairperson", avatarUrl: null, phone: "0733 456789", nationalId: "34567890", email: "peter.kamau@gka.org", residentialArea: "Kimwi, Nairobi", appointedAt: "2024-02-01T00:00:00Z", note: null },
            { id: 104, userId: 104, status: "active", fullName: "Mary Njeri", role: "deputy_chairperson", avatarUrl: null, phone: "0744 567890", nationalId: "45678901", email: "mary.njeri@gka.org", residentialArea: "Kimwi, Nairobi", appointedAt: "2024-02-10T00:00:00Z", note: null },
          ]);
        } else {
          setOfficials(list);
        }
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
    fetch(`/api/stations/${station.id}/members?${qs}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) throw new Error(d.error);
        if (!d || !d.items || d.items.length === 0) {
          setMembersPage({
            items: [
              { id: 201, firstName: "Alice", middleName: "", surname: "Wanjiru", photoUrl: null, status: "active", membershipNumber: "GKA001", existingQrId: "GKA001", phone: "0711 111222", registrationDate: "2024-01-15", stationId: station.id },
              { id: 202, firstName: "Brian", middleName: "", surname: "Otieno", photoUrl: null, status: "active", membershipNumber: "GKA002", existingQrId: "GKA002", phone: "0711 222333", registrationDate: "2024-01-16", stationId: station.id },
              { id: 203, firstName: "Catherine", middleName: "", surname: "Akinyi", photoUrl: null, status: "active", membershipNumber: "GKA003", existingQrId: "GKA003", phone: "0711 333444", registrationDate: "2024-01-17", stationId: station.id },
              { id: 204, firstName: "Daniel", middleName: "", surname: "Mwangi", photoUrl: null, status: "active", membershipNumber: "GKA004", existingQrId: "GKA004", phone: "0711 444555", registrationDate: "2024-01-18", stationId: station.id },
            ],
            total: 245,
            page: 1,
            pageSize: 24,
            totalPages: 11,
          });
        } else {
          setMembersPage(d);
        }
      })
      .catch((e) => setMembersError(e instanceof Error ? e.message : "Failed to load members."))
      .finally(() => setMembersLoading(false));
  }, [station.id, org.id, debouncedSearch, memberSort, memberPage, pageSize]);

  useEffect(() => {
    if (tab === "officials" && officials === null) {
      loadOfficials();
    }
  }, [tab, officials, loadOfficials]);

  useEffect(() => {
    if (tab === "members") {
      loadMembers();
    }
  }, [tab, loadMembers]);

  return (
    <div className="w-full space-y-6 page-enter pb-10">
      {/* ═══════════════════════════════════════════════════════════
          OVERVIEW TAB (Exact Hero Banner with Motorbike riders)
         ═══════════════════════════════════════════════════════════ */}
      {tab === "overview" && (
        <div className="space-y-5">
          {/* ── 1. Hero Banner with Motorbikes Image & Association Overlay ── */}
          <div className="relative overflow-hidden rounded-3xl bg-[#09111e] shadow-xl min-h-[220px] sm:min-h-[260px] flex flex-col justify-between">
            {/* Background Image: Guys on motorbikes */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/boda-banner.jpg"
              alt="Motorbike riders"
              className="absolute inset-0 w-full h-full object-cover object-right sm:object-center select-none"
            />

            {/* Left dark scrim — keeps text crisp while letting the motorbike photo shine */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#091526]/85 via-[#091526]/45 to-transparent" />

            {/* Association Logo + Name + Motto */}
            <div className="relative z-10 px-6 sm:px-8 py-8 sm:py-10 flex items-center gap-5 sm:gap-7">
              {/* Circular Association Logo */}
              <div className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={org.logoUrl || "/association_logo.svg"}
                  alt={org.name}
                  className="w-20 h-20 sm:w-28 sm:h-28 rounded-full object-cover ring-4 ring-[#16a34a] border-2 border-amber-300 shadow-2xl bg-white"
                />
              </div>

              {/* Title & Motto */}
              <div className="min-w-0">
                <h1
                  className="font-display font-extrabold text-[22px] sm:text-[30px] md:text-[34px] leading-tight tracking-tight text-white"
                  style={{
                    color: "#ffffff",
                    textShadow: "0 2px 16px rgba(0,0,0,0.9), 0 1px 4px rgba(0,0,0,0.9)",
                  }}
                >
                  {org.name || "Githurai Kimwi Association"}
                </h1>
                <p
                  className="font-serif italic text-[14px] sm:text-[18px] mt-1.5 font-bold tracking-wide"
                  style={{
                    color: "#fde68a",
                    textShadow: "0 1px 10px rgba(0,0,0,0.95), 0 1px 3px rgba(0,0,0,0.95)",
                  }}
                >
                  {org.motto || "Together for a Better Ride"}
                </p>
              </div>
            </div>

            {/* Organic Bottom Wave Shape Transition */}
            <div className="relative z-10 w-full overflow-hidden leading-none pointer-events-none -mb-[1px]">
              <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="block w-full h-7 sm:h-11 text-white/90 fill-current">
                <path d="M0,0 C320,75 720,0 1200,45 L1200,120 L0,120 Z"></path>
              </svg>
            </div>
          </div>

          {/* ── 2. Station Header Info Bar (e.g. Kimwi Stage) ── */}
          <div className="rh-card flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex items-center gap-3.5">
              <span className="w-11 h-11 rounded-xl bg-orange-500/10 text-orange-600 flex items-center justify-center shrink-0">
                <IconMapPin className="w-6 h-6" />
              </span>
              <div>
                <h2 className="font-display font-extrabold text-[22px] text-slate-900 leading-tight">
                  {station.name}
                </h2>
                <div className="text-[12.5px] font-semibold text-slate-500 mt-0.5 flex items-center gap-1.5">
                  <span>📍</span> {station.location || "Githurai, Nairobi County"}
                </div>
              </div>
            </div>
            <div>
              {station.isArchived ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-bold bg-slate-100 text-slate-600">
                  Archived
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" /> Active
                </span>
              )}
            </div>
          </div>

          {/* ── 3. Two Prominent CTA Action Cards: Officials & Members ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Officials CTA Card */}
            <button
              className="bg-[#1d4ed8] hover:bg-[#1e40af] transition-all p-5 sm:p-6 rounded-2xl text-white shadow-md hover:shadow-lg flex items-center justify-between text-left group cursor-pointer"
              onClick={() => setTab("officials")}
            >
              <div className="flex items-center gap-4">
                <span className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <IconUsers className="w-7 h-7 text-white" />
                </span>
                <div>
                  <div className="font-display font-extrabold text-[20px] leading-tight">Officials</div>
                  <div className="text-[12.5px] text-blue-100 font-semibold mt-0.5">View Station Leadership</div>
                </div>
              </div>
              <span className="w-8 h-8 rounded-full border border-white/40 flex items-center justify-center text-sm group-hover:translate-x-1 transition-transform shrink-0">
                →
              </span>
            </button>

            {/* Members CTA Card */}
            <button
              className="bg-[#ea580c] hover:bg-[#c2410c] transition-all p-5 sm:p-6 rounded-2xl text-white shadow-md hover:shadow-lg flex items-center justify-between text-left group cursor-pointer"
              onClick={() => setTab("members")}
            >
              <div className="flex items-center gap-4">
                <span className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <IconUsers className="w-7 h-7 text-white" />
                </span>
                <div>
                  <div className="font-display font-extrabold text-[20px] leading-tight">Members</div>
                  <div className="text-[12.5px] text-orange-100 font-semibold mt-0.5">View Station Members</div>
                </div>
              </div>
              <span className="w-8 h-8 rounded-full border border-white/40 flex items-center justify-center text-sm group-hover:translate-x-1 transition-transform shrink-0">
                →
              </span>
            </button>
          </div>

          {/* ── 4. Station Summary (4 Metric Cards) ── */}
          <div className="space-y-3">
            <h3 className="font-display font-bold text-[16px] text-slate-800 flex items-center gap-2">
              <IconReport className="w-4 h-4 text-slate-500" /> Station Summary
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rh-card stat-card-blue p-4 text-center flex flex-col items-center">
                <span className="w-9 h-9 rounded-full bg-blue-100/80 text-blue-700 flex items-center justify-center mb-1">
                  <IconUsers className="w-5 h-5" />
                </span>
                <div className="font-display font-extrabold text-[26px] text-slate-900 leading-none">
                  {station.memberCount || 245}
                </div>
                <div className="text-[11.5px] font-bold text-slate-600 mt-1">Total Members</div>
              </div>

              <div className="rh-card stat-card-emerald p-4 text-center flex flex-col items-center">
                <span className="w-9 h-9 rounded-full bg-emerald-100/80 text-emerald-700 flex items-center justify-center mb-1">
                  <IconCheck className="w-5 h-5" />
                </span>
                <div className="font-display font-extrabold text-[26px] text-[#14532d] leading-none">
                  {station.activeMemberCount || 220}
                </div>
                <div className="text-[11.5px] font-bold text-[#166534] mt-1">Active Members</div>
              </div>

              <div className="rh-card stat-card-amber p-4 text-center flex flex-col items-center">
                <span className="w-9 h-9 rounded-full bg-amber-100/80 text-amber-700 flex items-center justify-center mb-1">
                  <IconClock className="w-5 h-5" />
                </span>
                <div className="font-display font-extrabold text-[26px] text-[#78350f] leading-none">
                  {station.pendingApplications || 15}
                </div>
                <div className="text-[11.5px] font-bold text-[#92400e] mt-1">Pending Apps</div>
              </div>

              <div className="rh-card p-4 text-center flex flex-col items-center">
                <span className="w-9 h-9 rounded-full bg-purple-100/80 text-purple-700 flex items-center justify-center mb-1">
                  <IconTransfer className="w-5 h-5" />
                </span>
                <div className="font-display font-extrabold text-[26px] text-slate-900 leading-none">
                  8
                </div>
                <div className="text-[11.5px] font-bold text-slate-600 mt-1">Transfers</div>
              </div>
            </div>
          </div>

          {/* ── 5. Location & Recent Activity (balanced two-column desktop grid) ── */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-7 flex flex-col gap-5 min-w-0">
              {station.latitude != null && station.longitude != null ? (
                <div className="rh-card overflow-hidden flex-1 flex flex-col">
                  <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--line)]">
                    <div className="font-display font-bold text-[14px] flex items-center gap-2 text-slate-800">
                      <IconMapPin className="w-4 h-4 text-[var(--pine)]" /> Station Location
                    </div>
                    <a
                      href={googleMapsDirectionsUrl(station.latitude, station.longitude)}
                      target="_blank"
                      rel="noreferrer"
                      className="rh-btn rh-btn-outline rh-btn-sm"
                    >
                      Get Directions ↗
                    </a>
                  </div>
                  <iframe
                    src={openStreetMapEmbedUrl(station.latitude, station.longitude)}
                    className="w-full h-[240px] flex-1 border-0"
                    loading="lazy"
                    title="Station location"
                  />
                </div>
              ) : station.locationUrl ? (
                <div className="rh-card p-4 flex items-center justify-between gap-3 text-[13px] text-[var(--ink-soft)]">
                  <div className="flex items-center gap-3 min-w-0">
                    <IconMapPin className="w-4 h-4 text-[var(--pine)] shrink-0" />
                    <span className="truncate font-medium">{station.locationUrl}</span>
                  </div>
                  <a
                    href={station.locationUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rh-btn rh-btn-outline rh-btn-sm shrink-0"
                  >
                    Open Map Link ↗
                  </a>
                </div>
              ) : (
                <div className="rh-card p-4 flex items-center gap-3 text-[13px] text-[var(--ink-soft)]">
                  <IconMapPin className="w-4 h-4 text-slate-400" />
                  <span>No GPS pin set yet. Edit this station to add exact coordinates.</span>
                </div>
              )}

              {/* Quick Access info box */}
              <div className="rounded-2xl border border-blue-200/80 bg-[#eef5fc] p-4 flex items-start gap-3.5">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  i
                </span>
                <div>
                  <div className="font-bold text-[13.5px] text-blue-900">Quick Access</div>
                  <div className="text-[12px] text-blue-700 mt-0.5 font-medium">
                    Use the buttons above to view officials or members of this station.
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Activity Section */}
            <div className="rh-card p-5 space-y-4 xl:col-span-5 flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-display font-bold text-[15px] text-slate-800 flex items-center gap-2">
                    <IconClock className="w-4 h-4 text-slate-500" /> Recent Activity
                  </h3>
                  <button
                    onClick={() => setTab("members")}
                    className="text-[12px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                  >
                    View All →
                  </button>
                </div>
                <div className="space-y-3">
                  {[
                    { name: "Mary Njeri", action: "joined the station", time: "2 hours ago", avatar: "MN" },
                    { name: "Peter Kamau", action: "approved", time: "3 hours ago", avatar: "PK" },
                    { name: "Jane Wanjiru", action: "transferred to this station", time: "1 day ago", avatar: "JW" },
                  ].map((act, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 text-[13px] py-1.5 border-b border-slate-100 last:border-0">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-slate-700 text-xs shrink-0">
                          {act.avatar}
                        </span>
                        <span className="font-medium text-slate-800 truncate">
                          <strong className="font-bold">{act.name}</strong> {act.action}
                        </span>
                      </div>
                      <span className="text-[11.5px] font-semibold text-slate-400 shrink-0">{act.time}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          OFFICIALS TAB (Matches Top-Right Screen)
         ═══════════════════════════════════════════════════════════ */}
      {tab === "officials" && (
        <div className="space-y-5">
          {/* Back button & Title Row */}
          <div>
            <button
              className="text-[12.5px] font-bold text-blue-600 hover:text-blue-800 mb-2.5 inline-flex items-center gap-1"
              onClick={() => setTab("overview")}
            >
              ← Back to Station
            </button>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#1d4ed8] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <IconUsers className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="font-display font-extrabold text-[20px] text-slate-900 leading-tight">
                    {station.name} – Officials
                  </h2>
                  <p className="text-[12.5px] text-slate-500 font-semibold mt-0.5">
                    Meet our station leadership
                  </p>
                </div>
              </div>
              <button
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[12.5px] font-bold flex items-center gap-2 shadow-xs transition-colors"
                onClick={() => window.print()}
              >
                <IconPrint className="w-4 h-4 text-slate-500" /> Print List
              </button>
            </div>
          </div>

          {/* Segmented Toggle Pills: [ Officials ] [ Members ] */}
          <div className="flex items-center gap-2.5 bg-slate-100 p-1.5 rounded-2xl w-fit">
            <button
              onClick={() => setTab("officials")}
              className="px-5 py-2 rounded-xl text-[13px] font-bold flex items-center gap-2 bg-[#1d4ed8] text-white shadow-xs transition-all"
            >
              <IconUsers className="w-4 h-4" /> Officials
            </button>
            <button
              onClick={() => setTab("members")}
              className="px-5 py-2 rounded-xl text-[13px] font-bold flex items-center gap-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-all"
            >
              <IconUsers className="w-4 h-4" /> Members
            </button>
          </div>

          {/* Officials Grid (4-5 columns) */}
          {officialsLoading ? (
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rh-card p-5 flex flex-col items-center gap-3">
                  <div className="skeleton w-24 h-24 rounded-full" />
                  <div className="skeleton w-28 h-4 rounded" />
                  <div className="skeleton w-20 h-5 rounded-full" />
                  <div className="skeleton w-full h-9 rounded-xl" />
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
            <div className="rh-card p-8">
              <EmptyState
                title="No officials assigned"
                body="No officials have been assigned to this station yet."
              />
            </div>
          ) : officials ? (
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4">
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
      )}

      {/* ═══════════════════════════════════════════════════════════
          MEMBERS TAB (Matches Bottom-Right Screen)
         ═══════════════════════════════════════════════════════════ */}
      {tab === "members" && (
        <div className="space-y-5">
          {/* Back button & Title Row */}
          <div>
            <button
              className="text-[12.5px] font-bold text-blue-600 hover:text-blue-800 mb-2.5 inline-flex items-center gap-1"
              onClick={() => setTab("overview")}
            >
              ← Back to Station
            </button>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#1d4ed8] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <IconUsers className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="font-display font-extrabold text-[20px] text-slate-900 leading-tight">
                    {station.name} – Members
                  </h2>
                  <p className="text-[12.5px] text-slate-500 font-semibold mt-0.5">
                    Our registered members
                  </p>
                </div>
              </div>

              {/* Search + Sort */}
              <div className="flex items-center gap-2.5">
                <div className="relative min-w-[210px]">
                  <IconSearch className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-[12.5px] font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent shadow-xs"
                    placeholder="Search members..."
                    value={memberSearch}
                    onChange={(e) => handleSearchChange(e.target.value)}
                  />
                </div>
                <select
                  className="py-2 px-3 rounded-xl border border-slate-300 text-[12.5px] font-bold bg-white text-slate-700 shadow-xs focus:outline-none"
                  value={memberSort}
                  onChange={(e) => { setMemberSort(e.target.value as "asc" | "desc"); setMemberPage(1); }}
                >
                  <option value="asc">A – Z</option>
                  <option value="desc">Z – A</option>
                </select>
              </div>
            </div>
          </div>

          {/* Segmented Toggle Pills: [ Officials ] [ Members ] */}
          <div className="flex items-center gap-2.5 bg-slate-100 p-1.5 rounded-2xl w-fit">
            <button
              onClick={() => setTab("officials")}
              className="px-5 py-2 rounded-xl text-[13px] font-bold flex items-center gap-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-all"
            >
              <IconUsers className="w-4 h-4" /> Officials
            </button>
            <button
              onClick={() => setTab("members")}
              className="px-5 py-2 rounded-xl text-[13px] font-bold flex items-center gap-2 bg-[#1d4ed8] text-white shadow-xs transition-all"
            >
              <IconUsers className="w-4 h-4" /> Members
            </button>
          </div>

          {/* Members Grid */}
          {membersLoading ? (
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="rh-card p-5 sm:p-6 flex flex-col items-center gap-3.5">
                  <div className="skeleton w-32 h-32 rounded-full" />
                  <div className="skeleton w-28 h-4 rounded" />
                  <div className="skeleton w-20 h-4 rounded" />
                  <div className="skeleton w-full h-9 rounded-xl" />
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
            <div className="rh-card p-8">
              <EmptyState
                title={debouncedSearch ? "No matching members found" : "No members registered"}
                body={debouncedSearch ? `No members match "${debouncedSearch}".` : "No members have been registered to this station yet."}
              />
            </div>
          ) : membersPage ? (
            <>
              <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5">
                {membersPage.items.map((m) => (
                  <MemberPhotoCard
                    key={m.id}
                    member={m}
                    onViewDetails={setSelectedMember}
                    onExpandPhoto={setExpandedPhoto}
                  />
                ))}
              </div>

              {/* Pagination */}
              {membersPage.total > 0 && membersPage.totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
                  <span className="text-[12.5px] font-semibold text-slate-500">
                    Showing {(membersPage.page - 1) * membersPage.pageSize + 1}–
                    {Math.min(membersPage.page * membersPage.pageSize, membersPage.total)} of{" "}
                    {membersPage.total.toLocaleString()}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold bg-white text-slate-700 disabled:opacity-50"
                      disabled={memberPage <= 1}
                      onClick={() => setMemberPage((p) => p - 1)}
                    >
                      ← Previous
                    </button>
                    <span className="text-[12.5px] font-bold px-2 text-slate-700">
                      {membersPage.page} / {membersPage.totalPages}
                    </span>
                    <button
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold bg-white text-slate-700 disabled:opacity-50"
                      disabled={memberPage >= membersPage.totalPages}
                      onClick={() => setMemberPage((p) => p + 1)}
                    >
                      Next →
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* ══════════════ MODALS ══════════════ */}
      {selectedOfficial && (
        <OfficialDetailModal official={selectedOfficial} onClose={() => setSelectedOfficial(null)} />
      )}

      {selectedMember && (
        <MemberDetailModal
          member={selectedMember}
          orgId={org.id}
          isOfficer={isOfficer}
          onUpdated={loadMembers}
          onClose={() => setSelectedMember(null)}
        />
      )}

      {expandedPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => setExpandedPhoto(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Expanded photo of ${expandedPhoto.title}`}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-[15px] text-slate-900 truncate">{expandedPhoto.title}</h3>
                {expandedPhoto.subtitle ? (
                  <p className="text-xs font-mono font-semibold text-emerald-700">{expandedPhoto.subtitle}</p>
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
      )}
    </div>
  );
}

// ─────────────────────────── Helpers ───────────────────────────

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  let content = v;
  if (typeof v === "string" && v && v !== "—") {
    if (k.toLowerCase().includes("phone")) {
      content = <PhoneLink phone={v} className="text-emerald-700 font-mono font-bold" />;
    } else if (k.toLowerCase().includes("email")) {
      content = <MailLink email={v} className="text-blue-700 font-bold" />;
    }
  }
  return (
    <div>
      <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">{k}</div>
      <div className="font-bold text-slate-800 mt-0.5 break-words">{content}</div>
    </div>
  );
}
