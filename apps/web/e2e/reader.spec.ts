import { expect, type Page, test } from "@playwright/test";
import { api, ar, arCount, arKey, atVerse, expectNoHorizontalScroll } from "./helpers";

/**
 * Reader v5 (PLAN P2, design 03): journey A and a regression test for each prototype bug that applies
 * to the Quran reader (inventory RDR-516…540, RDR-577…605). Numbers come from the API, never typed in.
 */

type WordPayload = {
  slug: string;
  ar: { full: string; translit: string };
  root: { key: string; ar_spaced: string; occurrences: number; lemma_count: number } | null;
  family: { members: { slug: string }[] }[];
};

const RETURNING = { state: { visited: true, onboarded: true, wordStates: {}, stars: {}, trail: [], progress: {}, proposals: [], savedTrails: [] }, version: 1 };

async function returning(page: Page, extra: Record<string, unknown> = {}) {
  await page.addInitScript((v) => localStorage.setItem("jadhr-personal", JSON.stringify(v)), { ...RETURNING, state: { ...RETURNING.state, ...extra } });
}

const panel = (page: Page) => page.locator(".reader-panel, .reader-sheet");

/** The lemma slug of the word at a location, from the sūra payload the page itself renders. */
async function slugAt(page: Page, loc: string): Promise<string> {
  const [s, a, p] = loc.split(":").map(Number);
  const d = await api<{ verses: { ayah: number; words: { position: number; lemma_slug: string }[] }[] }>(page, `/surahs/${s}`);
  return d.verses.find((v) => v.ayah === a)!.words.find((w) => w.position === p)!.lemma_slug;
}



test("journey A: tap a word → entry with its root counts → family → verse → tafsir", async ({ page }) => {
  await returning(page);
  const loc = "1:1:3";
  const slug = await slugAt(page, loc);
  const w = await api<WordPayload>(page, `/words/${slug}?at=${loc}`);
  expect(w.root?.key).toBe("رحم");

  await page.goto("/quran/1");
  await page.locator(`.w[data-w="${loc}"]`).click();
  // The address bar carries the selection (RDR-449/513) …
  await expect(page).toHaveURL(new RegExp(`[?&]w=${slug}&at=${loc.replace(/:/g, "(:|%3A)")}`));
  // … the word is marked in the text and its family underlined (RDR-553).
  await expect(page.locator(`.w[data-w="${loc}"]`)).toHaveClass(/is-selected/);
  await expect(page.locator('.w[data-w="1:1:4"]')).toHaveClass(/is-family/);
  // The entry states the root's counts exactly as the dataset has them.
  const p = panel(page);
  await expect(p.getByRole("heading", { name: w.ar.full })).toBeVisible();
  await expect(p.getByRole("button", { name: new RegExp(w.root!.ar_spaced) }).first()).toBeVisible();
  const occ = arCount(w.root!.occurrences, { one: "موضع واحد", two: "موضعان", few: "# مواضع", many: "# موضعًا", other: "# موضع" });
  const lem = arCount(w.root!.lemma_count, { one: "صيغة واحدة", two: "صيغتان", few: "# صيغ", many: "# صيغة", other: "# صيغة" });
  await expect(p.getByText(`${occ} • ${lem}`).first()).toBeVisible();
  // Every lemma on the root is in the family section.
  const family = p.locator('[data-section="family"]');
  await expect(family.locator(".family-group .word-chip")).toHaveCount(w.family.reduce((a, g) => a + g.members.length, 0));
  await expectNoHorizontalScroll(page);

  // The verse number opens verse mode with its tafsir, credited.
  await page.locator('[data-verse-btn="1:2"]').click();
  await expect(page).toHaveURL(/\/quran\/1\/2$/);
  await expect(p.getByText("التفسير الميسر").first()).toBeVisible();
});

test("a ?w= deep link takes the same path as a tap (RDR-539) and is recorded in the trail (RDR-587)", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  await expect(page.locator('.w[data-w="20:114:17"]')).toHaveClass(/is-selected/);
  await expect(panel(page).getByRole("heading", { name: "عِلْم" })).toBeVisible();
  const trail = await page.evaluate(() => JSON.parse(localStorage.getItem("jadhr-personal") ?? "{}").state?.trail ?? []);
  expect(trail.map((s: { id: string }) => s.id)).toContain("ilm");
});

