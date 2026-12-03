import { chromium } from "@playwright/test";

async function main(): Promise<void> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:3100/login");
  await page.getByLabel("Email").fill("admin@nazbeen.example");
  await page.getByLabel("Password", { exact: true }).fill("Nazbeen-Admin-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/dashboard/);
  const resp = await page.goto("http://127.0.0.1:3100/dashboard/journal/trades?symbol=ZZZZUS");
  console.log("STATUS:", resp?.status());
  const body = await page.locator("body").innerText();
  const idx = body.indexOf("Record a trade");
  const headings = await page.locator("h1, h2").allInnerTexts();
    console.log("HEADINGS:", headings);
    const alerts = await page.locator("[role=alert]").allInnerTexts();
    console.log("ALERTS:", alerts);
    const tables = await page.locator("table").count();
    console.log("TABLES:", tables);
    const empty = await page.getByText("No trades match these filters").count();
    console.log("EMPTY-STATE COUNT:", empty);
    console.log("URL:", page.url());
    console.log("BODY LENGTH:", body.length);
  await browser.close();
}
void main();
