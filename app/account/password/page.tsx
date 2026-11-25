import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { Logo } from "@/components/logo";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Change password", robots: { index: false } };

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ first?: string; recovery?: string }> }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/account/password");
  const { data } = await sb.rpc("my_workspaces");
  const forced = !!(data as { profile?: { must_change_password?: boolean } } | null)?.profile?.must_change_password;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
      <Logo />
      <h1 className="mt-10 text-[26px] font-semibold tracking-[-0.02em]">{forced || sp.first ? "Set your own password" : "Change password"}</h1>
      <p className="mt-2 text-[15px] text-mute">
        {forced || sp.first ? "You signed in with a temporary password. Choose a new one to continue." : sp.recovery ? "Choose a new password for your account." : "Use at least 10 characters."}
      </p>
      <PasswordForm forced={forced} email={user.email ?? ""} />
    </main>
  );
}
