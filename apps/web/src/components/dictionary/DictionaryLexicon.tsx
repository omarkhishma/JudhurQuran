"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ArticleCorrections, useCorrectionsInForce } from "@/components/contrib/Corrections";
import { LexiconArticle } from "@/components/lexicon/LexiconArticle";
import { MarksToggle } from "@/components/ui/MarksToggle";
import { Link } from "@/i18n/navigation";
import { articleHref, dictHref, type DictArticle, type DictRoot } from "@/lib/dictionary";
import { DICT_SHORT } from "@/lib/lexica";
import { formatNumber } from "@/lib/format";

/** A root's articles in every lexicon (P11.1): one tab per lexicon, in the order their authors died; each article
 * read whole on demand, and said how it reached this root when the lexicographer wrote its heading otherwise. An
 * article's own address is this page with its identifier after `#` (P1.7a): its lexicon's tab opens at it. */
export function DictionaryLexicon({ root }: { root: DictRoot }) {
  const t = useTranslations("dictionary");
  const locale = useLocale();
  const [active, setActive] = useState(root.works[0]?.id);
  const [target, setTarget] = useState<string | null>(null);
  // every article's corrections in force, in one request for the page (B58)
  const corrections = useCorrectionsInForce(root.works.flatMap((w) => w.articles.map((a) => a.uri)));
  // the address names an article (#dict:lane:علم): its lexicon's tab, then the article in view
  useEffect(() => {
    const go = () => {
      let uri = "";
      try {
        uri = decodeURIComponent(window.location.hash.slice(1));
      } catch {}
      const w = uri.startsWith("dict:") ? root.works.find((x) => x.articles.some((a) => a.uri === uri)) : undefined;
      if (!w) return;
      setActive(w.id);
      setTarget(uri);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [root.works]);
  useEffect(() => {
    if (!target) return;
    const el = document.getElementById(target);
    el?.scrollIntoView({ block: "start" });
    el?.focus({ preventScroll: true });
  }, [target, active]);
  if (!root.works.length) return null;
  const work = root.works.find((w) => w.id === active) ?? root.works[0];
  const display = (key: string) => root.candidates.find((c) => c.key === key);
  const note = (a: DictArticle) => {
    if (a.rule === "ambiguous" || a.rule === "unresolved") {
      const known = (a.candidates ?? []).map(display).filter((c): c is NonNullable<typeof c> => !!c);
      return (
        <>
          {t("unsureNote", { headword: a.headword })}
          {known.length > 0 && (
            <>
              {" "}
              {t("mayBe")}{" "}
              {known.map((c, i) => (
                <span key={c.key}>
                  {i > 0 && t("or")}
                  <Link href={dictHref(c.key)} className="ar-classical text-[15px] underline underline-offset-2" lang="ar">
                    {c.display}
                  </Link>
                </span>
              ))}
            </>
          )}
        </>
      );
    }
    if (a.rule === "alif-weak" || a.rule === "alif-hamza" || a.rule === "two-letter-doubled" || a.rule === "two-letter-weak") return t("ruleNote", { headword: a.headword, root: root.display });
    return undefined;
  };
  return (
    <div className="card overflow-hidden p-0">
      {/* one row that scrolls on a phone, wrapped on a wide screen; each tab the lexicon's short name, its full title
          (and the author) above the open article */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-line p-3 md:flex-wrap md:overflow-visible" role="tablist" aria-label={t("inLexicons")}>
        {root.works.map((w) => {
          const short = DICT_SHORT[w.id];
          const ar = locale === "ar" || w.lang === "ar";
          return (
            <button key={w.id} type="button" role="tab" aria-selected={w.id === work.id} title={ar ? w.title_ar : w.title_en} className={"chip min-h-[40px] shrink-0 whitespace-nowrap " + (w.id === work.id ? "is-on" : "")} onClick={() => setActive(w.id)}>
              <span className={ar ? "ar-classical text-[15px]" : "text-[13px]"} lang={ar ? "ar" : "en"}>
                {short ? (ar ? short.ar : short.en) : ar ? w.title_ar : w.title_en}
              </span>
            </button>
          );
        })}
      </div>
      <div className="space-y-5 p-4 md:p-5" role="tabpanel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] text-t3">
            <span className={"me-1.5 text-t2 " + (locale === "ar" || work.lang === "ar" ? "ar-classical text-[15px]" : "")} lang={locale === "ar" || work.lang === "ar" ? "ar" : "en"}>
              {locale === "ar" || work.lang === "ar" ? work.title_ar : work.title_en}
            </span>
            {locale === "ar" ? (work.death_hijri ? `${work.author_ar} (ت ${formatNumber(work.death_hijri, locale)}هـ)` : work.author_ar) : `${work.author_en}${work.death_ce ? ` (d. ${work.death_ce} CE)` : ""}`}
          </p>
          {/* the articles' vowel marks shown or hidden (D7) */}
          <MarksToggle />
        </div>
        {work.articles.map((a) => (
          <div key={a.id} id={a.uri} tabIndex={-1} className={"dict-anchor" + (a.uri === target ? " is-target" : "")}>
            <LexiconArticle
              work={work}
              entry={{ id: a.id, uri: a.uri, headword: a.headword, match: null, confidence: "exact", core_meaning: null, page_ref: a.page_ref, excerpt: a.excerpt, length: a.length }}
              entryUrl={`/api/v1/dictionary/entries/${a.id}`}
              note={note(a)}
              href={articleHref(root.key, a.uri)}
            />
            <ArticleCorrections target={a.uri} label={`${work.title_ar}، ${a.headword}`} inForce={corrections.data?.[a.uri] ?? []} />
          </div>
        ))}
        <details className="text-[12px] text-t3">
          <summary className="cursor-pointer">{t("edition")}</summary>
          <p className="mt-1 leading-relaxed">{work.edition_note}</p>
          <p className="mt-1 leading-relaxed">{work.license}</p>
        </details>
      </div>
    </div>
  );
}
