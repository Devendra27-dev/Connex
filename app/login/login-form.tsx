"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginAction, type LoginState } from "@/server/auth-actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { siteConfig, whatsappLink } from "@/site.config";

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [state, action, pending] = React.useActionState<LoginState, FormData>(loginAction, {});
  React.useEffect(() => {
    if (state.redirectTo) {
      router.replace(state.redirectTo);
      router.refresh();
    }
  }, [state.redirectTo, router]);
  const wa = whatsappLink("Hi, my Connex workspace is paused — can you help?");

  if (state.paused) {
    return (
      <div role="alert" className="mt-8 rounded-[6px] border border-red/40 bg-[#fff6f5] p-4">
        <p className="font-semibold">Your workspace is paused. Contact Connex.</p>
        <p className="mt-1 text-sm text-mute">Nothing has been deleted — access resumes as soon as it&apos;s restored.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {wa && <a className="inline-flex h-10 items-center rounded-[5px] bg-ink px-3 text-sm font-semibold text-paper" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp Connex</a>}
          {siteConfig.supportEmail && <a className="inline-flex h-10 items-center rounded-[5px] border border-line px-3 text-sm font-semibold" href={`mailto:${siteConfig.supportEmail}`}>Email support</a>}
          {!wa && !siteConfig.supportEmail && <Link className="inline-flex h-10 items-center rounded-[5px] border border-line px-3 text-sm font-semibold" href="/contact">Contact Connex</Link>}
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="mt-8 space-y-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      {state.error && <p role="alert" className="text-sm font-medium text-red">{state.error}</p>}
      <Button type="submit" className="w-full" size="lg" loading={pending} data-testid="login-submit">Sign in</Button>
      <p className="text-sm text-mute">
        <Link href="/forgot-password" className="font-semibold text-ink underline underline-offset-4">Forgot password?</Link> — or ask your workspace owner to reset it.
      </p>
    </form>
  );
}
