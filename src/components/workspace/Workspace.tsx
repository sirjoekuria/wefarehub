"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  IconDash, IconUsers, IconInbox, IconStages, IconForm, IconReport, IconCog,
  IconBell, IconLogout, IconBike, IconCard, IconWarn, IconChevron, IconMenu, IconX, IconShield,
  IconTransfer, IconMegaphone, IconBriefcase, IconHome,
} from "@/components/icons";
import { StatusPill, fmtDate } from "@/components/rh-ui";
import type { Ctx } from "./ctx";
import { SuspendedCard, type SubInfo } from "./SuspendedCard";
import { Dashboard } from "./Dashboard";
import { Members } from "./Members";
import { Applications } from "./Applications";
import { Stations } from "./Stations";
import { Fields } from "./Fields";
import { Reports } from "./Reports";
import { Settings } from "./Settings";
import { VerifyTab } from "./VerifyTab";

export type OrgInit = {
  id: number; name: string; slug: string; code: string; motto: string | null; logoUrl: string | null;
  primaryColor: string; secondaryColor: string; accentColor: string; county: string | null;
  location: string | null; phone: string | null; email: string | null; registrationNumber: string | null;
  description: string | null; status: string; formVersion: number;
};
export type WorkspaceInitial = {
  user: { id: number; email: string; fullName: string; platformRole: string | null; avatarUrl?: string | null };
  org: OrgInit;
  role: "owner" | "admin" | "secretary" | "treasurer" | null;
  chairStationId: number | null;
  chairStationName: string | null;
};

type Tab =
  | "dashboard"
  | "stations"
  | "members"
  | "applications"
  | "transfers"
  | "reports"
  | "announcements"
  | "settings"
  | "verify"
  | "fields";

