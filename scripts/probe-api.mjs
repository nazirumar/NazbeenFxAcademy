import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3100";
const email = `probe-api-${Date.now()}@nazbeen.test`;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${base}/register`);
await page.getByLabel("Full name").fill("Probe API");
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill("Probe-Password-1");
await page.getByLabel("Confirm password", { exact: true }).fill("Probe-Password-1");
await page.getByRole("checkbox").click();
await page.getByRole("button", { name: /create account/i }).click();
await page.waitForTimeout(1200);
await page.goto(`${base}/login`);
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill("Probe-Password-1");
await page.getByRole("button", { name: "Sign in" }).click();
await page.waitForTimeout(1800);

const result = await page.evaluate(async () => {
  const response = await fetch("/api/me/study-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ durationSeconds: 120, startedAt: new Date(Date.now() - 120_000).toISOString() }),
  });
  return { status: response.status, body: await response.text() };
});
console.log("study session:", JSON.stringify(result, null, 1));

const duplicate = await page.evaluate(async () => {
  const r1 = await fetch("/api/courses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: "forex-foundations" }) });
  const r2 = await fetch("/api/courses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: "forex-foundations" }) });
  return { s1: r1.status, s2: r2.status, b2: await r2.text() };
});
console.log("enroll duplicate:", JSON.stringify(duplicate).slice(0, 300));
await browser.close();