test("a first visit to an address that names a verse opens the verse, not Ask (audit 27 F22)", async ({ page }) => {
  // the reader who follows a shared link or a search result reads what they came for
  await page.goto("/quran/2/255");
  await expect(page.locator('.w[data-w="2:255:1"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: "عن أي كلمة تتساءل؟" })).toHaveCount(0);
});

test("a returning reader is never sent back to Ask (RDR-516); a first visit through /read lands in Ask", async ({ page }) => {
  await page.goto("/read");
  await expect(page).toHaveURL(/\/quran\/1/);
  await expect(page.getByRole("heading", { name: "عن أي كلمة تتساءل؟" })).toBeVisible();
  // Leaving Ask and reloading keeps the reader in the text: the visit is remembered.
  await page.getByRole("button", { name: "اسأل" }).click();
  await page.reload();
  await expect(page.locator('.w[data-w="1:1:1"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: "عن أي كلمة تتساءل؟" })).toHaveCount(0);
});

test("Ask finds a word without vowels and Go deeper opens its full entry", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/1?mode=ask");
  await page.getByRole("textbox", { name: "عن أي كلمة تتساءل؟" }).fill("علم");
  const card = page.locator(".ask-card, .ask-deck").first();
  await expect(card).toContainText("ع ل م");
  await page.getByRole("button", { name: /تعمّق/ }).first().click();
  await expect(panel(page).locator("h2").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "عن أي كلمة تتساءل؟" })).toHaveCount(0);
  // the text goes to the place the card explains, so the verse the panel speaks of is on the page (audit 27 F12)
  const first = (await (await page.request.get("/api/v1/words/ilm?limit=1")).json()).attestations.items[0].location as string;
  await expect(page).toHaveURL(new RegExp(`/quran/${first.split(":")[0]}\\?`));
  await expect(page.locator(`.w[data-w="${first}"]`)).toBeInViewport();
});

test("links into a folded section open and scroll to it (RDR-527/589)", async ({ page }) => {
  await returning(page);
  await page.addInitScript(() =>
    localStorage.setItem("jadhr-prefs", JSON.stringify({ state: { layerOpen: { senses: true, family: false, patterns: false, lexica: false, timeline: false, usage: false } }, version: 2 })),
  );
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  const p = panel(page);
  const family = p.locator('[data-section="family"]');
  await expect(family.locator(".layer-head")).toHaveAttribute("aria-expanded", "false");
  await p.locator(".root-chip").click();
  await expect(family.locator(".layer-head")).toHaveAttribute("aria-expanded", "true");
  await expect(family.locator(".layer-head")).toBeInViewport();
});

test("tabs mode: a jump selects its tab and keeps it; every tab carries its count (RDR-201, 209, 589)", async ({ page }) => {
  await returning(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      "jadhr-prefs",
      JSON.stringify({ state: { panelTabs: true, layerOpen: { senses: true, family: false, patterns: false, lexica: false, timeline: false, usage: false } }, version: 2 }),
    ),
  );
  const w = await api<{ family: { members: unknown[] }[]; attestations: { total: number } }>(page, "/words/ilm?limit=0&at=20:114:17");
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  const p = panel(page);
  const familyTab = p.getByRole("tab", { name: /^أسرة الجذر/ });
  await expect(p.getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
  await p.locator(".root-chip").click();
  await expect(familyTab).toHaveAttribute("aria-selected", "true");
  // still selected well after the jump has been handled (it fell back after ~80 ms before)
  await page.waitForTimeout(600);
  await expect(familyTab).toHaveAttribute("aria-selected", "true");
  await expect(familyTab.locator(".tab-count")).toHaveText(ar(w.family.reduce((a, g) => a + g.members.length, 0)));
  await expect(p.getByRole("tab").last().locator(".tab-count")).toHaveText(ar(w.attestations.total));
});

test("folding the last open layer keeps Meanings open (RDR-577)", async ({ page }) => {
  await returning(page);
  await page.addInitScript(() =>
    localStorage.setItem("jadhr-prefs", JSON.stringify({ state: { layerOpen: { senses: true, family: false, patterns: false, lexica: false, timeline: false, usage: false } }, version: 2 })),
  );
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  const head = panel(page).locator('[data-section="senses"] .layer-head');
  await head.click();
  await expect(head).toHaveAttribute("aria-expanded", "true");
});

test("panel history: back and forward between entries (RDR-590)", async ({ page }) => {
  await returning(page);
  const head = async (loc: string) => {
    const slug = await slugAt(page, loc);
    return (await api<WordPayload>(page, `/words/${slug}`)).ar.full;
  };
  const [a, b] = [await head("1:1:3"), await head("1:2:2")];
  await page.goto("/quran/1");
  await page.locator('.w[data-w="1:1:3"]').click();
  await expect(panel(page).getByRole("heading", { name: a, exact: true })).toBeVisible();
  await page.locator('.w[data-w="1:2:2"]').click();
  await expect(panel(page).getByRole("heading", { name: b, exact: true })).toBeVisible();
  await panel(page).getByRole("button", { name: "رجوع" }).click();
  await expect(panel(page).getByRole("heading", { name: a, exact: true })).toBeVisible();
  await panel(page).getByRole("button", { name: "تقدّم" }).click();
  await expect(panel(page).getByRole("heading", { name: b, exact: true })).toBeVisible();
});

test("omnibox: Ctrl+K, a verse reference, Enter opens the verse (RDR-565)", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard shortcut");
  await returning(page);
  await page.goto("/quran/1");
  await page.locator('.w[data-w="1:1:1"]').waitFor();
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "ابحث في كل شيء" });
  await expect(box).toBeFocused();
  await box.fill("٢:٢٥٥");
  await expect(page.getByRole("option").first()).toContainText(arKey("2:255"));
  await box.press("Enter");
  await expect(page).toHaveURL(/\/quran\/2\/255$/);
});

test("cite: a dialog with a versioned permalink and the real access date; Esc returns focus (RDR-461/522)", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  const cite = panel(page).getByRole("button", { name: "استشهد" }).first();
  await cite.click();
  const dlg = page.getByRole("dialog", { name: "استشهد بهذا" });
  await expect(dlg).toBeVisible();
  const version = (await api<{ dataset: { version: string } }>(page, "/meta")).dataset.version;
  await expect(dlg).toContainText(version);
  await expect(dlg).toContainText("/word/20:114:17"); // the permalink matches the word cited at its place
  await expect(dlg).toContainText("«عِلْمًا» [طه: ١١٤، الكلمة ١٧]");
  const today = new Date().toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });
  await expect(dlg).toContainText(today);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(cite).toBeFocused();
});

