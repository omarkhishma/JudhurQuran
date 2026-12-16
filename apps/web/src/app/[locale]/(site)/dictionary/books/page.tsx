import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { JsonLd, breadcrumbs } from "@/components/seo/JsonLd";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { cnt, formatNumber } from "@/lib/format";
import { relBookHref, relBooksHref, type RelBook, type RelBookKind } from "@/lib/relbooks";
import { localized } from "@/lib/seo";

export const revalidate = 86400;

export async function generateMetadata({ params }: PageProps<"/[locale]/dictionary/books">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "relbooks" });
  return { title: t("title"), description: t("lead"), alternates: localized(locale, relBooksHref) };
}

const KINDS: RelBookKind[] = ["wujuh", "furuq", "addad", "fields"];

/** The books of wujūh, furūq, aḍdād and fields (P11.1f): each read section by section, by its kind. */
export default async function RelBooksPage({ params }: PageProps<"/[locale]/dictionary/books">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("relbooks");
  const td = await getTranslations("dictionary");
  const { data } = await api<{ data: RelBook[] }>("/dictionary/books");
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10">
      <JsonLd data={breadcrumbs(locale, [[locale === "ar" ? "الرئيسية" : "Home", "/"], [td("title"), "/dictionary"], [t("title"), relBooksHref]])} />
      <nav className="mb-4 flex flex-wrap gap-x-2 text-[13px] text-t3" aria-label="breadcrumb">
        <Link href="/dictionary" className="hover:text-t1">{td("title")}</Link>
      </nav>
      <header className="mb-8 flex flex-col gap-2">
        <h1 className="text-[28px] font-semibold">{t("title")}</h1>
        <p className="max-w-[72ch] leading-relaxed text-t2">{t("lead")}</p>
      </header>
      <div className="flex flex-col gap-8">
        {KINDS.map((k) => {
          const books = data.filter((b) => b.kind === k);
          if (!books.length) return null;
          return (
            <section key={k} aria-labelledby={`kind-${k}`}>
              <h2 id={`kind-${k}`} className="text-[17px] font-semibold">{t(`kind_${k}`)}</h2>
              <p className="mb-3 text-[13.5px] text-t3">{t(`kindLead_${k}`)}</p>
              <ul className="grid gap-3 md:grid-cols-2">
                {books.map((b) => (
                  <li key={b.id}>
                    <Link href={relBookHref(b.id)} className="card flex h-full flex-col gap-1.5 p-4 hover:border-root">
                      <span className="ar-classical text-[20px] leading-snug text-t1" lang="ar">{locale === "ar" ? b.title_ar : b.title_en}</span>
                      <span className="text-[13px] text-t2">{locale === "ar" ? t("author", { author: b.author_ar, death: formatNumber(b.death_hijri ?? 0, locale) }) : `${b.author_en}${b.death_ce ? ` (d. ${b.death_ce})` : ""}`}</span>
                      <span className="text-[12.5px] text-t3">{t("sections", cnt(b.sections ?? 0, locale))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
