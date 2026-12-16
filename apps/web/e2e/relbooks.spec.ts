import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * The books of wujūh, furūq, aḍdād and fields read as books (P11.1f): the books by kind, a book's index found by a
 * word of its titles, a section whole with its verses and neighbours, and a root's sections in them on its page.
 */
const enc = encodeURIComponent;
type Sections = { data: { book: { id: string; title_ar: string }; sections: { seq: number; heading_ar: string; why: string; body_ar: string }[] }[] };

test("the books by kind, a book's index, and a section whole (P11.1f)", async ({ page }) => {
  await page.goto("/dictionary");
  await page.getByRole("link", { name: /^كتب الوجوه والفروق والأضداد/ }).click();
  await expect(page).toHaveURL(/\/dictionary\/books$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("كتب الوجوه والفروق");
  for (const k of ["الوجوه والنظائر", "الفروق", "الأضداد", "ألفاظ المعاني"]) await expect(page.getByRole("heading", { level: 2, name: k, exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("link", { name: /الفروق اللغوية/ }).click();
  await expect(page).toHaveURL(/\/dictionary\/books\/askari-furuq$/);
  // found by a word of its title
  await page.getByLabel("ابحث في عناوين الأبواب").fill("القراءة");
  const row = page.getByRole("link", { name: /الفرق بين القراءة والتلاوة/ });
  await expect(row).toBeVisible();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations.map((v) => v.id)).toEqual([]);
  await row.click();
  await expect(page).toHaveURL(/\/dictionary\/books\/askari-furuq\/93$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("الفرق بين القراءة والتلاوة");
  await expect(page.locator("article")).toContainText("أن التلاوة لا تكون إلا لكلمتين فصاعدا");
  await expect(page.getByRole("link", { name: "ق ر أ" })).toHaveAttribute("href", `/dictionary/${enc("قرء")}`);
  await expect(page.getByRole("link", { name: /^الباب التالي/ })).toHaveAttribute("href", "/dictionary/books/askari-furuq/94");
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations.map((v) => v.id)).toEqual([]);
  // a wujūh section links the verses it cites
  await page.goto("/dictionary/books/damghani/69");
  await expect(page.getByRole("region", { name: "الآيات التي يذكرها الباب" }).getByRole("link").first()).toHaveAttribute("href", /^\/quran\/\d+\/\d+$/);
});

test("a root's dictionary page: its sections in the books, its own first, each read whole (P11.1f)", async ({ page }) => {
  const api = (await (await page.request.get(`/api/v1/dictionary/book-sections/${enc("قرأ")}`)).json()) as Sections;
  await page.goto(`/dictionary/${enc("قرء")}`);
  const region = page.getByRole("region", { name: "في كتب الوجوه والفروق" });
  await expect(region).toBeVisible();
  for (const g of api.data) await expect(region.getByRole("heading", { level: 3, name: g.book.title_ar, exact: true })).toBeVisible();
  const askari = api.data.find((g) => g.book.id === "askari-furuq")!;
  const card = region.getByRole("article").filter({ has: page.getByRole("heading", { name: askari.book.title_ar, exact: true }) });
  await expect(card.getByText("باب الكلمة").first()).toBeVisible();
  // read whole in place, then on its own page
  const first = askari.sections[0];
  const whole = card.getByRole("button", { name: "اقرأه كاملًا هنا" }).first();
  if (await whole.count()) {
    await whole.click();
    await expect(card.getByRole("button", { name: "اطوِه" }).first()).toHaveAttribute("aria-expanded", "true");
  }
  await expect(card.getByRole("link", { name: "صفحة الباب" }).first()).toHaveAttribute("href", `/dictionary/books/askari-furuq/${first.seq}`);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations.map((v) => v.id)).toEqual([]);
});