test("/read resumes on the last verse read with the resume marker (RDR-572/592)", async ({ page }) => {
  await returning(page, { progress: { quran: { chapter: 2, passage: 40, at: Date.now() - 86_400_000 } } });
  await page.goto("/read");
  await expect(page).toHaveURL(/\/quran\/2#v40$/);
  await expect(page.locator("#v40 .resume-mark")).toBeVisible();
  await expect(page.locator("#v40")).toBeInViewport();
  // the rail says where the reader stopped (RDR-071, 497)
  if (!(await page.evaluate(() => document.querySelector(".reader-v5")?.getAttribute("data-bp") === "phone"))) {
    await expect(page.locator('.reader-rail [aria-current="page"] .rail-resume')).toContainText("توقفت عند الآية ٤٠");
  }
  // the marker steps aside on the verse in hand (RDR-138, 592)
  await page.locator('.w[data-w="2:40:1"]').click();
  await expect(page.locator("#v40 .resume-mark")).toHaveCount(0);
});

test("a lookup becomes the reading context and goes into today's session (RDR-113, 437, 441)", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  await expect(panel(page).getByRole("heading").first()).toBeVisible();
  // the store writes the lookup after the panel is drawn: read it once it has
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("jadhr-personal") ?? "{}").state);
  await expect.poll(async () => (await stored()).context ?? null).toMatchObject({ word: "ilm", root: "علم", verse: "20:114" });
  const st = await stored();
  const day = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  const today = st.sessions.find((x: { day: string }) => x.day === day);
  expect(today).toMatchObject({ text: "quran", words: ["ilm"], roots: ["علم"], verses: ["20:114"] });
  expect(today.lookups).toBeGreaterThanOrEqual(1);
});

test("verse tools: Roots drawer underlines the root in the sūra; Esc closes it", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/1");
  const tools = page.locator('[data-verse="1:2"] .passage-tools');
  await tools.locator('[data-tool="roots"]').click();
  await expect(tools.locator('[data-tool="roots"]')).toHaveAttribute("aria-pressed", "true");
  const drawer = page.locator('[data-verse="1:2"] .drawer');
  await drawer.getByRole("button", { name: /ح م د/ }).click();
  await expect(page.locator('.w[data-r="حمد"]').first()).toHaveClass(/is-focus/);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
});

test("keyboard: arrows move between words in reading order", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard");
  await returning(page);
  await page.goto("/quran/1");
  const first = page.locator('.w[data-w="1:1:1"]');
  await first.focus();
  await page.keyboard.press("ArrowLeft"); // reading order runs leftward in Arabic
  await expect(page.locator('.w[data-w="1:1:2"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator('.w[data-w="1:1:2"]')).toHaveClass(/is-selected/);
});

test("phone: the sheet opens at half height, under the header, and grows to full (RDR-532/605)", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone only");
  await returning(page);
  await page.goto("/quran/1");
  // a persisted open panel never covers the text on load
  await expect(page.locator(".reader-sheet")).toHaveCount(0);
  await page.locator('.w[data-w="1:1:3"]').click();
  const sheet = page.locator(".reader-sheet");
  await expect(sheet).toHaveAttribute("data-sheet", "half");
  const header = await page.locator(".reader-header").boundingBox();
  // the height moves, as the handoff's one longer animation (§2.4)
  expect(await sheet.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0.22s");
  await sheet.locator(".sheet-grabber").click();
  await expect(sheet).toHaveAttribute("data-sheet", "full");
  await page.waitForTimeout(300);
  const full = await sheet.boundingBox();
  expect(full!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await expectNoHorizontalScroll(page);
});

test("a first visit by a verse's address shows the verse: no tour over it, and on a phone no sheet over it (research 28 Q02)", async ({ page, isMobile }) => {
  await page.goto("/quran/2/255");
  const verse = page.locator('[data-verse="2:255"]');
  await expect(verse).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole("dialog", { name: "تعريف سريع" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/quran\/2\/255/);
  if (isMobile) {
    await expect(page.locator(".reader-v5")).not.toHaveAttribute("data-sheet", "open");
    const box = await verse.boundingBox();
    const vh = page.viewportSize()!.height;
    // the verse's first line is on the screen
    expect(box!.y).toBeLessThan(vh);
    expect(box!.y + 40).toBeGreaterThan(0);
  } else await expect(page.locator(".reader-panel")).toContainText("٢:٢٥٥");
  // nor over a second address opened in the same tab; the tour waits for a later visit
  await page.goto("/quran/18");
  await page.waitForTimeout(800);
  await expect(page.getByRole("dialog", { name: "تعريف سريع" })).toHaveCount(0);
  const later = await page.context().newPage();
  await later.goto("/quran/1");
  await expect(later.getByRole("dialog", { name: "تعريف سريع" })).toBeVisible();
});

test("onboarding: the demo word is عِلْمًا in Ṭā Hā 20:114 (RDR-570)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("jadhr-personal", JSON.stringify({ state: { visited: true, onboarded: false }, version: 1 })));
  await page.goto("/quran/1");
  const card = page.getByRole("dialog", { name: "تعريف سريع" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "أرني «عِلْمًا» في سورة طه" }).click();
  await expect(page).toHaveURL(/\/quran\/20/);
  await expect(page.locator('.w[data-w="20:114:17"]')).toHaveClass(/is-selected/);
  await expect(card).toContainText("كلمات كثيرة، جذر واحد.");
});

test("copy puts the reference after the verse text (RDR-555)", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await returning(page);
  await page.goto("/quran/1");
  await page.locator('[data-verse="1:2"]').hover();
  await page.locator('[data-verse="1:2"] [data-tool="copy"]').click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^﴿.+﴾ \[الفاتحة: ٢\]$/);
});