export function Workspace({ initial }: { initial: WorkspaceInitial }) {
  const router = useRouter();
  // org held in state so theme/branding changes re-skin the shell instantly
  const [org, setOrg] = useState<OrgInit>(initial.org);
  const { role, user, chairStationId, chairStationName } = initial;
  const isChair = role === null;
  const isOfficer = role === "owner" || role === "admin";

  const [tab, setTab] = useState<Tab>("stations");
  const [openStationId, setOpenStationId] = useState<number | null>(null);
  const [stations, setStations] = useState<{ id: number; name: string }[]>([]);
  // Safety: always ensure stations is a plain array regardless of API shape
  const safeStations = Array.isArray(stations) ? stations : [];
  const [stationFilter, setStationFilter] = useState<number | "all">("all");
  const [me, setMe] = useState<{ orgs: { orgId: number; name: string; slug: string; role: string }[]; chairStations: { orgSlug: string; orgName: string; stationName: string }[] } | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [notifs, setNotifs] = useState<{ id: number; title: string; body: string | null; readAt: string | null }[]>([]);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initial.user.avatarUrl ?? null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sub, setSub] = useState<SubInfo | null>(null);
  const [pendingApps, setPendingApps] = useState(0);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  async function onAvatarFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError("");
    if (!file.type.startsWith("image/")) {
      setAvatarError("Please choose an image file (JPG, PNG, or WEBP).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError("Photo is too large — maximum 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      setAvatarBusy(true);
      try {
        const res = await fetch("/api/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ avatarUrl: dataUrl }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAvatarError(data?.error || "Failed to upload photo.");
          return;
        }
        setAvatarFailed(false);
        setAvatarUrl(data.avatarUrl ?? dataUrl);
      } catch {
        setAvatarError("Network error while uploading photo.");
      } finally {
        setAvatarBusy(false);
      }
    };
    reader.onerror = () => setAvatarError("Could not read that image file.");
    reader.readAsDataURL(file);
  }

  async function removeAvatar() {
    setAvatarBusy(true);
    setAvatarError("");
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: null }),
      });
      if (res.ok) {
        setAvatarUrl(null);
        setAvatarFailed(false);
      }
    } finally {
      setAvatarBusy(false);
    }
  }

  // subscription state drives the hard suspension gate
  useEffect(() => {
    fetch(`/api/org/dashboard?orgId=${org.id}`)
      .then((r) => r.json())
      .then((d) => {
        setSub(d?.subscription ?? null);
        setPendingApps(Number(d?.stats?.pendingApplications ?? 0));
      })
      .catch(() => {
        setSub(null);
        setPendingApps(0);
      });
  }, [org.id, refreshKey]);

  const suspended = !!sub && ["suspended", "cancelled", "expired"].includes(sub.status);

  useEffect(() => {
    fetch(`/api/me`).then((r) => r.json()).then((d) => setMe({ orgs: d.orgs ?? [], chairStations: d.chairStations ?? [] })).catch(() => {});
    if (!isChair)
      fetch(`/api/stations?orgId=${org.id}`)
        .then((r) => r.json())
        .then((d: unknown) => setStations(Array.isArray(d) ? (d as { id: number; name: string }[]) : []))
        .catch(() => {});
  }, [org.id, isChair]);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((d: unknown) => setNotifs(Array.isArray(d) ? (d as { id: number; title: string; body: string | null; readAt: string | null }[]) : []))
      .catch(() => {});
  }, [tab, refreshKey]);

  const unread = notifs.filter((n) => !n.readAt).length;

  const nav: { id: Tab; label: string; icon: (p: { className?: string }) => React.ReactElement; show: boolean; badge?: number | string }[] = useMemo(
    () => [
      { id: "dashboard", label: isChair ? `My station — ${chairStationName ?? ""}` : "Dashboard", icon: IconHome, show: true },
      { id: "stations", label: "Pickup Stations", icon: IconStages, show: !isChair },
      { id: "members", label: "Members", icon: IconUsers, show: true },
      { id: "applications", label: "Applications", icon: IconInbox, show: true, badge: pendingApps > 0 ? pendingApps : undefined },
      { id: "transfers", label: "Transfers", icon: IconTransfer, show: true },
      { id: "reports", label: "Reports", icon: IconReport, show: true },
      { id: "announcements", label: "Announcements", icon: IconMegaphone, show: true },
      { id: "settings", label: "Settings", icon: IconCog, show: isOfficer },
    ],
    [isChair, isOfficer, chairStationName, pendingApps],
  );

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const ctx: Ctx = {
    org,
    role,
    user,
    chairStationId,
    chairStationName,
    stationFilter,
    setStationFilter,
    refreshKey,
    refresh,
    isChair,
    isOfficer,
  };

  function pickTab(t: Tab) {
    if (t !== "stations") setOpenStationId(null);
    setTab(t);
    setMenuOpen(false);
    setSwitchOpen(false);
    setBellOpen(false);
    setProfileOpen(false);
  }

  const sidebarBg = org.secondaryColor || "#0b1222";
  const sidebarPrimary = org.primaryColor || "#177245";
  const sidebarAccent = org.accentColor || "#F5B301";

  const sidebarContent = (
    <div className="flex flex-col h-full text-white transition-colors duration-300" style={{ backgroundColor: sidebarBg }}>
      {/* ── Brand Header ── */}
      <div className="p-5 pb-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-lg shrink-0"
            style={{ background: `linear-gradient(135deg, ${sidebarPrimary}, ${sidebarAccent})` }}
          >
            <IconBike className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-extrabold text-[17px] tracking-tight leading-none text-white">
              RiderHub <span style={{ color: sidebarAccent }}>360</span>
            </div>
            <div className="text-[11px] font-semibold italic mt-1 tracking-wide" style={{ color: sidebarAccent }}>
              Ride • Connect • Prosper
            </div>
          </div>
        </div>

        {user.platformRole === "super_admin" ? (
          <Link
            href="/platform"
            className="w-full mt-4 bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center gap-1.5 border border-white/20 text-[11.5px] py-2 rounded-xl transition-colors"
          >
            <span className="shrink-0 flex items-center" style={{ color: sidebarAccent }}>
              <IconShield className="w-3.5 h-3.5" />
            </span>
            <span>Super Admin Console</span>
          </Link>
        ) : null}

        {/* ── Navigation Menu Items ── */}
        <nav className="mt-5 space-y-1">
          {nav.filter((n) => n.show).map((n) => {
            const active = tab === n.id;
            return (
              <button
                key={n.id}
                className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-[13.5px] transition-all text-left ${
                  active
                    ? "text-white font-bold shadow-md"
                    : "text-slate-300 hover:text-white hover:bg-white/10 font-medium"
                }`}
                style={active ? { background: `linear-gradient(90deg, ${sidebarPrimary}, ${sidebarAccent})` } : undefined}
                onClick={() => pickTab(n.id)}
              >
                <n.icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
                <span className="truncate flex-1">{n.label}</span>
                {n.badge ? (
                  <span className="bg-red-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full shrink-0 leading-none shadow-xs">
                    {n.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* ── Bottom Section: Logout Button ── */}
      <div className="mt-auto border-t border-white/10 p-4">
        <button
          onClick={logout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors text-[13.5px] font-semibold"
        >
          <IconLogout className="w-4 h-4 text-slate-400" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)]"
      style={
        {
          "--org-primary": sidebarPrimary,
          "--org-secondary": sidebarBg,
          "--org-accent": sidebarAccent,
        } as React.CSSProperties
      }
    >
      {/* desktop sidebar */}
      <aside className="hidden lg:flex relative flex-col min-h-screen sticky top-0 h-screen shadow-2xl z-20">
        {sidebarContent}
      </aside>

      {/* mobile drawer */}
      {menuOpen ? (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[270px] max-w-[85vw] flex flex-col shadow-2xl z-10">
            <div className="flex justify-end p-2 transition-colors duration-300" style={{ backgroundColor: sidebarBg }}>
              <button className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10" onClick={() => setMenuOpen(false)} aria-label="Close menu">
                <IconX className="w-5 h-5" />
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* main content area */}
      <div className="min-w-0 flex flex-col min-h-screen">
        {/* Top Header bar matching design */}
        <header className="h-[60px] border-b border-slate-200/80 bg-white/85 backdrop-blur-xl sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6 lg:px-8 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)]">
          {/* Left: Hamburger menu + Association selector dropdown */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
            >
              <IconMenu className="w-5 h-5" />
            </button>

            {/* Association Dropdown Selector */}
            <div className="relative">
              <button
                className="flex items-center gap-2 text-slate-900 hover:text-slate-700 transition-colors py-1.5 px-2 rounded-lg hover:bg-slate-50"
                onClick={() => {
                  setSwitchOpen((v) => !v);
                  setBellOpen(false);
                  setProfileOpen(false);
                }}
                aria-label="Select association"
              >
                <span className="font-display font-extrabold text-[15px] sm:text-[16px] truncate max-w-[200px] sm:max-w-[320px]">
                  {org.name || "Githurai Kimwi Association"}
                </span>
                <IconChevron className="w-3.5 h-3.5 rotate-90 text-slate-400 shrink-0" />
              </button>

              {switchOpen ? (
                <div className="absolute left-0 top-11 w-72 !max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-slate-200 shadow-2xl z-40 p-2 space-y-1">
                  {me?.orgs.map((o) => (
                    <button
                      key={o.orgId}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-colors ${
                        o.orgId === org.id ? "bg-blue-50 text-blue-900" : "hover:bg-slate-100 text-slate-800"
                      }`}
                      onClick={() => {
                        setSwitchOpen(false);
                        router.push(`/w/${o.slug}`);
                      }}
                    >
                      <span className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 text-[12px] font-bold flex items-center justify-center shrink-0">
                        {o.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-bold truncate">{o.name}</span>
                        <span className="block text-[10.5px] uppercase font-semibold text-slate-400">{o.role}</span>
                      </span>
                    </button>
                  ))}
                  {user.platformRole ? (
                    <button
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left hover:bg-slate-100 text-slate-800 transition-colors"
                      onClick={() => {
                        setSwitchOpen(false);
                        router.push("/platform");
                      }}
                    >
                      <IconShield className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-[13px] font-bold">Platform admin</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Right: Notifications & Admin Profile */}
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            {/* Bell Notifications */}
            <div className="relative">
              <button
                className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
                onClick={() => {
                  setBellOpen((v) => !v);
                  setSwitchOpen(false);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
              >
                <IconBell className="w-5 h-5 text-slate-700" />
                {unread > 0 ? (
                  <span className="absolute top-1 right-1 min-w-[17px] h-[17px] rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center px-1 leading-none shadow-xs">
                    {unread}
                  </span>
                ) : null}
              </button>

              {bellOpen ? (
                <div className="absolute right-0 top-11 w-80 !max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-slate-200 shadow-2xl z-40 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
                    <div className="font-bold text-[13.5px] text-slate-900">Notifications</div>
                    <button
                      className="text-[11.5px] font-bold text-blue-600 hover:underline"
                      onClick={async () => {
                        await fetch("/api/notifications", { method: "POST" });
                        setNotifs((n) => n.map((x) => ({ ...x, readAt: new Date().toISOString() })));
                      }}
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {notifs.length === 0 ? (
                      <div className="p-5 text-[12.5px] text-slate-400 font-semibold text-center">No new notifications.</div>
                    ) : (
                      notifs.slice(0, 10).map((n) => (
                        <div key={n.id} className={`px-4 py-3 border-b border-slate-100 last:border-0 ${n.readAt ? "opacity-60" : ""}`}>
                          <div className="text-[12.5px] font-bold text-slate-800">{n.title}</div>
                          {n.body ? <div className="text-[12px] text-slate-500 mt-0.5">{n.body}</div> : null}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Admin Avatar Profile */}
            <div className="relative pl-2 sm:pl-3 border-l border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setBellOpen(false);
                  setSwitchOpen(false);
                }}
                className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 hover:bg-slate-100 transition-colors text-left"
                aria-label="Open account menu"
                aria-expanded={profileOpen}
              >
                <div className="w-9 h-9 rounded-full bg-[#1e40af] overflow-hidden ring-2 ring-slate-100 shrink-0 flex items-center justify-center text-xs font-bold text-white">
                  {avatarUrl && !avatarFailed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrl}
                      alt={user.fullName || "Admin"}
                      onError={() => setAvatarFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>
                      {(user.fullName || "Admin")
                        .split(" ")
                        .map((s) => s[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-[13px] font-bold text-slate-900 truncate max-w-[140px]">
                    {user.fullName || "Admin"}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-400 truncate max-w-[140px]">
                    {isChair
                      ? `Chair · ${chairStationName ?? "Station"}`
                      : role === "owner"
                      ? "Association Owner"
                      : role === "admin"
                      ? "Association Admin"
                      : (role ?? "Association Admin")}
                  </div>
                </div>
                <IconChevron className="w-3.5 h-3.5 rotate-90 text-slate-400 hidden sm:block shrink-0" />
              </button>

              {profileOpen ? (
                <div className="absolute right-0 top-12 w-64 !max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-slate-200 shadow-2xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
                    <div className="font-bold text-[13.5px] text-slate-900 truncate">
                      {user.fullName || "Admin"}
                    </div>
                    <div className="text-[11.5px] text-slate-500 truncate">{user.email}</div>
                    <div className="mt-1.5 inline-block rounded-full bg-blue-50 text-blue-700 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide">
                      {isChair ? `Chair · ${chairStationName ?? "Station"}` : role ?? "Admin"}
                    </div>
                  </div>

                  <div className="p-1.5 space-y-0.5">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={onAvatarFileChange}
                    />
                    <button
                      type="button"
                      disabled={avatarBusy}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                      onClick={() => avatarInputRef.current?.click()}
                    >
                      <IconUsers className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>{avatarBusy ? "Uploading photo…" : avatarUrl ? "Change Profile Photo" : "Upload Profile Photo"}</span>
                    </button>
                    {avatarUrl ? (
                      <button
                        type="button"
                        disabled={avatarBusy}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                        onClick={removeAvatar}
                      >
                        <IconX className="w-4 h-4 shrink-0" />
                        <span>Remove Photo</span>
                      </button>
                    ) : null}
                    {avatarError ? (
                      <div className="px-3 py-1.5 text-[11.5px] font-semibold text-rose-600">{avatarError}</div>
                    ) : null}
                    {isOfficer ? (
                      <button
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        onClick={() => pickTab("settings")}
                      >
                        <IconCog className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>Association Settings</span>
                      </button>
                    ) : null}
                    {user.platformRole === "super_admin" ? (
                      <button
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        onClick={() => {
                          setProfileOpen(false);
                          router.push("/platform");
                        }}
                      >
                        <IconShield className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Super Admin Console</span>
                      </button>
                    ) : null}
                    <Link
                      href="/"
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                      onClick={() => setProfileOpen(false)}
                    >
                      <IconCard className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>RiderHub Home</span>
                    </Link>
                  </div>

                  <div className="border-t border-slate-100 p-1.5">
                    <button
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13px] font-bold text-red-600 hover:bg-red-50 transition-colors"
                      onClick={() => {
                        setProfileOpen(false);
                        logout();
                      }}
                    >
                      <IconLogout className="w-4 h-4 shrink-0" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* Main Workspace Body */}
        <main className="p-4 sm:p-6 lg:px-8 w-full flex-1" onClick={() => {
          if (bellOpen) setBellOpen(false);
          if (switchOpen) setSwitchOpen(false);
          if (profileOpen) setProfileOpen(false);
        }}>
          {suspended && sub ? (
            <SuspendedCard orgName={org.name} sub={sub} onRetry={refresh} />
          ) : (
            <>
              {tab === "dashboard" && (
                <Dashboard {...ctx} onStationClick={(id) => { setOpenStationId(id); setTab("stations"); }} />
              )}
              {tab === "stations" && (
                <Stations {...ctx} initialStationId={openStationId} onClearInitialStation={() => setOpenStationId(null)} />
              )}
              {tab === "members" && <Members {...ctx} />}
              {tab === "applications" && <Applications {...ctx} />}
              {tab === "transfers" && <Reports {...ctx} />}
              {tab === "reports" && <Reports {...ctx} />}
              {tab === "announcements" && <Reports {...ctx} />}
              {tab === "settings" && (
                <Settings {...ctx} onOrgColors={(c) => setOrg((o) => ({ ...o, ...c }))} />
              )}
              {tab === "verify" && <VerifyTab {...ctx} />}
              {tab === "fields" && <Fields {...ctx} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function SubBadge({ sub }: { sub: SubInfo | null }) {
  if (!sub) return null;
  const warn = sub.status !== "active";
  return (
    <span
      className="rh-pill"
      style={
        warn
          ? { background: "var(--amber-soft)", color: "#8a6400" }
          : { background: "var(--pine-soft)", color: "var(--pine-deep)" }
      }
      title={sub.currentPeriodEnd ? `Renews ${fmtDate(sub.currentPeriodEnd)}` : ""}
    >
      <span className="dot" />
      {sub.planName ?? "No plan"} · {sub.status.replace(/_/g, " ")}
      {warn ? <IconWarn className="w-3.5 h-3.5" /> : null}
    </span>
  );
}
