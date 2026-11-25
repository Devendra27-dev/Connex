import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { AppClient } from "@/components/app/app-client";
import { PausedScreen, NoWorkspaceScreen } from "@/components/app/status-screens";
import type { Me } from "@/components/app/workspace";

export const metadata: Metadata = { title: "App", robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/app");
  const { data, error } = await sb.rpc("my_workspaces");
  if (error || !data) redirect("/login?error=session");
  const me = data as Me;
  if (me.profile?.must_change_password) redirect("/account/password?first=1");
  const usable = me.workspaces.filter((w) => w.status !== "suspended");
  if (!usable.length) {
    if (me.workspaces.length) return <PausedScreen />;
    if (me.is_platform_admin) redirect("/admin");
    return <NoWorkspaceScreen />;
  }
  const cookieOrg = (await cookies()).get("cx_org")?.value;
  const orgId = usable.find((w) => w.org_id === cookieOrg)?.org_id ?? usable[0].org_id;
  return (
    <AppClient initialMe={{ ...me, workspaces: usable }} initialOrgId={orgId}>
      {children}
    </AppClient>
  );
}