test("verse mode: the vetted occasions of revelation first, the classical books as their own closed layer (P2.5a, P3.9, D26)", async ({ page }) => {
  await returning(page);
  type K = { asbab: { text: string; work: string; source_id: string }[]; sources: Record<string, { attribution_ar: string }> };
  const k = await api<K>(page, "/verses/16:106/knowledge");
  const vetted = k.asbab.filter((a) => a.work === "tafsircenter");
  const classical = k.asbab.filter((a) => a.work !== "tafsircenter");
  expect(vetted.length).toBeGreaterThan(0);
  expect(classical.length).toBeGreaterThan(0);
  await atVerse(page, "16:106");
  const layer = panel(page).locator(".layer", { has: page.getByRole("button", { name: /أسباب النزول/ }) });
  const layerClassical = layer.locator(".kn-layer-classical");
  // vetted narrations are shown; the classical ones sit in their own layer, closed until asked for
  await expect(layer.locator(":scope .layer-body > .kn-item, :scope .kn-item:not(.kn-layer-classical .kn-item)")).toHaveCount(vetted.length);
  await expect(layer).toContainText(vetted[0].text.replace(/\s+/g, " ").trim().slice(0, 24));
  await expect(layer).toContainText(k.sources[vetted[0].source_id].attribution_ar);
  await expect(layerClassical).not.toHaveAttribute("open", "");
  await expect(layerClassical.locator("summary")).toContainText("الواحدي والسيوطي");
  await layerClassical.locator("summary").click();
  await expect(layerClassical.locator(".kn-item")).toHaveCount(classical.length);
  await expect(layerClassical).toContainText("دون حكم على صحتها");

  // a verse only the classical books treat: no vetted narration, said so; their layer still closed
  const only = await api<K>(page, "/verses/102:1/knowledge");
  expect(only.asbab.every((a) => a.work !== "tafsircenter")).toBeTruthy();
  await atVerse(page, "102:1");
  const l2 = panel(page).locator(".layer", { has: page.getByRole("button", { name: /أسباب النزول/ }) });
  await expect(l2).toContainText("لا رواية محقَّقة");
  await expect(l2.locator(".kn-layer-classical")).not.toHaveAttribute("open", "");
});

test("wujūh: a Quranic word's senses from the classical books, the sense citing this verse marked (P3.1)", async ({ page }) => {
  await returning(page);
  type Rel = { wujuh: { senses: { id: string; verses: string[] }[] }[] };
  const rel = await api<Rel>(page, "/words/ilm/relations");
  const att = await api<{ data: { location: string; verse_key: string }[] }>(page, "/words/ilm/attestations?limit=200");
  const cited = new Set(rel.wujuh.flatMap((e) => e.senses.flatMap((s) => s.verses)));
  const hit = att.data.find((a) => cited.has(a.verse_key))!;
  expect(hit, "an occurrence of عِلْم in a verse the wujūh books cite").toBeTruthy();
  const [s] = hit.verse_key.split(":");
  await page.goto(`/quran/${s}?w=ilm&at=${hit.location}`);
  const p = panel(page);
  await expect(p.getByText("الوجوه في القرآن")).toBeVisible();
  await expect(p.locator(".wujuh-sense.is-here").first()).toBeVisible();
  await expect(p.locator(".wujuh-sense.is-here .verse-chip.is-here").first()).toHaveText(arKey(hit.verse_key));
});

test("About this sūra opens its card from the chapter head, verbatim (P3.9)", async ({ page }) => {
  await returning(page);
  const card = await api<{ card: { names: string } }>(page, "/surahs/1/card");
  await page.goto("/quran/1");
  await page.getByRole("button", { name: "عن السورة" }).first().click();
  await expect(page).toHaveURL(/[?&]mode=about/);
  const p = panel(page);
  await expect(p.getByRole("heading", { name: "سورة الفاتحة" })).toBeVisible();
  await expect(p).toContainText(card.card.names.replace(/\s+/g, " ").trim().slice(0, 20));
});

test("browser back and forward step through what was opened (P2.2)", async ({ page }) => {
  await returning(page);
  const [a, b] = [await slugAt(page, "1:1:3"), await slugAt(page, "1:2:2")];
  await page.goto("/quran/1");
  await page.locator('.w[data-w="1:1:3"]').click();
  await expect(page).toHaveURL(new RegExp(`w=${a}`));
  await page.locator('.w[data-w="1:2:2"]').click();
  await expect(page).toHaveURL(new RegExp(`w=${b}`));
  await page.locator('[data-verse-btn="1:3"]').click();
  await expect(page).toHaveURL(/\/quran\/1\/3$/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`w=${b}`));
  await expect(page.locator('.w[data-w="1:2:2"]')).toHaveClass(/is-selected/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`w=${a}`));
  await expect(page.locator('.w[data-w="1:1:3"]')).toHaveClass(/is-selected/);
  await page.goForward();
  await expect(page.locator('.w[data-w="1:2:2"]')).toHaveClass(/is-selected/);
});

test("the trail records verses and roots as steps (RDR-568)", async ({ page, isMobile }) => {
  test.skip(isMobile, "the rail is an overlay on phones");
  await returning(page);
  await page.goto("/quran/1");
  await page.locator('.w[data-w="1:1:3"]').click();
  await page.locator('[data-verse-btn="1:2"]').click();
  await page.locator(".reader-rail .rail-root").first().click();
  await page.locator('.w[data-w="1:2:2"]').click();
  const crumbs = panel(page).locator(".trail .trail-step");
  await expect(crumbs).toHaveCount(4);
  await expect(crumbs.nth(1)).toHaveAttribute("data-kind", "verse");
  await expect(crumbs.nth(2)).toHaveAttribute("data-kind", "root");
  await crumbs.nth(1).click();
  await expect(page).toHaveURL(/\/quran\/1\/2$/);
});

