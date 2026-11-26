import fs from "node:fs";
import { admin } from "../integration/helpers";

export default async function globalTeardown() {
  const file = "tests/e2e/.state.json";
  if (!fs.existsSync(file)) return;
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  const a = await admin();
  const extra: string[] = s.extraOrgs ?? [];
  for (const id of extra) await a.rpc("admin_set_demo", { p_org: id, p_is_demo: true });
  for (const id of [s.orgId, ...extra]) await a.rpc("admin_delete_demo_org", { p_org: id });
  fs.rmSync(file);
}
