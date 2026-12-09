import { expect, test } from "@playwright/test";

/**
 * Phase 02 public-site suite. All interactive assertions run against a
 * hydrated client bundle — use E2E_PROD=1 (production build) in environments
 * where the dev server does not hydrate.
 */
test.describe("homepage", () => {
  test("renders hero, nav and CTAs", async ({ page, isMobile }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Learn the market.");
    await expect(page.getByText("Master your process.", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /start learning/i })).toBeVisible();
    // Desktop-only: the full nav links are hidden behind the mobile menu.
    test.skip(isMobile, "desktop nav links are hidden on mobile");
    for (const label of ["Academy", "Resources", "Trading Tools", "Pricing", "About"]) {
      await expect(
        page.locator("header").getByRole("link", { name: label, exact: true }),
      ).toBeVisible();
    }
  });

  test("contains the Phase 02 sections", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /skills are built, not bought/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /learn · analyze · practice · review · improve/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /six structured routes through the curriculum/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /a practice environment, not a prediction service/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /the first skill we teach is survival/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /start learning today, for free/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: /your trading journey starts with understanding the market/i,
      }),
    ).toBeVisible();
  });
});

test.describe("navigation", () => {
  test("navbar routes work on desktop", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop navigation is hidden on mobile");
    await page.goto("/");
    // exact: true — the logo's aria-label also contains "Academy".
    await page.locator("header").getByRole("link", { name: "Academy", exact: true }).click();
    await expect(page).toHaveURL(/\/academy$/);
    await page.locator("header").getByRole("link", { name: "Resources", exact: true }).click();
    await expect(page).toHaveURL(/\/resources$/);
    await page.locator("header").getByRole("link", { name: "Trading Tools", exact: true }).click();
    await expect(page).toHaveURL(/\/tools$/);
    await page.locator("header").getByRole("link", { name: "Pricing", exact: true }).click();
    await expect(page).toHaveURL(/\/pricing$/);
    await page.locator("header").getByRole("link", { name: "About", exact: true }).click();
    await expect(page).toHaveURL(/\/about$/);
  });

  test("old /courses route redirects to /academy", async ({ page }) => {
    await page.goto("/courses");
    await expect(page).toHaveURL(/\/academy$/);
    await expect(page.getByRole("heading", { name: "The Academy", level: 1 })).toBeVisible();
  });
});

test.describe("mobile menu", () => {
  test("opens, navigates and closes", async ({ page, isMobile }) => {
    test.skip(!isMobile, "mobile menu is only rendered on small screens");
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("link", { name: "Academy", exact: true }).click();
    await expect(page).toHaveURL(/\/academy$/);
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  });
});

