import { expect, type Page } from "@playwright/test";

/** The site's own API (same origin), to compare what the page shows with the data it came from. */
export async function api<T>(page: Page, path: string): Promise<T> {
  const r = await page.request.get(`/api/v1${path}`);
  expect(r.ok(), `${path} → ${r.status()}`).toBeTruthy();
  return (await r.json()) as T;
}

/** Arabic-Indic digits with the Arabic thousands separator, as the UI formats numbers in Arabic. */
export const ar = (n: number) => new Intl.NumberFormat("ar-EG").format(n);
/** A verse key or a word's place as the Arabic interface writes it («٢٠:١١٤:١٧»). */
export const arKey = (k: string) => k.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

/** No horizontal page scroll — the phone layout must fit its width. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(1);
}

/** The Arabic counted-noun form the UI must show for `n` (CLDR plural categories, Arabic-Indic digits). */
export function arCount(n: number, forms: { one: string; two: string; few: string; many: string; other: string }): string {
  const cat = new Intl.PluralRules("ar").select(n) as keyof typeof forms | "zero";
  const f = cat === "zero" ? forms.other : forms[cat];
  return f.replace("#", ar(n));
}

/** A persisted store's state as this browser keeps it: localStorage, or IndexedDB for the notebook (NTB-Q01). */
export async function stored<T = Record<string, unknown>>(page: Page, key: string): Promise<T | null> {
  return page.evaluate<T | null, string>(
    (k) =>
      new Promise((resolve) => {
        const ls = localStorage.getItem(k);
        const open = indexedDB.open("keyval-store");
        open.onerror = () => resolve(ls ? JSON.parse(ls).state : null);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("keyval")) return resolve(ls ? JSON.parse(ls).state : null);
          const get = db.transaction("keyval", "readonly").objectStore("keyval").get(k);
          // a persisted store is { state, version }; a document (a map, a text) is itself
          get.onsuccess = () => resolve(get.result ? (get.result.state !== undefined && "version" in get.result ? get.result.state : get.result) : ls ? JSON.parse(ls).state : null);
          get.onerror = () => resolve(null);
        };
      }),
    key,
  );
}

/** Follow a sign-in link as the reader does: the page opens, and the link is spent only when they press the button
 * (audit 11 F17). */
export async function followSignInLink(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.getByRole("button", { name: "ادخل", exact: true }).click();
}

/**
 * A verse's address with its panel open: beside the text on a desktop at once; on a phone the verse is shown whole and
 * its sheet waits for a tap on the verse's number (research 28 Q02), so the tap is made.
 */
export async function atVerse(page: Page, key: string) {
  const [s, a] = key.split(":");
  await page.goto(`/quran/${s}/${a}`);
  if ((page.viewportSize()?.width ?? 1440) < 900) await page.locator(`[data-verse-btn="${key}"]`).click();
}
