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
