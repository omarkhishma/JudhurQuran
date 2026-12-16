"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { MarksToggle } from "@/components/ui/MarksToggle";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { useMarks } from "@/lib/reader/marks";
import { pageOf, relBookHref, relSectionHref, type RootBookSection, type RootBookSections as Data } from "@/lib/relbooks";
import { SectionText } from "./SectionText";

const FIRST = 3;
const EXCERPT = 240;
const arDigits = (s: string) => s.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);

/** A root's sections in the books of wujūh, furūq and aḍdād (P11.1f), book by book in the order their authors died:
 * the book's own section on a word of the root, then the sections that name one; each read whole in place or on its
 * own page. Which sections concern the root is our reading, said once above them; the text is the book's. */
export function RootBookSections({ data }: { data: Data }) {
  const t = useTranslations("relbooks");
  const locale = useLocale();
  const shown = useMarks();
  const [whole, setWhole] = useState<Record<string, boolean>>({});
  const [all, setAll] = useState<Record<string, boolean>>({});
  if (!data.data.length) return null;
  const n = (x: number) => formatNumber(x, locale);
  const pg = (s: RootBookSection) => {
    const p = pageOf(s);
    return p ? t("page", { page: locale === "ar" ? arDigits(p) : p }) : null;
  };
  return (
    <section className="mt-8" aria-labelledby="relbooks-h">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="relbooks-h" className="text-[17px] font-semibold">
          {t("rootTitle")}
        </h2>
        <MarksToggle />
      </div>
      <p className="mb-3 max-w-[72ch] text-[13px] leading-relaxed text-t3">{t("rootLead")}</p>
      <div className="flex flex-col gap-4">
        {data.data.map(({ book, total, sections }) => {
          const list = all[book.id] ? sections : sections.slice(0, FIRST);
          return (
            <article key={book.id} className="card p-4 md:p-5" aria-labelledby={`rb-${book.id}`}>
              <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 id={`rb-${book.id}`} className="ar-classical text-[19px] text-t1" lang="ar">
                  {book.title_ar}
                </h3>
                <p className="text-[12.5px] text-t3">
                  {locale === "ar" ? t("author", { author: book.author_ar, death: n(book.death_hijri ?? 0) }) : `${book.author_en}${book.death_ce ? ` (d. ${book.death_ce})` : ""}`}
                  {" · "}
                  {t(`kind_${book.kind}`)}
                </p>
              </header>
              <ol className="flex flex-col divide-y divide-line">
                {list.map((s) => {
                  const open = whole[s.id];
                  // what a reader sees first: the book's passage that names the root's word, else the section's start
                  const lead = s.why === "names" && s.hit ? s.hit.split("\n")[0] : s.body_ar;
                  const long = s.body_ar.length > EXCERPT || lead !== s.body_ar;
                  return (
                    <li key={s.id} className="flex flex-col gap-1.5 py-3">
                      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="ar-classical text-[18px] text-root" lang="ar">
                          {s.heading_ar}
                        </span>
                        <span className={"state-chip " + (s.why === "own" ? "is-approved" : "")}>{s.why === "own" ? t("whyOwn") : t("whyNames", { words: (s.named ?? []).join("، ") })}</span>
                        {pg(s) && <span className="text-[11.5px] text-t3">{pg(s)}</span>}
                      </p>
                      {long && !open ? (
                        <p className="ar-classical text-[17px] leading-[1.95] text-t1" lang="ar" dir="rtl">
                          {lead.length > EXCERPT ? `${shown(lead.slice(0, EXCERPT).replace(/\s+\S*$/, ""))}…` : shown(lead)}
                        </p>
                      ) : (
                        <SectionText text={s.body_ar} className="text-[17px]" />
                      )}
                      <p className="flex flex-wrap gap-2">
                        {long && (
                          <button type="button" className="btn min-h-[40px]" aria-expanded={!!open} onClick={() => setWhole((w) => ({ ...w, [s.id]: !open }))}>
                            {open ? t("showLess") : t("showWhole")}
                          </button>
                        )}
                        <Link href={relSectionHref(book.id, s.seq)} className="btn min-h-[40px]">
                          {t("openSection")}
                        </Link>
                      </p>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 flex flex-wrap items-center gap-3">
                {sections.length > FIRST && (
                  <button type="button" className="btn min-h-[40px]" aria-expanded={!!all[book.id]} onClick={() => setAll((a) => ({ ...a, [book.id]: !a[book.id] }))}>
                    {all[book.id] ? t("showLess") : t("moreSections", { n: n(sections.length) })}
                  </button>
                )}
                <Link href={relBookHref(book.id)} className="text-[13px] text-root underline underline-offset-2">
                  {t("openBook")}
                </Link>
              </p>
              {all[book.id] && total > sections.length && <p className="mt-1 text-[12px] text-t3">{t("capped", { shown: n(sections.length), total: n(total) })}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
