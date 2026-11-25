import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in", description: "Sign in to your Connex workspace.", alternates: { canonical: "/login" } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" aria-label="Connex home"><Logo /></Link>
          <h1 className="mt-10 text-[28px] font-semibold tracking-[-0.02em]">Sign in</h1>
          <p className="mt-2 text-[15px] text-mute">Use the email and password from your workspace owner or Connex.</p>
          {sp.reset === "1" && <p role="status" className="mt-4 rounded-[5px] bg-wash p-3 text-sm">Password updated. Sign in with your new password.</p>}
          <LoginForm next={sp.next} />
          <p className="mt-8 text-sm text-mute">
            No account? Connex workspaces are set up personally — <Link href="/demo" className="font-semibold text-ink underline underline-offset-4">book a demo</Link>.
          </p>
        </div>
      </section>
      <section className="hidden bg-ink p-12 text-paper lg:flex lg:flex-col lg:justify-end" aria-hidden>
        <p className="eyebrow !text-paper">Connex</p>
        <p className="mt-4 max-w-md text-[40px] font-semibold leading-[1.05] tracking-[-0.03em]">Who to call today, and what to quote.</p>
        <p className="mt-4 max-w-md text-paper/60">Your pipeline. Their listings. One screen.</p>
      </section>
    </main>
  );
}
