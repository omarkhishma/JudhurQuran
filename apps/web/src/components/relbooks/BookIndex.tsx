"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { normalize } from "@/lib/arabic/normalize";
import { formatNumber } from "@/lib/format";
import { pageOf, relSectionHref, type RelBook, type RelSectionRow } from "@/lib/relbooks";

const arDigits = (s: string) => s.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);

/** A book's sections in its order, under its chapters, found by a word of their titles (P11.1f). */
export function BookIndex({ book, sections }: { book: RelBook; sections: RelSectionRow[] }) {
  const t = useTranslations("relbooks");
  const locale = useLocale();
  const [q, setQ] = useState("");
  const key = normalize(q).trim();
  const shown = useMemo(() => (key ? sections.filter((s) => normalize(s.heading_ar).includes(key)) : sections), [key, sections]);
  // the chapters in the book's order, each with its sections
  const chapters = useMemo(() => {
    const out: { title: string | null; rows: RelSectionRow[] }[] = [];
    for (const s of shown) {
      const last = out[out.length - 1];
      if (last && last.title === s.section_ar) last.rows.push(s);
      else out.push({ title: s.section_ar, rows: [s] });
    }
    return out;
  }, [shown]);
  const page = (s: RelSectionRow) => {
    const p = pageOf(s);
    return p ? t("page", { page: locale === "ar" ? arDigits(p) : p }) : formatNumber(s.seq, locale);
  };
  return (
    <section aria-labelledby="index-h">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 id="index-h" className="text-[17px] font-semibold">
          {t("indexTitle")}
        </h2>
        <label className="flex w-full max-w-[340px] flex-col gap-1 text-[12.5px] text-t3">
          {t("filterLabel")}
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("filterPlaceholder")} className="field ar-classical h-11 text-[17px]" dir="auto" />
        </label>
      </div>
      {shown.length === 0 && <p className="text-[14px] text-t3">{t("filterNone")}</p>}
      <div className="flex flex-col gap-5">
        {chapters.map((c, i) => (
          <div key={`${c.title}-${i}`}>
            {c.title && (
              <h3 className="ar-classical mb-2 text-[17px] text-t2" lang="ar">
                {c.title}
              </h3>
            )}
            <ol className="divide-y divide-line rounded-xl border border-line bg-card">
              {c.rows.map((s) => (
                <li key={s.id}>
                  <Link href={relSectionHref(book.id, s.seq)} className="flex min-h-[44px] items-baseline justify-between gap-3 px-4 py-2.5 hover:bg-card-2">
                    <span className="ar-classical text-[17px] text-t1" lang="ar">
                      {s.heading_ar}
                    </span>
                    <span className="shrink-0 text-[12px] text-t3">{page(s)}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