test("back to the step before the last is going back: the trail ends there, the word not listed twice (audit 27 F20)", async ({ page, isMobile }) => {
  test.skip(isMobile, "the verse button is reached by hover on desktop");
  await returning(page);
  await page.goto("/quran/1");
  await page.locator('.w[data-w="1:1:3"]').click();
  await page.locator('.w[data-w="1:2:2"]').click();
  await page.locator('[data-verse-btn="1:2"]').click();
  await page.locator('.w[data-w="1:2:2"]').click();
  const crumbs = panel(page).locator(".trail .trail-step");
  await expect(crumbs).toHaveCount(2);
  await expect(crumbs.nth(1)).toHaveAttribute("data-kind", "word");
});

test("phone: putting the sheet away keeps the word, with its gloss under the verse (RDR-605); the word stays above the sheet (RDR-416)", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone only");
  await returning(page);
  await page.goto("/quran/2");
  const word = page.locator('.w[data-w="2:7:5"]');
  await word.click();
  const sheet = page.locator(".reader-sheet");
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(500);
  const [w, s] = [await word.boundingBox(), await sheet.boundingBox()];
  expect(w!.y + w!.height).toBeLessThanOrEqual(s!.y);
  await sheet.getByRole("button", { name: "إخفاء اللوحة" }).click();
  await expect(sheet).toHaveCount(0);
  const gloss = page.locator('[data-gloss="2:7"] .inline-gloss');
  await expect(gloss).toBeVisible();
  await expect(word).toHaveClass(/is-selected/);
  await gloss.click();
  await expect(page.locator(".reader-sheet")).toBeVisible();
});

test("a verse note shows under its verse (marginalia)", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/1");
  await page.locator('[data-verse-btn="1:2"]').click(); // the open verse shows all its tools, on phones too
  await page.locator('[data-verse="1:2"] [data-tool="note"]').click();
  await page.locator('[data-verse="1:2"] .drawer textarea').fill("الحمد ثناء");
  await page.locator('[data-verse="1:2"] .drawer').getByRole("button", { name: "احفظ الملاحظة" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-note="1:2"] .margin-note')).toContainText("الحمد ثناء");
  await page.reload();
  await expect(page.locator('[data-note="1:2"] .margin-note')).toContainText("الحمد ثناء");
});

test("every word opens an entry: the Quranic initials and free pronouns by location (RDR-547/548)", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/2");
  await page.locator('.w[data-w="2:1:1"]').click();
  await expect(page).toHaveURL(/[?&]at=2(:|%3A)1(:|%3A)1/);
  const p = panel(page);
  await expect(p.getByRole("heading", { name: "الٓمٓ" })).toBeVisible();
  await expect(p).toContainText("حروف مقطّعة");
  await p.getByRole("button", { name: /تفسير الآية/ }).click();
  await expect(page).toHaveURL(/\/quran\/2\/1$/);
  await page.goto("/word/2:255:5");
  await expect(panel(page).getByRole("heading", { name: "هُوَ" })).toBeVisible();
  await expect(panel(page)).toContainText("ضمير");
});

test("a word with no lemma gets the grammar band and, on a phone, its gloss under the verse (RDR-136, 137)", async ({ page, isMobile }) => {
  await returning(page);
  await page.addInitScript(() => localStorage.setItem("jadhr-prefs", JSON.stringify({ state: { grammarBand: true }, version: 2 })));
  const w = await api<{ text_uthmani: string; features: { pos: { ar: string } } }>(page, "/words/2:255:5");
  await page.goto("/quran/2#v255");
  await page.locator('.w[data-w="2:255:5"]').click();
  if (!isMobile) {
    const band = page.locator('[data-band="2:255"]');
    await expect(band).toContainText(w.text_uthmani);
    await expect(band).toContainText(w.features.pos.ar);
    return;
  }
  const sheet = page.locator(".reader-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "إخفاء اللوحة" }).click();
  const gloss = page.locator('[data-gloss="2:255"] .inline-gloss');
  await expect(gloss).toContainText(w.text_uthmani);
  await expect(gloss).toContainText("بلا جذر");
});

test("study mode: words are marked only by the reader, and the rail shows each sūra's coverage (D20, RDR-552/571)", async ({ page, isMobile }) => {
  test.skip(isMobile, "the rail is an overlay on phones");
  await returning(page);
  await page.addInitScript(() => localStorage.setItem("jadhr-prefs", JSON.stringify({ state: { wordStates: true }, version: 2 })));
  const sets = await api<{ data: Record<string, string[]> }>(page, "/surahs/lemma-sets");
  await page.goto("/quran/112");
  const first = page.locator('.w[data-w="112:1:1"]');
  await first.click();
  // a tap opens the word but does not mark it
  const states = () => page.evaluate(() => JSON.parse(localStorage.getItem("jadhr-personal") ?? "{}").state?.wordStates ?? {});
  expect(Object.keys(await states())).toHaveLength(0);
  const slug = await first.getAttribute("data-l");
  await panel(page).getByRole("button", { name: "معروفة" }).click();
  expect((await states())[slug!]).toBe("known");
  await expect(first).not.toHaveClass(/is-new/);
  // set back to "new" explicitly, the word is marked new again (RDR-106, 535)
  await panel(page).getByRole("button", { name: "جديدة" }).click();
  expect((await states())[slug!]).toBe("new");
  await expect(first).toHaveClass(/is-new/);
  await panel(page).getByRole("button", { name: "معروفة" }).click();
  const pct = new Intl.NumberFormat("ar-EG", { style: "percent", maximumFractionDigits: 0 }).format(1 / sets.data["112"].length);
  await expect(page.locator('.reader-rail [aria-current="page"]')).toContainText(pct);
});

test("rail: every root of the sūra is reachable, each with its transliteration (RDR-073)", async ({ page, isMobile }) => {
  test.skip(isMobile, "the rail is an overlay on phones");
  await returning(page);
  const r = await api<{ data: { key: string; translit: string }[] }>(page, "/surahs/2/roots");
  expect(r.data.length).toBeGreaterThan(60);
  await page.goto("/quran/2");
  const list = page.locator(".reader-rail").getByRole("list", { name: "جذور هذه السورة" });
  await expect(list.locator("li")).toHaveCount(60);
  await page.locator(".reader-rail").getByRole("button", { name: `كل جذور السورة (${ar(r.data.length)})` }).click();
  await expect(list.locator("li")).toHaveCount(r.data.length);
  await expect(list.locator("li").last()).toContainText(r.data[r.data.length - 1].translit);
});

test("rail: ajzāʾ and a mushaf page take the reader where they begin (P2.1)", async ({ page, isMobile }) => {
  test.skip(isMobile, "the rail is an overlay on phones");
  await returning(page);
  const d = await api<{ juz: { number: number; surah: number; ayah: number }[] }>(page, "/divisions");
  await page.goto("/quran/1");
  const rail = page.locator(".reader-rail");
  await rail.getByRole("button", { name: "الأجزاء" }).click();
  const j4 = d.juz[3];
  await rail.locator(`a[href$="/quran/${j4.surah}#v${j4.ayah}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/quran/${j4.surah}#v${j4.ayah}$`));
  await expect(page.locator(`#v${j4.ayah}`)).toBeInViewport();
  const pg = await api<{ verses: { surah: number; ayah: number }[] }>(page, "/pages/300");
  await rail.getByRole("button", { name: "الصفحة" }).click();
  await rail.getByRole("textbox").fill("٣٠٠");
  await rail.getByRole("button", { name: "اذهب إلى الصفحة" }).click();
  await expect(page).toHaveURL(new RegExp(`/quran/${pg.verses[0].surah}#v${pg.verses[0].ayah}$`));
});

