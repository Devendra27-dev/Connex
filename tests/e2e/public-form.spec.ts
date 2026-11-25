// Public lead form: consent text + version, honeypot, creates lead with source "Website form" and a consent record.
import { test, expect, state } from "./fixtures";
import { login as apiLogin } from "../integration/helpers";

test("public form submission creates a consented lead and notifies owners (AC23)", async ({ page }, info) => {
  const s = state();
  const owner = await apiLogin(s.owner.email, s.owner.password);
  const { data: org } = await owner.from("orgs").select("form_token").eq("id", s.orgId).single();
  const phone = `97${String(Date.now()).slice(-7)}${info.project.name.length % 10}`;
  await page.goto(`/f/${org!.form_token}`);
  await expect(page.getByRole("heading", { name: /Enquire with/ })).toBeVisible();
  await page.getByTestId("pf-submit").click();
  await expect(page.getByText("Please tick the consent box")).toBeVisible();
  await page.getByLabel("Your name").fill(`Form Lead ${info.project.name}`);
  await page.locator("#pf-phone").fill(phone);
  await page.getByLabel("What are you looking for?").fill("2 BHK near College Road");
  await page.getByRole("checkbox").check();
  await page.getByTestId("pf-submit").click();
  await expect(page.getByTestId("form-thanks")).toBeVisible();

  const { data: lead } = await owner.from("lead_cards").select("id,source_name,consent_status,owner_id").eq("phone_e164", `+91${phone}`).single();
  expect(lead!.source_name).toBe("Website form");
  expect(lead!.consent_status).toBe("given");
  const { data: consent } = await owner.from("consents").select("channel,text_version").eq("lead_id", lead!.id).single();
  expect(consent).toEqual({ channel: "web_form", text_version: 1 });
  const { count } = await owner.from("notifications").select("id", { count: "exact", head: true }).eq("kind", "form_submitted").like("link", `%${lead!.id}`);
  expect(count).toBe(1);
});

test("unknown form token is a 404", async ({ request }) => {
  const r = await request.get("/f/0000000000000000deadbeef");
  expect(r.status()).toBe(404);
});
