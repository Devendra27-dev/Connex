"use client";
import * as React from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";

export function ForgotForm() {
  const [email, setEmail] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  if (sent) return <p role="status" className="mt-8 rounded-[5px] bg-wash p-4 text-sm">If an account exists for <strong>{email}</strong>, a reset link is on its way. It may take a few minutes.</p>;
  return (
    <form className="mt-8 space-y-4" noValidate onSubmit={async (e) => {
      e.preventDefault();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setErr("Enter a valid email");
      setErr(null); setBusy(true);
      await supabaseBrowser().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${window.location.origin}/auth/callback?next=/account/password?recovery=1` });
      setBusy(false); setSent(true); // same response whether or not the account exists
    }}>
      <Field label="Email" htmlFor="fp-email" error={err}>
        <Input id="fp-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" className="w-full" size="lg" loading={busy}>Send reset link</Button>
    </form>
  );
}