test("In the Quran: the whole root and a sūra filter (RDR-558)", async ({ page }) => {
  await returning(page);
  const all = await api<{ total: number }>(page, "/words/ilm/attestations?scope=root&surah=2&limit=1");
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  const p = panel(page);
  const usage = p.locator('[data-section="usage"]');
  await usage.locator(".layer-head").click();
  await usage.getByRole("button", { name: /الجذر كله/ }).click();
  await usage.getByRole("combobox").selectOption("2");
  await expect(usage).toContainText(`المطابق: ${new Intl.NumberFormat("ar-EG").format(all.total)}`);
  await expect(usage.locator(".kwic-row").first()).toContainText("٢:");
});

test("tafsir side by side: up to three works at once (P2.10)", async ({ page }) => {
  await returning(page);
  await atVerse(page, "2:255");
  const p = panel(page);
  await p.getByRole("button", { name: "جنبًا إلى جنب" }).click();
  await expect(p.locator(".tafsir-cols.is-compare > article")).toHaveCount(2);
  const chips = p.getByRole("group", { name: "اختر التفسير" }).locator('button[aria-pressed="false"]');
  await chips.first().click();
  await expect(p.locator(".tafsir-cols.is-compare > article")).toHaveCount(3);
  await chips.first().click();
  await expect(p.locator(".tafsir-cols.is-compare > article")).toHaveCount(3);
});

test("al-Saʿdī's rules stand under the verses they quote: each rule under its title, the citation marked and one tap away (D-TAF1)", async ({ page }) => {
  await returning(page);
  await atVerse(page, "2:228");
  const p = panel(page);
  // the tafsirs are named as readers call them, the full title on the credit
  const chips = p.getByRole("group", { name: "اختر التفسير" });
  await expect(chips.getByRole("button", { name: "الواحدي" })).toBeVisible();
  await chips.getByRole("button", { name: "قواعد السعدي" }).click();
  const work = p.locator('article[data-work="saadi-qawaid"]');
  await expect(work.locator(".tafsir-scope")).toContainText("لا تفسير مرتب على الآيات");
  await expect(work).toContainText("يستشهد بها في ٣ قواعد");
  const rules = work.locator("details.tafsir-rule");
  await expect(rules).toHaveCount(3);
  await expect(rules.first()).toHaveAttribute("open", "");
  await expect(rules.nth(1)).not.toHaveAttribute("open", "");
  await expect(rules.first().locator(".tafsir-rule-head")).toContainText("القاعدة");
  // the place it quotes 2:228: marked, and brought into view
  const cite = rules.first().locator("mark.tafsir-cite").first();
  await expect(cite).toContainText("[البقرة: ٢٢٨]");
  await rules.first().getByRole("button", { name: "إلى موضع الاستشهاد بالآية" }).click();
  await expect(cite).toBeInViewport();
  await expect(work).toContainText("مكتبة الرشد");
  // a verse the book does not quote says so
  await atVerse(page, "1:1");
  await panel(page).getByRole("group", { name: "اختر التفسير" }).getByRole("button", { name: "قواعد السعدي" }).click();
  await expect(panel(page).locator('article[data-work="saadi-qawaid"]')).toContainText("لم يستشهد المؤلف بهذه الآية في هذا الكتاب.");
  await expectNoHorizontalScroll(page);
});

