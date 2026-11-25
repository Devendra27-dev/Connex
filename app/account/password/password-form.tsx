"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabaseBrowser } from "@/lib/supabase/client";
import { passwordSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { errorMessage } from "@/lib/utils";

export function PasswordForm({ forced, email }: { forced: boolean; email: string }) {
  const router = useRouter();
  const [pw, setPw] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [errors, setErrors] = React.useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = passwordSchema.safeParse({ password: pw, confirm });
    if (!r.success) {
      const f = r.error.flatten().fieldErrors;
      return setErrors({ password: f.password?.[0], confirm: f.confirm?.[0] });
    }
    if (email && pw.toLowerCase().includes(email.split("@")[0].toLowerCase())) return setErrors({ password: "Don't include your email name in the password" });
    setErrors({});
    setBusy(true);
    const sb = supabaseBrowser();
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) { setBusy(false); return setErrors({ form: /same|different/i.test(error.message) ? "Choose a password different from the current one." : errorMessage(error) }); }
    await sb.rpc("mark_password_changed");
    toast.success("Password updated");
    router.replace("/app");
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <Field label="New password" htmlFor="pw" error={errors.password} hint="At least 10 characters.">
        <Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!errors.password} autoFocus />
      </Field>
      <Field label="Confirm new password" htmlFor="pw2" error={errors.confirm}>
        <Input id="pw2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!errors.confirm} />
      </Field>
      {errors.form && <p role="alert" className="text-sm font-medium text-red">{errors.form}</p>}
      <Button type="submit" className="w-full" size="lg" loading={busy} data-testid="password-submit">Save password</Button>
      {!forced && <Link href="/app" className="block text-center text-sm font-semibold underline underline-offset-4">Back to app</Link>}
    </form>
  );
}
