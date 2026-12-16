import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { BookIndex } from "@/components/relbooks/BookIndex";
import { JsonLd, breadcrumbs } from "@/components/seo/JsonLd";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { cnt, formatNumber } from "@/lib/format";
import { relBookHref, relBooksHref, type RelBook, type RelSectionRow } from "@/lib/relbooks";
import { localized } from "@/lib/seo";

export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

const ok = (id: string) => /^[a-z0-9-]{2,40}$/.test(id);

async function load(id: string) {
  if (!ok(id)) notFound();
  return api<RelBook & { sections: RelSectionRow[] }>(`/dictionary/books/${id}`);
}

export async function generateMetadata({ params }: PageProps<"/[locale]/dictionary/books/[book]">): Promise<Metadata> {
  const { locale, book } = await params;
  const b = await load(book);
  const title = locale === "ar" ? b.title_ar : b.title_en;
  return { title, description: `${title} — ${locale === "ar" ? b.author_ar : b.author_en}`, alternates: localized(locale, relBookHref(b.id)) };
}

/** A book of wujūh, furūq, aḍdād or fields (P11.1f): its card and the index of its sections, by chapter. */
export default async function RelBookPage({ params }: PageProps<"/[locale]/dictionary/books/[book]">) {
  const { locale, book } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("relbooks");
  const td = await getTranslations("dictionary");
  const b = await load(book);
  const title = locale === "ar" ? b.title_ar : b.title_en;
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10">
      <JsonLd data={breadcrumbs(locale, [[locale === "ar" ? "الرئيسية" : "Home", "/"], [td("title"), "/dictionary"], [t("title"), relBooksHref], [title, relBookHref(b.id)]])} />
      <nav className="mb-4 flex flex-wrap gap-x-2 text-[13px] text-t3" aria-label="breadcrumb">
        <Link href="/dictionary" className="hover:text-t1">{td("title")}</Link>
        <span aria-hidden="true">›</span>
        <Link href={relBooksHref} className="hover:text-t1">{t("title")}</Link>
      </nav>
      <header className="mb-6 flex flex-col gap-2">
        <p className="text-[12.5px] text-t3">{t(`kind_${b.kind}`)}</p>
        <h1 className="ar-classical text-[30px] leading-tight text-t1" lang="ar">{b.title_ar}</h1>
        <p className="text-[14px] text-t2">
          {locale === "ar" ? t("author", { author: b.author_ar, death: formatNumber(b.death_hijri ?? 0, locale) }) : `${b.author_en}${b.death_ce ? ` (d. ${b.death_ce})` : ""}`}
          {" · "}
          {t("sections", cnt(b.sections.length, locale))}
        </p>
        <details className="text-[12.5px] text-t3">
          <summary className="cursor-pointer">{t("edition")}</summary>
          <p className="mt-1 leading-relaxed">{locale === "ar" ? b.edition_ar : b.edition_en}</p>
          <p className="mt-1 leading-relaxed">{locale === "ar" ? b.attribution_ar : b.attribution_en}</p>
        </details>
      </header>
      <BookIndex book={b} sections={b.sections} />
    </div>
  );
}