test("the owner's four tafsirs: a sūra's introduction opens its first passage, the print's notes folded under it, what a work is said where the reader needs it (D-TAF1)", async ({ page }) => {
  await returning(page);
  await atVerse(page, "2:1");
  const p = panel(page);
  const chips = p.getByRole("group", { name: "اختر التفسير" });
  const bare = (el: Element) => (el.textContent ?? "").normalize("NFC").replace(/[\u064B-\u0652\u0670]/g, "");
  // Ibn ʿĀshūr: al-Baqara's introduction, then al-Baqara 1; his notes folded at the passage's foot
  await chips.getByRole("button", { name: "ابن عاشور" }).click();
  const ashur = p.locator('article[data-work="ibn-ashur"]');
  await expect.poll(() => ashur.evaluate(bare)).toContain("سورة البقرة");
  const notes = ashur.locator("details.tafsir-notes");
  await expect(notes.first()).not.toHaveAttribute("open", "");
  await notes.first().locator("summary").click();
  await expect(notes.first()).toContainText("(١)");
  await expect(ashur).toContainText("الدار التونسية للنشر");
  // Darwaza: his order of revelation, said before his text
  await chips.getByRole("button", { name: "دروزة" }).click();
  const darwaza = p.locator('article[data-work="darwaza"]');
  await expect(darwaza.locator(".tafsir-scope")).toContainText("ترتيب نزول السور");
  await expect(darwaza).toContainText("سورة البقرة");
  // the Ẓilāl: the sūra's introduction opens its first lesson
  await chips.getByRole("button", { name: "الظلال" }).click();
  await expect(p.locator('article[data-work="zilal"]')).toContainText("دار الشروق");
  // Ibn Taymiyya's Daqāʾiq: only part of the book, and only where it quotes the verse
  await atVerse(page, "16:98");
  await panel(page).getByRole("group", { name: "اختر التفسير" }).getByRole("button", { name: "ابن تيمية" }).click();
  const daqaiq = panel(page).locator('article[data-work="daqaiq"]');
  await expect(daqaiq.locator(".tafsir-scope")).toContainText("أجزاء من المجلدات الثلاثة الأولى");
  await expect(daqaiq.locator("mark.tafsir-cite").first()).toBeAttached();
  // a verse the digital text lacks says so
  await atVerse(page, "58:16");
  await panel(page).getByRole("group", { name: "اختر التفسير" }).getByRole("button", { name: "ابن عاشور" }).click();
  await expect(panel(page).locator('article[data-work="ibn-ashur"]')).toContainText("لا يوجد نص لهذه الآية في هذا العمل.");
  await expectNoHorizontalScroll(page);
});

test("a commentary that heads many verses at once is opened at the place it takes this verse up (B73)", async ({ page }) => {
  await returning(page);
  // Ibn ʿĀshūr's al-Fātiḥa is one passage of 211,000 characters: at 1:5 the reader is taken to «[٥] إِيَّاكَ نَعْبُدُ»
  await atVerse(page, "1:5");
  const p = panel(page);
  await p.getByRole("group", { name: "اختر التفسير" }).getByRole("button", { name: "ابن عاشور" }).click();
  const work = p.locator('article[data-work="ibn-ashur"]');
  const place = work.locator("mark.tafsir-cite");
  await expect(place).toHaveCount(1);
  await expect(place).toContainText("[٥]");
  await work.getByRole("button", { name: "إلى حيث يتناول هذه الآية" }).click();
  await expect(place).toBeInViewport({ timeout: 15_000 });
  // a passage over one verse has nothing to jump to
  await atVerse(page, "2:2");
  await expect(panel(page).getByRole("button", { name: "إلى حيث يتناول هذه الآية" })).toHaveCount(0);
});

test("the word opened is marked where each tafsir names it, side by side, and a tafsir that does not says so (B3)", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/1");
  // الرحمن in 1:3, then its verse
  await page.locator('.w[data-w="1:3:1"]').click();
  await page.locator('[data-verse-btn="1:3"]').click();
  const p = panel(page);
  await expect(p.getByText(/معلَّمة حيث يذكرها كل تفسير/)).toBeVisible();
  // al-Muyassar names it: marked whatever its vowels
  const one = p.locator(".tafsir-cols > article").first();
  await expect(one.locator("mark.tafsir-mark").first()).toBeVisible();
  // side by side, each column marks it or says it does not name it
  await p.getByRole("button", { name: "جنبًا إلى جنب" }).click();
  const cols = p.locator(".tafsir-cols.is-compare > article");
  await expect(cols).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    const col = cols.nth(i);
    await expect.poll(async () => (await col.locator("mark.tafsir-mark").count()) > 0 || (await col.getByText("لا يذكر هذا التفسير الكلمة بلفظها في هذا الموضع.").count()) > 0).toBe(true);
  }
  // the marks go and come back on the reader's word
  await p.getByRole("button", { name: "أزل العلامة" }).click();
  await expect(p.locator("mark.tafsir-mark")).toHaveCount(0);
  await p.getByRole("button", { name: "علِّمها" }).click();
  await expect(p.locator("mark.tafsir-mark").first()).toBeVisible();
});

test("recitation speed cycles 1×, 0.75×, 0.5× and repeat toggles (RDR-554)", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/1");
  const speed = page.getByRole("button", { name: /سرعة التلاوة/ });
  await expect(speed).toHaveText("1×");
  await speed.click();
  await expect(speed).toHaveText("0.75×");
  await speed.click();
  await expect(speed).toHaveText("0.5×");
  const repeat = page.getByRole("button", { name: "كرّر الآية" });
  await repeat.click();
  await expect(repeat).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: /سرعة التلاوة/ })).toHaveText("0.5×");
});

test("cite a dictionary article by the Arabic convention (RDR-566)", async ({ page }) => {
  await returning(page);
  await page.addInitScript(() =>
    localStorage.setItem("jadhr-prefs", JSON.stringify({ state: { layerOpen: { senses: false, family: false, patterns: false, lexica: true, timeline: false, usage: false } }, version: 2 })),
  );
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  const lex = panel(page).locator('[data-section="lexica"]');
  const article = lex.locator(".dict-article").first();
  const title = await article.locator("header .ar-classical").first().innerText();
  await article.getByRole("button", { name: "استشهد" }).click();
  const dlg = page.getByRole("dialog", { name: "استشهد بهذا" });
  await expect(dlg).toContainText(`${title}، مادة (ع ل م)`);
});

