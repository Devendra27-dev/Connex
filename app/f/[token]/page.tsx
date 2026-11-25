import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseAnon } from "@/lib/supabase/server";
import { PublicLeadForm } from "./public-form";

export const metadata: Metadata = { title: "Enquiry", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Info = { org_name: string; city: string | null; logo_data_url: string | null; consent_text: string; consent_version: number };

export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { token } = await params;
  const { embed } = await searchParams;
  if (!/^[a-f0-9]{16,64}$/.test(token)) notFound();
  const { data } = await supabaseAnon().rpc("public_form_info", { p_token: token });
  if (!data) notFound();
  const info = data as Info;
  return (
    <main className={embed ? "p-4" : "mx-auto max-w-lg px-5 py-10"}>
      {!embed && (
        <header className="mb-6">
          {info.logo_data_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- small data-URL logo uploaded by the brokerage
            <img src={info.logo_data_url} alt={`${info.org_name} logo`} className="mb-4 h-10 w-auto" />
          ) : null}
          <h1 className="text-2xl font-semibold tracking-tight">Enquire with {info.org_name}</h1>
          <p className="mt-1 text-sm text-mute">Leave your details and the team will get back to you{info.city ? ` about property in ${info.city}` : ""}.</p>
        </header>
      )}
      <PublicLeadForm token={token} orgName={info.org_name} consentText={info.consent_text} consentVersion={info.consent_version} />
      {!embed && <p className="mt-8 text-center text-xs text-mute-2">Form by Connex · Your details go only to {info.org_name}.</p>}
    </main>
  );
}
