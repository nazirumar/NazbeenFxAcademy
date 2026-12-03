import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3100";
const email = `probe-loop2-${Date.now()}@nazbeen.test`;
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message.slice(0, 200)}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });

await page.goto(`${base}/register`);
await page.getByLabel("Full name").fill("Probe Loop");
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill("Probe-Password-1");
await page.getByLabel("Confirm password", { exact: true }).fill("Probe-Password-1");
await page.getByRole("checkbox").click();
await page.getByRole("button", { name: /create account/i }).click();
await page.waitForTimeout(1500);

await page.goto(`${base}/login`);
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill("Probe-Password-1");
await page.getByRole("button", { name: "Sign in" }).click();
await page.waitForTimeout(2000);
console.log("after login:", page.url());

await page.goto(`${base}/dashboard`);
await page.waitForTimeout(1500);
console.log("dashboard:", page.url(), "| aside count:", await page.locator("aside").count());
console.log("body has 'My Learning':", await page.getByText("My Learning", { exact: true }).count());

await page.goto(`${base}/academy/forex-foundations`);
await page.waitForTimeout(1000);
console.log("course page:", page.url(), "| enroll btn:", await page.getByRole("button", { name: /enroll for free/i }).count());
await page.getByRole("button", { name: /enroll for free/i }).click();
await page.waitForTimeout(2500);
console.log("after enroll:", page.url());

await page.goto(`${base}/dashboard/learning`);
await page.waitForTimeout(1500);
console.log("learning page enrollments:", await page.getByText("Forex Foundations").count(), "| aside:", await page.locator("aside").count());
console.log("--- errors ---");
for (const e of errors.slice(0, 8)) console.log(e);
await browser.close();