test("the dictionaries come in the order their compilers died, Kitāb al-ʿAyn first, and Tāj al-ʿArūs is among them (RDR-047, 048…056, 235)", async ({ page }) => {
  await returning(page);
  await page.addInitScript(() =>
    localStorage.setItem("jadhr-prefs", JSON.stringify({ state: { layerOpen: { senses: false, family: false, patterns: false, lexica: true, timeline: false, usage: false } }, version: 2 })),
  );
  const w = await api<{ dict_articles: { id: string; death_ce: number | null }[] }>(page, "/words/ilm?limit=0&at=20:114:17");
  const byDeath = [...w.dict_articles].sort((a, b) => (a.death_ce ?? 9999) - (b.death_ce ?? 9999)).map((d) => d.id);
  expect(w.dict_articles.map((d) => d.id)).toEqual(byDeath);
  expect(byDeath[0]).toBe("ayn");
  for (const id of ["ayn", "tahdhib", "qamus", "taj"]) expect(byDeath).toContain(id);
  await page.goto("/quran/20?w=ilm&at=20:114:17");
  const lex = panel(page).locator('[data-section="lexica"]');
  await expect(lex.locator(".dict-article")).toHaveCount(byDeath.length);
  expect(await lex.locator(".dict-article").evaluateAll((els) => els.map((e) => e.getAttribute("data-dict")))).toEqual(byDeath);
});

test("omnibox: a juzʾ number opens the reader where it begins (RDR-565)", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard shortcut");
  await returning(page);
  const d = await api<{ juz: { surah: number; ayah: number }[] }>(page, "/divisions");
  await page.goto("/quran/1");
  await page.locator('.w[data-w="1:1:1"]').waitFor();
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "ابحث في كل شيء" });
  await box.fill("الجزء ٣");
  await expect(page.getByRole("option").first()).toContainText("بداية");
  await box.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/quran/${d.juz[2].surah}#v${d.juz[2].ayah}$`));
});

test("standard spelling is a labelled line under the mushaf text, never instead of it (D7)", async ({ page }) => {
  await returning(page);
  await page.addInitScript(() => localStorage.setItem("jadhr-prefs", JSON.stringify({ state: { imlaeiLine: true }, version: 2 })));
  const v = await api<{ text_imlaei: string; tokens: { text: string }[] }>(page, "/verses/1:2");
  await page.goto("/quran/1");
  const line = page.locator('[data-verse="1:2"] .verse-imlaei');
  await expect(line).toBeVisible();
  await expect(line).toContainText(v.text_imlaei);
  await expect(page.locator('[data-verse="1:2"] .verse-line')).toContainText(v.tokens[0].text);
});

test("phone: touch targets meet the design's sizes (RDR-586)", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone only");
  await returning(page);
  await page.goto("/quran/1?w=rahman&at=1:1:3");
  // layout height (offsetHeight), not the painted box: a popover's opening scale animation shrinks the latter
  const sizes = async (sel: string) => page.locator(sel).evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent).map((e) => (e as HTMLElement).offsetHeight));
  await expect(page.locator(".reader-sheet .layer-head").first()).toBeVisible();
  for (const [sel, min] of [
    [".reader-header button, .reader-header a.hdr-btn", 40],
    [".reader-sheet .panel-icon", 44],
    [".reader-sheet .panel-top .hdr-btn", 44],
    [".reader-sheet .layer-head", 48],
    ['.passage[data-hot] .ptool', 40],
    [".reader-sheet .entry-actions .btn", 44],
  ] as const) {
    const hs = await sizes(sel);
    expect(hs.length, sel).toBeGreaterThan(0);
    expect(Math.min(...hs), sel).toBeGreaterThanOrEqual(min);
  }
  await page.getByRole("button", { name: "المزيد" }).click();
  const items = await sizes(".more-menu > *");
  expect(Math.min(...items)).toBeGreaterThanOrEqual(44);
});

test("the hairline reports the reading position in the sūra and the mushaf", async ({ page }) => {
  await returning(page);
  await page.goto("/quran/2#v100");
  const bar = page.getByRole("progressbar", { name: "موضع القراءة" });
  await expect(bar).toHaveAttribute("aria-valuetext", /من السورة • الصفحة .+ من ٦٠٤/);
  const now = Number(await bar.getAttribute("aria-valuenow"));
  expect(now).toBeGreaterThan(0);
});

test("English: the translation under each verse names its work, and the reader can choose another (RDR-557)", async ({ page, isMobile }) => {
  test.skip(isMobile, "the Reading popover sits in the ⋯ menu on phones");
  await returning(page);
  type W = { work: { title_en: string }; passages: { from_ayah: number; text: string }[] };
  const [saheeh, rwwad] = await Promise.all([api<W>(page, "/works/saheeh/surahs/1"), api<W>(page, "/works/rwwad/surahs/1")]);
  await page.goto("/en/quran/1");
  const line = page.locator('[data-inline="1:2"] .inline-translation');
  await expect(line.locator(".inline-tr-text")).toHaveText(saheeh.passages.find((p) => p.from_ayah === 2)!.text);
  await expect(line.locator(".inline-credit")).toContainText(saheeh.work.title_en);
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await page.getByRole("dialog", { name: "Reading preferences" }).getByRole("combobox", { name: "Translation" }).selectOption("rwwad");
  await expect(line.locator(".inline-tr-text")).toHaveText(rwwad.passages.find((p) => p.from_ayah === 2)!.text);
  await expect(line.locator(".inline-credit")).toContainText(rwwad.work.title_en);
});

