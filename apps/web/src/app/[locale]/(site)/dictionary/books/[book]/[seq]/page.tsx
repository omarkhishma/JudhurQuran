import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SectionText } from "@/components/relbooks/SectionText";
import { JsonLd, breadcrumbs } from "@/components/seo/JsonLd";
import { MarksToggle } from "@/components/ui/MarksToggle";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { dictHrefOfQuranRoot } from "@/lib/dictionary";
import { formatNumber } from "@/lib/format";
import { pageOf, relBookHref, relBooksHref, relSectionHref, type RelSection } from "@/lib/relbooks";
import { localized } from "@/lib/seo";

export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

async function load(book: string, seq: string) {
  if (!/^[a-z0-9-]{2,40}$/.test(book) || !/^\d{1,6}$/.test(seq)) notFound();
  return api<RelSection>(`/dictionary/books/${book}/${seq}`);
}

export async function generateMetadata({ params }: PageProps<"/[locale]/dictionary/books/[book]/[seq]">): Promise<Metadata> {
  const { locale, book, seq } = await params;
  const s = await load(book, seq);
  const title = `${s.heading_ar} — ${locale === "ar" ? s.book.title_ar : s.book.title_en}`;
  return { title, description: (s.body_ar ?? "").slice(0, 160), alternates: localized(locale, relSectionHref(s.source_id, s.seq)) };
}

/** One section of a book of wujūh, furūq, aḍdād or fields (P11.1f), whole as the book prints it: its heading, its
 * text, the verses it cites, the root we read it under, and its neighbours. */
export default async function RelSectionPage({ params }: PageProps<"/[locale]/dictionary/books/[book]/[seq]">) {
  const { locale, book, seq } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("relbooks");
  const td = await getTranslations("dictionary");
  const s = await load(book, seq);
  const b = s.book;
  const bookTitle = locale === "ar" ? b.title_ar : b.title_en;
  const page = pageOf(s);
  const ref = (v: string) => {
    const [su, ay] = v.split(":").map(Number);
    return { href: `/quran/${su}/${ay}`, text: `${formatNumber(su, locale)}:${formatNumber(ay, locale)}` };
  };
  return (
    <div className="mx-auto max-w-[900px] px-4 py-10">
      <JsonLd data={breadcrumbs(locale, [[locale === "ar" ? "الرئيسية" : "Home", "/"], [td("title"), "/dictionary"], [t("title"), relBooksHref], [bookTitle, relBookHref(b.id)], [s.heading_ar, relSectionHref(s.source_id, s.seq)]])} />
      <nav className="mb-4 flex flex-wrap gap-x-2 text-[13px] text-t3" aria-label="breadcrumb">
        <Link href="/dictionary" className="hover:text-t1">{td("title")}</Link>
        <span aria-hidden="true">›</span>
        <Link href={relBooksHref} className="hover:text-t1">{t("title")}</Link>
        <span aria-hidden="true">›</span>
        <Link href={relBookHref(b.id)} className="hover:text-t1"><span lang="ar">{b.title_ar}</span></Link>
      </nav>
      <article className="card p-5 md:p-7" aria-labelledby="sec-h">
        {s.section_ar && <p className="ar-classical mb-1 text-[15px] text-t3" lang="ar">{s.section_ar}</p>}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 id="sec-h" className="ar-classical text-[26px] leading-snug text-root" lang="ar">{s.heading_ar}</h1>
          <MarksToggle />
        </div>
        <p className="mb-4 mt-1 text-[12.5px] text-t3">
          {locale === "ar" ? t("author", { author: b.author_ar, death: formatNumber(b.death_hijri ?? 0, locale) }) : `${b.author_en}${b.death_ce ? ` (d. ${b.death_ce})` : ""}`}
          {"، "}
          <span lang="ar">{b.title_ar}</span>
          {page && <> · {t("page", { page: locale === "ar" ? page.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]) : page })}</>}
        </p>
        {s.body_ar ? <SectionText text={s.body_ar} /> : <p className="text-[14px] text-t3">{t("noText")}</p>}
        {s.verses.length > 0 && (
          <section className="mt-6" aria-labelledby="verses-h">
            <h2 id="verses-h" className="mb-2 text-[14px] font-semibold text-t2">{t("citesVerses")}</h2>
            <ul className="flex flex-wrap gap-1.5">
              {s.verses.map((v) => {
                const r = ref(v);
                return (
                  <li key={v}>
                    <Link href={r.href} className="chip min-h-[36px]" dir="ltr">{r.text}</Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <p className="mt-6 text-[13px] text-t2">
          {s.root_key ? (
            <>
              {t("filedUnder")}{" "}
              <Link href={dictHrefOfQuranRoot(s.root_key)} className="ar-classical text-[17px] text-root underline underline-offset-2" lang="ar">{[...s.root_key].join(" ")}</Link>
              {s.match_confidence !== "exact" && <> {t("filedUnderNote")}</>}
            </>
          ) : (
            t("noRoot")
          )}
        </p>
        <details className="mt-4 text-[12px] text-t3">
          <summary className="cursor-pointer">{t("edition")}</summary>
          <p className="mt-1 leading-relaxed">{locale === "ar" ? b.edition_ar : b.edition_en}</p>
          <p className="mt-1 leading-relaxed">{locale === "ar" ? b.attribution_ar : b.attribution_en}</p>
        </details>
      </article>
      <nav className="mt-6 flex flex-wrap justify-between gap-2 text-[13px]" aria-label={t("indexTitle")}>
        {s.prev ? (
          <Link href={relSectionHref(b.id, s.prev.seq)} className="btn" rel="prev">{t("prev")} <span className="ar-classical text-[15px]" lang="ar">{s.prev.heading_ar}</span></Link>
        ) : (
          <span />
        )}
        {s.next && (
          <Link href={relSectionHref(b.id, s.next.seq)} className="btn" rel="next">{t("next")} <span className="ar-classical text-[15px]" lang="ar">{s.next.heading_ar}</span></Link>
        )}
      </nav>
    </div>
  );
}
