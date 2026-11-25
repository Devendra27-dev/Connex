import fs from "node:fs";
import { admin, makeWorkspace, addMember, must } from "../integration/helpers";

export const STATE = "tests/e2e/.state.json";

export default async function globalSetup() {
  process.env.NODE_USE_ENV_PROXY ??= "1";
  const a = await admin();
  const w = await makeWorkspace(a, "E2E", { seat_limit: 10 });
  must(await w.owner.rpc("complete_onboarding", { p_org: w.orgId }), "onboarding");
  for (const name of ["Gangapur Road", "College Road", "Pathardi Phata"]) {
    must(await w.owner.from("locations").insert({ org_id: w.orgId, name, city: "Nashik" }), "loc");
  }
  const agent = await addMember(w.owner, w.orgId, "agent", "e2e");
  fs.writeFileSync(STATE, JSON.stringify({ orgId: w.orgId, owner: { email: w.email, password: w.password }, agent: { email: agent.email, password: agent.password } }));
}
