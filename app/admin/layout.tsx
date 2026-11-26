import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { Logo } from "@/components/logo";
import { NoPermission } from "@/components/ui/misc";
import { AdminNav } from "@/components/admin/admin-nav";
import { SignOutButton } from "@/components/app/sign-out-button";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Connex Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/admin");
  const { data } = await sb.rpc("my_workspaces");
  const me = data as { is_platform_admin: boolean; profile: { must_change_password: boolean; email: string } } | null;
  if (me?.profile?.must_change_password) redirect("/account/password?first=1");
  if (!me?.is_platform_admin) return <main className="mx-auto max-w-lg p-10"><NoPermission what="the Connex admin console" /></main>;
  return (
    <div className="min-h-dvh">
      <div className="bg-red py-1.5 text-center text-xs font-bold tracking-[0.2em] text-paper" role="note">ADMIN · CONNEX STAFF ONLY · EVERY ACTION IS AUDITED</div>
      <header className="flex flex-wrap items-center gap-4 border-b border-line px-4 py-3 md:px-6">
        <Link href="/admin" aria-label="Admin home"><Logo /></Link>
        <AdminNav />
        <span className="ml-auto text-xs text-mute">{me.profile.email}</span>
        <SignOutButton />
      </header>
      <main id="main" className="mx-auto max-w-[1280px] px-4 py-6 md:px-6">{children}</main>
    </div>
  );
}
