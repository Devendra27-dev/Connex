"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { supabaseBrowser } from "@/lib/supabase/client";
import { can as canRole, type Role } from "@/lib/permissions";
import type { Currency } from "@/lib/money";

export type OrgSettings = {
  sla_hours: number;
  no_contact_days: number;
  dormant_days: number;
  auto_stage_on_contact: boolean;
  shared_pool: boolean;
  working_hours: unknown;
  digest_hour: number;
  portal_manual_enabled: boolean;
  portal_manual_accepted_at: string | null;
  consent_text_version: number;
  whatsapp_default_text: string;
};

export type Workspace = {
  org_id: string;
  name: string;
  role: Role;
  status: "active" | "suspended" | "expired";
  valid_until: string | null;
  expired: boolean;
  onboarding_completed: boolean;
  onboarding_step: number;
  timezone: string;
  currency: Currency;
  country: string;
  city: string | null;
  is_demo: boolean;
  settings: OrgSettings;
  features: { rival_entries_cap: number | null; portal_manual_allowed: boolean };
  seat_limit: number | null;
  logo_data_url: string | null;
};

export type Me = {
  user_id: string;
  is_platform_admin: boolean;
  profile: { name: string; email: string; phone: string | null; must_change_password: boolean };
  workspaces: Workspace[];
};

type Ctx = {
  me: Me;
  ws: Workspace;
  orgId: string;
  role: Role;
  readOnly: boolean;
  can: (permission: string) => boolean;
  switchWorkspace: (orgId: string) => void;
  refreshMe: () => Promise<void>;
};

const WorkspaceContext = React.createContext<Ctx | null>(null);

export function WorkspaceProvider({ initialMe, initialOrgId, children }: { initialMe: Me; initialOrgId: string; children: React.ReactNode }) {
  const [me, setMe] = React.useState(initialMe);
  const [orgId, setOrgId] = React.useState(initialOrgId);
  const ws = me.workspaces.find((w) => w.org_id === orgId) ?? me.workspaces[0];

  const refreshMe = React.useCallback(async () => {
    const { data } = await supabaseBrowser().rpc("my_workspaces");
    if (data) setMe(data as Me);
  }, []);

  const value = React.useMemo<Ctx>(
    () => ({
      me,
      ws,
      orgId: ws.org_id,
      role: ws.role,
      readOnly: ws.expired || ws.status !== "active",
      can: (p: string) => canRole(ws.role, p),
      switchWorkspace: (id: string) => {
        document.cookie = `cx_org=${id}; path=/; max-age=31536000; samesite=lax`;
        setOrgId(id);
        window.location.href = "/app";
      },
      refreshMe,
    }),
    [me, ws, refreshMe],
  );
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = React.useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace outside WorkspaceProvider");
  return ctx;
}

// ---------------------------------------------------------------- reference data
export type Stage = { id: string; key: string; label: string; kind: "open" | "won" | "lost" | "dormant"; position: number; color: string };
export type Source = { id: string; name: string; position: number; archived: boolean };
export type Location = { id: string; name: string; city: string | null; pincode: string | null };
export type Reason = { id: string; kind: "lost" | "win"; label: string; position: number; archived: boolean };
export type Member = { user_id: string; role: Role; status: string; name: string; email: string; phone: string | null };
export type Template = { id: string; name: string; body: string; language: string };

export function useOrgData() {
  const { orgId } = useWorkspace();
  const sb = supabaseBrowser();
  const q = useQuery({
    queryKey: ["org-data", orgId],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [stages, sources, locations, reasons, members, templates] = await Promise.all([
        sb.from("pipeline_stages").select("id,key,label,kind,position,color").eq("org_id", orgId).order("position"),
        sb.from("lead_sources").select("id,name,position,archived").eq("org_id", orgId).order("position"),
        sb.from("locations").select("id,name,city,pincode").eq("org_id", orgId).is("deleted_at", null).order("name"),
        sb.from("reasons").select("id,kind,label,position,archived").eq("org_id", orgId).order("position"),
        sb.from("memberships").select("user_id,role,status,profiles(name,email,phone)").eq("org_id", orgId),
        sb.from("message_templates").select("id,name,body,language").eq("org_id", orgId).order("created_at"),
      ]);
      const err = [stages, sources, locations, reasons, members, templates].find((r) => r.error)?.error;
      if (err) throw err;
      type MemberRow = { user_id: string; role: Role; status: string; profiles: { name: string; email: string; phone: string | null } | null };
      return {
        stages: stages.data as Stage[],
        sources: sources.data as Source[],
        locations: locations.data as Location[],
        reasons: reasons.data as Reason[],
        members: ((members.data ?? []) as unknown as MemberRow[])
          .map((m) => ({ user_id: m.user_id, role: m.role, status: m.status, name: m.profiles?.name || m.profiles?.email || "Unknown", email: m.profiles?.email ?? "", phone: m.profiles?.phone ?? null }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        templates: templates.data as Template[],
      };
    },
  });
  const data = q.data;
  return {
    ...q,
    stages: data?.stages ?? [],
    sources: data?.sources ?? [],
    locations: data?.locations ?? [],
    reasons: data?.reasons ?? [],
    members: data?.members ?? [],
    activeMembers: (data?.members ?? []).filter((m) => m.status === "active"),
    templates: data?.templates ?? [],
    stageById: (id?: string | null) => data?.stages.find((s) => s.id === id),
    stageByKey: (k: string) => data?.stages.find((s) => s.key === k),
    locationName: (id?: string | null) => data?.locations.find((l) => l.id === id)?.name ?? "—",
    memberName: (id?: string | null) => (id ? data?.members.find((m) => m.user_id === id)?.name ?? "—" : "Unassigned"),
  };
}