test.describe("academy catalog", () => {
  test("lists published and planned courses with honest badges", async ({ page }) => {
    await page.goto("/academy");
    await expect(page.getByRole("heading", { name: "The Academy", level: 1 })).toBeVisible();
    // Forex Foundations is the seeded published demo course.
    await expect(
      page.getByRole("heading", { name: "Forex Foundations", exact: true }),
    ).toBeVisible();
    // Planned courses appear in a dedicated "in development" section.
    for (const title of ["Price Action Mastery", "ICT Concepts", "Risk Management Essentials"]) {
      await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText(/planned courses — in development/i)).toBeVisible();
  });

  test("search filters the published catalog via URL params", async ({ page }) => {
    await page.goto("/academy?q=foundations");
    await expect(
      page.getByRole("heading", { name: "Forex Foundations", exact: true }),
    ).toBeVisible();
    await page.goto("/academy?q=zzz-nothing");
    await expect(page.getByText("No courses match these filters yet.")).toBeVisible();
  });

  test("category filter narrows the published catalog", async ({ page }) => {
    await page.goto("/academy?category=forex-foundations");
    await expect(
      page.getByRole("heading", { name: "Forex Foundations", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Price Action Mastery", exact: true }),
    ).toHaveCount(0);
  });

  test("course detail renders objectives, curriculum and free enrollment", async ({ page }) => {
    await page.goto("/academy/forex-foundations");
    await expect(
      page.getByRole("heading", { name: "What you will learn", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Curriculum", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /enroll for free/i })).toBeVisible();
    await expect(page.getByText(/development seed curriculum/i).first()).toBeVisible();
    // Planned course renders an honest teaser instead of a detail page.
    await page.goto("/academy/price-action-mastery");
    await expect(page.getByText(/planned and in review/i)).toBeVisible();
  });

  test("unknown course slug renders 404", async ({ page }) => {
    await page.goto("/academy/not-a-real-course");
    await expect(page.getByText("Page not found")).toBeVisible();
  });
});

test.describe("resources", () => {
  test("library renders with category chips and cards", async ({ page }) => {
    await page.goto("/resources");
    await expect(page.getByText("Showing 8 of 8 articles")).toBeVisible();
    await expect(page.getByRole("heading", { name: "What Is a Pip?", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Risk Management", exact: true }).click();
    await expect(page.getByText("Showing 2 of 8 articles")).toBeVisible();
  });

  test("article detail renders educational content", async ({ page }) => {
    await page.goto("/resources/what-is-a-pip");
    await expect(page.getByRole("heading", { name: "What Is a Pip?", level: 1 })).toBeVisible();
    await expect(page.getByText(/A pip \(percentage in point\)/i)).toBeVisible();
    await expect(page.getByText(/This article is education, not financial advice/i)).toBeVisible();
  });
});

test.describe("tools, pricing, faq, legal", () => {
  test("tools page shows five live tools and honest coming-soon roadmap states", async ({
    page,
  }) => {
    await page.goto("/tools");
    // Phase 06: five live tool cards link to real implementations.
    for (const name of [
      "Position size calculator",
      "Pip & lot calculator",
      "Risk / reward calculator",
      "Forex session clock",
      "Economic calendar",
    ]) {
      await expect(page.getByRole("heading", { name, level: 3 })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: /Position size calculator/i })).toBeVisible();
    // The roadmap cards keep their honest coming-soon badges (risk calculator
    // now ships as the position-size tool, so five remain).
    await expect(page.getByText(/Coming soon/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI Trading Tutor" })).toBeVisible();
  });

  test("pricing page shows free/pro without invented prices", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.getByRole("heading", { name: "Free", level: 2, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pro", level: 2, exact: true })).toBeVisible();
    // Pro ships without a price — honest until the team configures one.
    await expect(page.getByText("Price to be announced").first()).toBeVisible();
    await expect(page.getByText(/checkout opens with the price/i).first()).toBeVisible();
    await expect(page.getByText(/recurring plans renew automatically/i).first()).toBeVisible();
  });

  test("faq accordion opens and closes", async ({ page }) => {
    await page.goto("/faq");
    const trigger = page.getByRole("button", {
      name: /Does Nazbeen Academy promise trading profits/i,
    });
    await trigger.click();
    await expect(
      page.getByText(/Anyone promising you guaranteed returns is a warning sign/i),
    ).toBeVisible();
    await trigger.click();
    await expect(
      page.getByText(/Anyone promising you guaranteed returns is a warning sign/i),
    ).toBeHidden();
  });

  test("legal pages render with the review banner", async ({ page }) => {
    for (const [path, heading] of [
      ["/terms", /Terms of Service/],
      ["/privacy", /Privacy Policy/],
      ["/risk-disclosure", /Forex Risk Disclosure/],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
      // The review banner renders with role="note"; the intro paragraph
      // repeats the phrase, so assert the role rather than the text.
      await expect(page.getByRole("note")).toBeVisible();
    }
  });
});

test.describe("contact form", () => {
  const withDb = process.env.E2E_WITH_DB === "1";

  test("blocks empty submission with field errors", async ({ page }) => {
    await page.goto("/contact");
    await page.getByRole("button", { name: "Send message" }).click();
    // Server-side validation messages (the action coalesces missing fields).
    await expect(page.getByText("Name must be at least 2 characters")).toBeVisible();
    await expect(page.getByText("Email is required")).toBeVisible();
  });

  test("rejects too-short messages", async ({ page }) => {
    await page.goto("/contact");
    await page.getByLabel("Name").fill("E2E Contact Test");
    await page.getByLabel("Email").fill("e2e-contact@nazbeen.test");
    await page.getByLabel("Subject").click();
    await page.getByRole("option", { name: "Feedback" }).click();
    await page.getByLabel("Message").fill("too short");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText(/Message must be at least 20 characters/i)).toBeVisible();
  });

  test("accepts a valid submission and states the honest outcome", async ({ page }) => {
    // A valid submission is persisted in `contact_messages` before any email
    // attempt, so this case needs the database like the other DB suites.
    test.skip(!withDb, "E2E_WITH_DB=1 is required (the submission is persisted)");
    await page.goto("/contact");
    await page.getByLabel("Name").fill("E2E Contact Test");
    await page.getByLabel("Email").fill("e2e-contact@nazbeen.test");
    await page.getByLabel("Subject").click();
    await page.getByRole("option", { name: "General question" }).click();
    await page
      .getByLabel("Message")
      .fill(
        "This is an automated end-to-end test message with enough characters to pass validation.",
      );
    await page.getByRole("button", { name: "Send message" }).click();
    // Honest outcome: stored first, email notification only when configured.
    await expect(page.getByText(/saved to the academy inbox/i)).toBeVisible();
  });
});
