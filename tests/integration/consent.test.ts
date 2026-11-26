// AC23: consent status follows the consent ledger; withdrawal blocks WhatsApp "message sent" logging server-side.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, makeWorkspace, must, stageId, testPhone, uid } from "./helpers";

let adminSb: SupabaseClient;
let W: Awaited<ReturnType<typeof makeWorkspace>>;
beforeAll(async () => { adminSb = await admin(); W = await makeWorkspace(adminSb, "consent"); }, 120_000);
afterAll(async () => { if (W) await adminSb.rpc("admin_delete_demo_org", { p_org: W.orgId }); }, 120_000);

describe("consent ledger", () => {
  it("given → withdrawn updates the lead, is immutable, audited, and blocks messaging", async () => {
    const id = uid();
    must(await W.owner.from("leads").insert({ id, org_id: W.orgId, name: "Consent Lead", phone_e164: testPhone(), stage_id: await stageId(W.owner, W.orgId, "new"), owner_id: W.ownerId }), "lead");
    const [c] = must(await W.owner.from("consents").insert({ org_id: W.orgId, lead_id: id, channel: "whatsapp", text_version: 1 }).select("id"), "consent") as Array<{ id: string }>;
    expect((must(await W.owner.from("leads").select("consent_status").eq("id", id).single(), "l") as { consent_status: string }).consent_status).toBe("given");
    expect((await W.owner.from("consents").update({ channel: "call" }).eq("id", c.id)).error?.message).toMatch(/immutable/);
    must(await W.owner.from("consents").update({ withdrawn_at: new Date().toISOString() }).eq("id", c.id), "withdraw");
    expect((must(await W.owner.from("leads").select("consent_status").eq("id", id).single(), "l") as { consent_status: string }).consent_status).toBe("withdrawn");
    const blocked = await W.owner.rpc("log_contact_event", { p_id: uid(), p_lead_id: id, p_channel: "whatsapp", p_outcome: "message_sent" });
    expect(blocked.error?.message).toMatch(/Consent withdrawn/);
    const call = await W.owner.rpc("log_contact_event", { p_id: uid(), p_lead_id: id, p_channel: "call", p_outcome: "connected" });
    expect(call.error).toBeNull(); // a call (e.g. to confirm the withdrawal) is still recordable
    const audit = must(await W.owner.from("audit_log").select("action").eq("entity_id", id), "audit") as Array<{ action: string }>;
    expect(audit.map((a) => a.action)).toContain("consent.change");
  });
});
