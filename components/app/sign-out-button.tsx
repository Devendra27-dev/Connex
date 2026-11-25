"use client";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button type="button" className="mt-6 text-sm font-semibold text-ink underline underline-offset-4"
      onClick={async () => { await supabaseBrowser().auth.signOut({ scope: "global" }); router.replace("/login"); router.refresh(); }}>
      Sign out
    </button>
  );
}
