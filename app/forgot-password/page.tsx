import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Reset password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
      <Link href="/" aria-label="Connex home"><Logo /></Link>
      <h1 className="mt-10 text-[26px] font-semibold tracking-[-0.02em]">Reset your password</h1>
      <p className="mt-2 text-[15px] text-mute">We&apos;ll email you a reset link. You can also ask your workspace owner to reset it for you from Settings → Team.</p>
      <ForgotForm />
      <Link href="/login" className="mt-6 text-sm font-semibold underline underline-offset-4">Back to sign in</Link>
    </main>
  );
}
