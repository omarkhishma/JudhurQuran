import { expect, test } from "@playwright/test";

/**
 * The smaller fixes of the persona walk (research 28): each checked as the reader meets it.
 */

const RETURNING = { state: { visited: true, onboarded: true }, version: 2 };

test("the learner's view is one switch at the head of the reading preferences, and turns its four parts on together (Q11)", async ({ page, isMobile }) => {
  await page.addInitScript((r) => localStorage.setItem("jadhr-personal", JSON.stringify(r)), RETURNING);
  await page.goto("/quran/1");
  if (isMobile) {
    await page.getByRole("button", { name: "المزيد" }).click();
    await page.getByRole("menuitem", { name: /تفضيلات القراءة/ }).click();
  } else await page.getByRole("button", { name: "القراءة", exact: true }).click();
  const learner = page.getByRole("switch", { name: /وضع المتعلّم/ });
  await expect(learner).toHaveAttribute("aria-checked", "false");
  await learner.click();
  for (const name of [/^كلمة كلمة/, /^شريط الإعراب/, /^وضع الدراسة/, /^شرح المصطلحات/]) await expect(page.getByRole("switch", { name }).first()).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".reading")).toHaveAttribute("data-interlinear", "on");
});

test("a root's page on a phone keeps its four figures in one row, its meaning in the first screen, and one door about counting (Q13)", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the phone's layout");
  await page.goto(`/roots/${encodeURIComponent("صمد")}`);
  const cards = page.locator("dl > div");
  await expect(cards).toHaveCount(4);
  const ys = await cards.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(ys).size).toBe(1);
  await expect(page.getByRole("heading", { name: "أصل المعنى" })).toBeInViewport();
  await expect(page.getByRole("link", { name: "كم مرة ذُكر؟ وكيف عددنا" })).toBeHidden();
});

test("the sources page leads with the Quran's text and gives hadith and recitations their own sections (Q15)", async ({ page }) => {
  await page.goto("/sources");
  const first = page.locator("main h2").first();
  await expect(first).toHaveText("النص والتحليل الصرفي");
  const firstCard = page.locator("main h2 + *").first();
  await expect(firstCard).toContainText("مجمع الملك فهد");
  await expect(page.locator("main h2", { hasText: "الحديث وكتب التراث" })).toHaveCount(1);
});

test("the profile opens at its top on a phone (Q18)", async ({ page }) => {
  await page.goto("/me");
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("the classroom's tab title and heading say the same word (Q25)", async ({ page }) => {
  await page.goto("/classroom");
  await expect(page).toHaveTitle(/^الصف/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("الصف");
});

test("an Arabic citation reads right to left with its quotation in place (Q23)", async ({ page }) => {
  await page.addInitScript((r) => localStorage.setItem("jadhr-personal", JSON.stringify(r)), RETURNING);
  await page.goto("/quran/1");
  await page.locator('[data-verse-btn="1:2"]').click();
  await page.locator(".reader-panel, .reader-sheet").getByRole("button", { name: "استشهد" }).first().click();
  const pre = page.getByRole("dialog").locator("pre");
  await expect(pre).toHaveAttribute("dir", "auto");
  expect(await pre.evaluate((e) => getComputedStyle(e).direction)).toBe("rtl");
});
