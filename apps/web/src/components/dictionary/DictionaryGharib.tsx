"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { MarksToggle } from "@/components/ui/MarksToggle";
import { Link } from "@/i18n/navigation";
import type { DictGharibWork } from "@/lib/dictionary";
import { cnt, formatNumber } from "@/lib/format";
import { useMarks } from "@/lib/reader/marks";

const FIRST = 5;

/** The Quran gharīb works on a root (P11.1e): each work's glosses on the root's words, verbatim, in the mushaf's
 * order, every one opening its verse; the first few shown, the rest on request; the work's credit under it. */
export function DictionaryGharib({ works }: { works: DictGharibWork[] }) {
  const t = useTranslations("dictionary");
  const locale = useLocale();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const shownText = useMarks();
  if (!works.length) return null;
  const n = (x: number) => formatNumber(x, locale);
  return (
    <section className="mt-8" aria-labelledby="gharib-h">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="gharib-h" className="text-[17px] font-semibold">
          {t("gharibTitle")}
        </h2>
        <MarksToggle />
      </div>
      <p className="mb-3 max-w-[70ch] text-[13px] leading-relaxed text-t3">{t("gharibLead")}</p>
      <div className="flex flex-col gap-4">
        {works.map((w) => {
          const all = open[w.id];
          const shown = all ? w.glosses : w.glosses.slice(0, FIRST);
          return (
            <article key={w.id} className="card p-4 md:p-5" aria-labelledby={`gharib-${w.id}`}>
              <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 id={`gharib-${w.id}`} className="ar-classical text-[19px] text-t1" lang="ar">
                  {w.title_ar}
                </h3>
                <p className="text-[12.5px] text-t3">
                  {locale === "ar" ? `${w.author_ar}${w.death_hijri ? ` (ت ${n(w.death_hijri)}هـ)` : ""}` : `${w.author_en}${w.death_ce ? ` (d. ${w.death_ce} CE)` : ""}`}
                  {" · "}
                  {t("gharibCount", cnt(w.total, locale))}
                </p>
              </header>
              <ol className="flex flex-col divide-y divide-line">
                {shown.map((g) => (
                  <li key={g.id} className="flex flex-col gap-1 py-2.5 md:flex-row md:gap-4">
                    <Link href={`/quran/${g.surah}/${g.ayah}`} className="shrink-0 text-[13px] text-root underline decoration-root/40 underline-offset-4 hover:decoration-root md:w-[9.5rem]">
                      {t("gharibVerse", { surah: locale === "ar" ? g.surah_ar : g.surah_translit, ayah: n(g.ayah) })}
                    </Link>
                    <p className="ar-classical flex-1 text-[17px] leading-[1.9] text-t1" lang="ar" dir="rtl">
                      {shownText(g.gloss)}
                      {g.page_ref && <span className="ms-2 whitespace-nowrap font-sans text-[11.5px] text-t3">{t("gharibPage", { page: g.page_ref })}</span>}
                    </p>
                  </li>
                ))}
              </ol>
              {w.glosses.length > FIRST && (
                <button type="button" className="btn mt-2 min-h-[40px]" aria-expanded={!!all} onClick={() => setOpen((o) => ({ ...o, [w.id]: !all }))}>
                  {all ? t("gharibShowFewer") : t("gharibShowAll", { n: n(w.glosses.length) })}
                </button>
              )}
              {all && w.total > w.glosses.length && <p className="mt-2 text-[12px] text-t3">{t("gharibCapped", { shown: n(w.glosses.length), total: n(w.total) })}</p>}
              <details className="mt-3 text-[12px] text-t3">
                <summary className="cursor-pointer">{t("edition")}</summary>
                <p className="mt-1 leading-relaxed">{locale === "ar" ? w.attribution_ar : w.attribution_en}</p>
                <p className="mt-1 leading-relaxed">{w.license}</p>
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
