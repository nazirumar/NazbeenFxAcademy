import { chromium } from "@playwright/test";

const base = process.env.PROBE_URL ?? "http://127.0.0.1:3100";
const email = `probe-${Date.now()}@nazbeen.test`;
const password = "Probe-Password-1";

const browser = await chromium.launch();
const page = await browser.newPage();
const messages = [];
page.on("console", (m) => messages.push(`${m.type()}: ${m.text().slice(0, 200)}`));
page.on("pageerror", (err) => messages.push(`PAGEERROR: ${err.message.slice(0, 300)}`));

// Register.
await page.goto(`${base}/register`);
await page.getByLabel("Full name").fill("Probe Flow");
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill(password);
await page.getByLabel("Confirm password", { exact: true }).fill(password);
await page.getByRole("checkbox").click();
await page.waitForTimeout(200);
console.log("checkbox checked:", await page.getByRole("checkbox").isChecked());
await page.getByRole("button", { name: /create account/i }).click();
await page.waitForTimeout(2500);
console.log("after register url:", page.url());

// Login (the failing step).
await page.goto(`${base}/login`);
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill(password);
await page.getByRole("button", { name: "Sign in" }).click();
await page.waitForTimeout(2000);
console.log("after login url:", page.url());
console.log("body text (first 400):", (await page.locator("body").innerText()).slice(0, 400).replace(/\n+/g, " | "));
console.log("--- console messages ---");
for (const m of messages.slice(-12)) console.log(m);
await browser.close();
