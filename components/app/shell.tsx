"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as DM from "@radix-ui/react-dropdown-menu";
import * as Popover from "@radix-ui/react-popover";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BarChart3, Building2, CalendarCheck, CloudOff, LayoutGrid, Plus, RefreshCw, Search, Settings, Shield, Users } from "lucide-react";
import { toast } from "sonner";
import { Logo, LogoMark } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { cn, errorMessage } from "@/lib/utils";
import { formatRelative } from "@/lib/time";
import { supabaseBrowser } from "@/lib/supabase/client";
import { onQueueChange, syncQueue } from "@/lib/offline-queue";
import { useWorkspace } from "./workspace";
import { useLeadForm } from "./lead-form";
import { CommandPalette } from "./command-palette";

const NAV = [
  { href: "/app", key: "today", icon: CalendarCheck, exact: true },
  { href: "/app/leads", key: "leads", icon: Users },
  { href: "/app/competitors", key: "competitors", icon: Building2 },
  { href: "/app/reports", key: "reports", icon: BarChart3 },
  { href: "/app/settings", key: "settings", icon: Settings },
] as const;

function isActive(path: string, href: string, exact?: boolean) {
  return exact ? path === href : path === href || path.startsWith(href + "/");
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const t = useTranslations("nav");
  const { ws, me, readOnly } = useWorkspace();
  const { openCreate } = useLeadForm();
  const [paletteOpen, setPaletteOpen] = React.useState(false);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-dvh bg-paper">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">Skip to content</a>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-line bg-paper lg:flex" aria-label="Main navigation">
        <Link href="/app" className="flex h-16 items-center px-5" aria-label="Connex home"><Logo /></Link>
        <nav className="flex-1 space-y-0.5 px-3 py-2">
          {NAV.map((n) => {
            const active = isActive(path, n.href, "exact" in n ? n.exact : false);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={cn("flex h-11 items-center gap-3 rounded-[5px] px-3 text-[14px] font-semibold transition-colors",
                  active ? "bg-ink text-paper" : "text-ink hover:bg-wash")}>
                <n.icon className="size-[18px]" aria-hidden />
                {t(n.key)}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-line px-5 py-4 text-xs text-mute">
          <p className="truncate font-semibold text-ink">{ws.name}</p>
          <p className="capitalize">{ws.role}{ws.is_demo ? " · demo" : ""}</p>
          {me.is_platform_admin && <Link href="/admin" className="mt-2 inline-flex items-center gap-1 font-semibold text-red"><Shield className="size-3.5" aria-hidden />Admin console</Link>}
        </div>
      </aside>

      <div className="lg:pl-[232px]">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-paper/95 px-4 backdrop-blur md:h-16 md:px-6">
          <Link href="/app" className="lg:hidden" aria-label="Connex home"><LogoMark /></Link>
          <button type="button" onClick={() => setPaletteOpen(true)}
            className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-[5px] border border-line bg-wash px-3 text-left text-sm text-mute hover:border-ink/30 md:max-w-md"
            aria-label="Search leads, agencies and locations" data-testid="search-trigger">
            <Search className="size-4 shrink-0" aria-hidden />
            <span className="truncate">Search leads, phone, agencies…</span>
            <kbd className="ml-auto hidden rounded border border-line bg-paper px-1.5 text-[11px] font-medium md:inline">⌘K</kbd>
          </button>
          <SyncChip />
          {!readOnly && (
            <Button className="hidden md:inline-flex" onClick={() => openCreate()} data-testid="add-lead">
              <Plus className="size-4" aria-hidden /> {t("addLead")}
            </Button>
          )}
          <NotificationsBell />
          <AvatarMenu />
        </header>
        {readOnly && (
          <div role="status" className="border-b border-red/30 bg-[#fff6f5] px-4 py-2 text-center text-sm md:px-6">
            <strong>Read-only:</strong> this workspace&apos;s access {ws.expired ? `expired${ws.valid_until ? ` on ${ws.valid_until}` : ""}` : "is paused"}. You can view and export data. Contact Connex to renew.
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-5 md:px-6 lg:pb-12">{children}</main>
      </div>

      {/* Mobile bottom bar: Today, Leads, [+], Competitors, Reports, Settings */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper lg:hidden" aria-label="Main navigation">
        <div className="grid h-16 grid-cols-6">
          {NAV.map((n, i) => {
            const active = isActive(path, n.href, "exact" in n ? n.exact : false);
            return (
              <React.Fragment key={n.href}>
                {i === 2 && (
                  <div className="flex items-start justify-center">
                    {!readOnly && (
                      <button type="button" onClick={() => openCreate()} aria-label={t("addLead")} data-testid="fab-add-lead"
                        className="-mt-5 flex size-14 items-center justify-center rounded-full bg-red text-paper shadow-lg ring-4 ring-paper hover:bg-red-hover">
                        <Plus className="size-7" aria-hidden />
                      </button>
                    )}
                  </div>
                )}
                <Link href={n.href} aria-current={active ? "page" : undefined}
                  className={cn("flex min-w-0 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold", active ? "text-ink" : "text-mute")}>
                  <n.icon className={cn("size-5", active && "text-red")} aria-hidden />
                  <span className="max-w-full truncate px-0.5">{t(n.key)}</span>
                </Link>
              </React.Fragment>
            );
          })}
        </div>
      </nav>
      <CommandPalette key={paletteOpen ? "open" : "closed"} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

function SyncChip() {
  const [n, setN] = React.useState(0);
  const online = React.useSyncExternalStore(
    (cb) => { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; },
    () => navigator.onLine,
    () => true,
  );
  const qc = useQueryClient();
  React.useEffect(() => {
    const off = onQueueChange(setN);
    const announced = new WeakSet<object>();
    const sync = async () => {
      const r = await syncQueue();
      if (announced.has(r)) return; // single-flight: several callers share one result
      announced.add(r);
      if (r.synced) {
        toast.success(`Synced ${r.synced} offline change${r.synced > 1 ? "s" : ""}`);
        void qc.invalidateQueries();
      }
      r.failed.forEach((f) => toast.error(`An offline change couldn't be saved: ${f.error}`));
    };
    const goOnline = () => { void sync(); };
    window.addEventListener("online", goOnline);
    void sync();
    const iv = setInterval(() => navigator.onLine && void sync(), 30_000);
    return () => { off(); window.removeEventListener("online", goOnline); clearInterval(iv); };
  }, [qc]);
  if (online && n === 0) return null;
  return (
    <span role="status" className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] px-2 text-xs font-semibold", online ? "bg-wash" : "bg-ink text-paper")} data-testid="sync-chip">
      {online ? <RefreshCw className="size-3.5 animate-spin" aria-hidden /> : <CloudOff className="size-3.5" aria-hidden />}
      {online ? `Syncing ${n} change${n === 1 ? "" : "s"}` : n ? `Offline · ${n} to sync` : "Offline"}
    </span>
  );
}

type Notification = { id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string; kind: string };

function NotificationsBell() {
  const { orgId, me } = useWorkspace();
  const router = useRouter();
  const sb = supabaseBrowser();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["notifications", orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.from("notifications").select("id,title,body,link,read_at,created_at,kind").eq("org_id", orgId).eq("user_id", me.user_id).order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return data as Notification[];
    },
  });
  const unread = (q.data ?? []).filter((n) => !n.read_at).length;
  async function markAll() {
    const ids = (q.data ?? []).filter((n) => !n.read_at).map((n) => n.id);
    if (!ids.length) return;
    const { error } = await sb.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
    if (error) toast.error(errorMessage(error));
    void qc.invalidateQueries({ queryKey: ["notifications", orgId] });
  }
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative">
          <Bell className="size-5" aria-hidden />
          {unread > 0 && <span className="tabular absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red px-1 text-[10px] font-bold text-paper">{unread > 9 ? "9+" : unread}</span>}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 w-[min(360px,calc(100vw-24px))] rounded-[6px] border border-line bg-paper shadow-xl">
          <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            <button type="button" className="text-xs font-semibold underline-offset-4 hover:underline" onClick={markAll}>Mark all read</button>
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {q.isLoading && <li className="px-4 py-6 text-sm text-mute">Loading…</li>}
            {q.data?.length === 0 && <li className="px-4 py-6 text-center text-sm text-mute">You&apos;re all caught up.</li>}
            {q.data?.map((n) => (
              <li key={n.id}>
                <button type="button" className={cn("flex w-full gap-3 px-4 py-3 text-left hover:bg-wash", !n.read_at && "bg-[#fffaf9]")}
                  onClick={async () => {
                    if (!n.read_at) await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
                    void qc.invalidateQueries({ queryKey: ["notifications", orgId] });
                    if (n.link) router.push(n.link);
                  }}>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-red")} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{n.title}</span>
                    {n.body && <span className="block truncate text-xs text-mute">{n.body}</span>}
                    <span className="block text-xs text-mute-2">{formatRelative(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <PushOptIn />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PushOptIn() {
  const { orgId, me } = useWorkspace();
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [state, setState] = React.useState<"unsupported" | "default" | "granted" | "denied">(() => {
    if (typeof window === "undefined" || !key || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
    return Notification.permission as "default" | "granted" | "denied";
  });
  if (!key || state === "unsupported" || state === "granted") return null;
  if (state === "denied") return <p className="border-t border-line-soft px-4 py-3 text-xs text-mute">Browser notifications are blocked for this site.</p>;
  return (
    <div className="border-t border-line-soft px-4 py-3">
      <Button size="sm" variant="outline" className="w-full" onClick={async () => {
        const perm = await Notification.requestPermission();
        setState(perm as never);
        if (perm !== "granted") return;
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key!) as BufferSource });
        const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
        const { error } = await supabaseBrowser().from("push_subscriptions").upsert({ org_id: orgId, user_id: me.user_id, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }, { onConflict: "endpoint" });
        if (error) toast.error(errorMessage(error)); else toast.success("Browser notifications on");
      }}>Turn on browser notifications</Button>
    </div>
  );
}
function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

function AvatarMenu() {
  const { me, ws, switchWorkspace } = useWorkspace();
  const t = useTranslations("nav");
  const router = useRouter();
  const initials = (me.profile.name || me.profile.email).split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  return (
    <DM.Root>
      <DM.Trigger asChild>
        <button type="button" aria-label="Account menu" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-paper">{initials}</button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 min-w-[240px] rounded-[6px] border border-line bg-paper p-1 shadow-xl">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{me.profile.name || me.profile.email}</p>
            <p className="truncate text-xs text-mute">{me.profile.email}</p>
          </div>
          <DM.Separator className="my-1 h-px bg-line-soft" />
          <DM.Item asChild><Link href="/app/settings/profile" className="flex h-10 items-center rounded px-3 text-sm outline-none data-[highlighted]:bg-wash">{t("profile")}</Link></DM.Item>
          <DM.Item asChild><Link href="/account/password" className="flex h-10 items-center rounded px-3 text-sm outline-none data-[highlighted]:bg-wash">{t("changePassword")}</Link></DM.Item>
          {me.workspaces.length > 1 && (
            <>
              <DM.Separator className="my-1 h-px bg-line-soft" />
              <DM.Label className="px-3 py-1 text-xs font-semibold text-mute">Workspaces</DM.Label>
              {me.workspaces.map((w) => (
                <DM.Item key={w.org_id} onSelect={() => switchWorkspace(w.org_id)} className="flex h-10 cursor-pointer items-center gap-2 rounded px-3 text-sm outline-none data-[highlighted]:bg-wash">
                  <LayoutGrid className="size-4" aria-hidden />{w.name}{w.org_id === ws.org_id && <span className="ml-auto text-xs text-mute">current</span>}
                </DM.Item>
              ))}
            </>
          )}
          {me.is_platform_admin && <DM.Item asChild><Link href="/admin" className="flex h-10 items-center rounded px-3 text-sm font-semibold text-red outline-none data-[highlighted]:bg-wash">Admin console</Link></DM.Item>}
          <DM.Separator className="my-1 h-px bg-line-soft" />
          <DM.Item onSelect={async () => { await supabaseBrowser().auth.signOut({ scope: "global" }); router.replace("/login"); router.refresh(); }}
            className="flex h-10 cursor-pointer items-center rounded px-3 text-sm outline-none data-[highlighted]:bg-wash">{t("signOut")}</DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
