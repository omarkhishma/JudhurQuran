import type { Metadata } from "next";
import { HearPlaylist } from "@/components/audio/HearPlaylist";
import { Backlinks } from "@/components/notebook/Backlinks";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import type { RootDetail, Source, Surah } from "@/lib/types";
import { DistributionChart } from "@/components/roots/DistributionChart";
import { RootSpread } from "@/components/stats/RootSpread";
import { Concordance } from "@/components/roots/Concordance";
import { RootLexicon } from "@/components/lexicon/RootLexicon";
import { RootMap } from "@/components/roots/RootMap";
import { Icon } from "@/components/Icon";
import { cnt, formatNumber, toArabicDigits } from "@/lib/format";
import { sourceLine } from "@/lib/reader/board";
import { Term } from "@/components/terms/Term";
import { localized } from "@/lib/seo";
import { RootMaps } from "@/components/graph/RootMaps";
import { RootInTexts } from "@/components/rootlife/RootInTexts";
import { dictHrefOfQuranRoot } from "@/lib/dictionary";
import type { RootInTexts as RootInTextsData } from "@/lib/rootlife";
import { JsonLd, breadcrumbs } from "@/components/seo/JsonLd";

export const revalidate = 86400;

async function load(raw: string) {
  return api<RootDetail>(`/roots/${encodeURIComponent(decodeURIComponent(raw))}`);
}

// Rendered on first request and then cached until the next release (ISR); none are built ahead.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/[locale]/roots/[root]">): Promise<Metadata> {
  const { locale, root } = await params;
  const r = await load(root);
  const t = await getTranslations({ locale, namespace: "roots" });
  const title = t("rootMetaTitle", { root: r.spaced, n: formatNumber(r.occurrences, locale), nC: r.occurrences });
  const lemmas = r.lemmas.slice(0, 6).map((l) => l.ar).join("، ");
  const description =
    locale === "ar"
      ? `ورد جذر (${r.spaced}) في القرآن الكريم ${formatNumber(r.occurrences, locale)} مرة في ${formatNumber(r.verse_count, locale)} آية من ${formatNumber(r.surah_count, locale)} سورة، بصيغ منها: ${lemmas}. شاهد عائلته ومواضعه وسياقاته.`
      : `The root ${r.translit} (${r.spaced}) occurs ${r.occurrences} times in ${r.verse_count} verses of the Quran, in ${r.lemma_count} lemmas. See its family, distribution and every occurrence in context.`;
  const path = `/roots/${encodeURIComponent(r.key)}`;
  return { title, description, alternates: localized(locale, path) };
}

const DERIVATION: Record<string, { ar: string; en: string; term: "activeParticiple" | "passiveParticiple" | "verbalNoun" }> = {
  ACT_PCPL: { ar: "اسم فاعل", en: "active participle", term: "activeParticiple" },
  PASS_PCPL: { ar: "اسم مفعول", en: "passive participle", term: "passiveParticiple" },
  VN: { ar: "مصدر", en: "verbal noun", term: "verbalNoun" },
};

const GROUPS: { key: string; pos: string[] }[] = [
  { key: "groupVerbs", pos: ["V"] },
  { key: "groupNouns", pos: ["N", "IMPN"] },
  { key: "groupAdj", pos: ["ADJ"] },
  { key: "groupProper", pos: ["PN"] },
];

export default async function RootPage({ params }: PageProps<"/[locale]/roots/[root]">) {
  const { locale, root } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("roots");
  const tb = await getTranslations("board");
  const tl = await getTranslations("lexicon");
  const tg = await getTranslations("graph");
  const [r, surahs, sources, inTexts] = await Promise.all([
    load(root),
    api<{ data: Surah[] }>("/surahs"),
    api<{ data: Source[] }>("/sources"),
    // the root beyond the Quran (P11.4b): its passages in the hadith and the books
    api<RootInTextsData>(`/roots/${encodeURIComponent(decodeURIComponent(root))}/texts?limit=5`).catch(() => null),
  ]);
  const sourceTitle = (id: string) => {
    const s = sources.data.find((x) => x.id === id);
    return s ? (locale === "ar" ? s.title_ar : s.title_en) : id;
  };
  const grouped = GROUPS.map((g) => ({ ...g, lemmas: r.lemmas.filter((l) => g.pos.includes(l.pos)) })).filter((g) => g.lemmas.length);
  const other = r.lemmas.filter((l) => !GROUPS.some((g) => g.pos.includes(l.pos)));
  if (other.length) grouped.push({ key: "groupOther", pos: [], lemmas: other });
  const maxLemma = Math.max(...r.lemmas.map((l) => l.occurrences));

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10">
      <JsonLd
        data={breadcrumbs(locale, [
          [locale === "ar" ? "الرئيسية" : "Home", "/"],
          [t("indexTitle"), "/roots"],
          [r.spaced, `/roots/${encodeURIComponent(r.key)}`],
        ])}
      />
      <nav className="mb-4 text-[13px] text-t3" aria-label="breadcrumb">
        <Link href="/roots" className="hover:text-t1">{t("indexTitle")}</Link>
      </nav>
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="sr-only">{t("rootTitle", { root: r.spaced })}</h1>
          <p className="ar-classical px-3 text-[64px] leading-none text-root md:text-[80px]" lang="ar" aria-hidden="true">{r.spaced}</p>
          <p className="mt-3 text-[14px] text-t2" dir="ltr" lang="en">{r.translit}</p>
          {/* the board's English gloss of the root, said to be the board's (P3.0c) */}
          {r.gloss_en && (
            <div className="mt-1">
              <p className="text-[14px] text-t1" dir="ltr" lang="en">{r.gloss_en}</p>
              <p className="text-[12px] text-t3">
                {tb("gloss")}
                {r.gloss_board?.sources.length ? tb("from", { works: sourceLine(r.gloss_board.sources, locale) }) : ""}
              </p>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <HearPlaylist root={r.key} />
          <Link href={`/graph/root/${encodeURIComponent(r.key)}`} className="btn min-h-[40px]">
            <Icon name="graph" />
            {t("openGraph")}
          </Link>
        </div>
      </header>

      {/* one row of four on a phone too: four quarter-screen cards pushed the root's meaning below the fold (research 28 Q13) */}
      <dl className="mt-6 grid grid-cols-4 gap-2 md:mt-8 md:gap-3">
        {(
          [
            ["statOccurrences", r.occurrences],
            ["statVerses", r.verse_count],
            ["statSurahs", r.surah_count],
            ["statLemmas", r.lemma_count],
          ] as const
        ).map(([k, n]) => (
          <div key={k} className="card p-2.5 md:p-4">
            <dd className="text-[20px] font-semibold text-t1 md:text-[28px]">{formatNumber(n, locale)}</dd>
            {/* the label agrees with the number above it: ١٠٣ مواضع، ٨ صيغ (audit 27 F04) */}
            <dt className="text-[11.5px] text-t2 md:text-[13px]">{k === "statOccurrences" ? <Term id="occurrences">{t(k, { count: n })}</Term> : k === "statLemmas" ? <Term id="lemma">{t(k, { count: n })}</Term> : t(k, { count: n })}</dt>
          </div>
        ))}
      </dl>
      <Backlinks root={r.key} className="mt-6" />
      <details className="mt-3 text-[13px] text-t2" id="counting">
        <summary className="cursor-pointer text-word">{t("howWeCount")}</summary>
        <p className="mt-2 max-w-[80ch] leading-relaxed">{t("howWeCountBody")}</p>
        {/* the count answered, and why the web gives others (B8a) — one door about counting, not two side by side */}
        <p className="mt-2">
          <Link href={`/roots/${encodeURIComponent(r.key)}/count`} className="text-word underline underline-offset-2">{t("countLink")}</Link>
        </p>
      </details>

      {r.lexicon.core_meaning && (
        <section className="mt-10" aria-labelledby="core-meaning">
          <h2 id="core-meaning" className="mb-2 text-[18px] font-semibold">{t("coreMeaning")}</h2>
          <blockquote className="card p-5">
            <p className="ar-classical text-[22px] leading-[2] text-t1" lang="ar">{r.gist_board?.kept === "corrected" && r.gist_ar ? r.gist_ar : r.lexicon.core_meaning.text}</p>
            <footer className="mt-2 text-[12.5px] text-t3">
              {`${r.lexicon.core_meaning.title_ar} — ${r.lexicon.core_meaning.author_ar}`}
              {r.lexicon.core_meaning.page_ref ? ` • ${locale === "ar" ? toArabicDigits(r.lexicon.core_meaning.page_ref) : r.lexicon.core_meaning.page_ref}` : ""}
              {r.gist_board && <span className="block">{tb(r.gist_board.kept === "corrected" ? "coreCorrected" : "coreKept")}</span>}
            </footer>
          </blockquote>
        </section>
      )}

      <section className="mt-10" aria-labelledby="family">
        <h2 id="family" className="text-[18px] font-semibold"><Term id="root">{t("family")}</Term></h2>
        <p className="mb-4 text-[13.5px] text-t2">{t("familyLead")}</p>
        <div className="space-y-6">
          {grouped.map((g) => (
            <div key={g.key}>
              <h3 className="label-caps mb-2">{t(g.key)}</h3>
              <ul className="grid gap-3 md:grid-cols-2">
                {g.lemmas.map((l) => (
                  <li key={l.id} id={`lemma-${l.id}`} className="card scroll-mt-24 p-4 target:ring-2 target:ring-ring">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="ar-classical text-[28px] leading-tight text-t1" lang="ar">{l.ar}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-t3">
                          {l.pattern ? (
                            <Link
                              href="/about#wazn"
                              className="inline-flex items-baseline gap-1 rounded-full bg-card-2 px-2 py-0.5 hover:text-t1"
                            >
                              <span>{t("onPattern")}</span>
                              <span className="ar-classical text-[15px] text-t1" lang="ar" dir="rtl">{l.pattern}</span>
                            </Link>
                          ) : l.pattern_method === "verb-form-I" ? (
                            <span className="rounded-full bg-card-2 px-2 py-0.5">
                              <Term id="formOne">{t("formOne")}</Term>
                            </span>
                          ) : null}
                          {locale === "en" && l.verb_form ? <span>{`Form ${l.verb_form}`}</span> : null}
                          {l.derivation && DERIVATION[l.derivation] && (
                            <span>
                              <Term id={DERIVATION[l.derivation].term}>{DERIVATION[l.derivation][locale === "ar" ? "ar" : "en"]}</Term>
                            </span>
                          )}
                          {locale === "en" && l.gloss_en ? <span>{l.gloss_en}</span> : null}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="text-[20px] font-semibold">{formatNumber(l.occurrences, locale)}</p>
                        <span className="mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-card-3" aria-hidden="true">
                          <span className="block h-full rounded-full" style={{ width: `${Math.max(4, (l.occurrences / maxLemma) * 100)}%`, background: "var(--chart-root)" }} />
                        </span>
                      </div>
                    </div>
                    <p className="label-caps mt-3 mb-1">{t("formsOf")}</p>
                    <FormList forms={l.forms.slice(0, 12)} locale={locale} />
                    {l.forms.length > 12 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[12.5px] text-word">
                          {t("moreForms", cnt(l.forms.length - 12, locale))}
                        </summary>
                        <div className="mt-2">
                          <FormList forms={l.forms.slice(12)} locale={locale} />
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10 scroll-mt-24" aria-labelledby="root-map-h" id="map">
        <h2 id="root-map-h" className="text-[18px] font-semibold">{tg("rootMapTitle")}</h2>
        <p className="mb-3 text-[13.5px] text-t2">{tg("rootMapLead")}</p>
        <RootMap rootKey={r.key} />
      </section>

      <section className="mt-10 scroll-mt-24" aria-labelledby="lexicon-h" id="lexicon">
        <h2 id="lexicon-h" className="text-[18px] font-semibold"><Term id="lexicon">{tl("inLexicons")}</Term></h2>
        <p className="mb-3 max-w-[80ch] text-[13.5px] text-t2">{tl("lexiconsLead")}</p>
        <RootLexicon lexicon={r.lexicon} root={r.key} />
        {/* the root in the dictionary: every lexicon's article, the Quran one layer among many (P11.1) */}
        <p className="mt-3 text-[13px]">
          <Link href={dictHrefOfQuranRoot(r.key)} className="underline underline-offset-2">{tl("inDictionary")}</Link>
        </p>
      </section>

      <section className="mt-10" aria-labelledby="dist">
        <h2 id="dist" className="text-[18px] font-semibold">{t("distribution")}</h2>
        <p className="mb-3 text-[13.5px] text-t2">{t("distributionLead")}</p>
        <div className="card p-4">
          <DistributionChart rows={r.distribution} surahNames={surahs.data.map((s) => ({ number: s.number, name_ar: s.name_ar, name_translit: s.name_translit }))} />
        </div>
        {/* the root in revelation order and on the mushaf's pages, its mind map (P16.3, P16.4) */}
        <div className="mt-4">
          <RootSpread rootKey={r.key} spaced={r.spaced} />
        </div>
      </section>

      <section className="mt-10" aria-labelledby="kwic" id="occurrences">
        <h2 id="kwic" className="text-[18px] font-semibold"><Term id="concordance">{t("concordance")}</Term></h2>
        <p className="mb-3 text-[13.5px] text-t2">{t("concordanceLead")}</p>
        <Concordance root={r.key} lemmas={r.lemmas.map((l) => ({ id: l.id, ar: l.ar, occurrences: l.occurrences }))} />
      </section>

      {inTexts && <RootInTexts data={inTexts} />}
      {/* the readers' published maps holding it (B60) */}
      <RootMaps rootKey={r.key} spaced={r.spaced} />

      {(r.variants.length > 0 || r.also_attributed.length > 0) && (
        <section className="mt-10" aria-labelledby="variants">
          <h2 id="variants" className="text-[18px] font-semibold"><Term id="variant">{t("variantsTitle")}</Term></h2>
          <p className="mb-3 max-w-[80ch] text-[13.5px] text-t2">{t("variantsLead")}</p>
          <ul className="space-y-1.5 text-[14px]">
            {r.variants.map((v) => (
              <li key={`${v.source}-${v.location}`}>
                <Link href={`/word/${v.location}`} className="hover:underline">
                  <span className="ar-classical text-[17px]" lang="ar">{v.form}</span>
                  <span className="mono mx-2 text-[11.5px] text-t3" dir="ltr">{v.location}</span>
                </Link>
                <span className="text-t2">
                  {v.other_root
                    ? t("variantOther", { source: sourceTitle(v.source), root: v.other_root.split("").join(" ") })
                    : t("variantNone", { source: sourceTitle(v.source) })}
                </span>
              </li>
            ))}
            {r.also_attributed.map((v) => (
              <li key={`also-${v.source}-${v.location}`}>
                <Link href={`/word/${v.location}`} className="hover:underline">
                  <span className="ar-classical text-[17px]" lang="ar">{v.form}</span>
                  <span className="mono mx-2 text-[11.5px] text-t3" dir="ltr">{v.location}</span>
                </Link>
                <span className="text-t2">{t("alsoLine", { source: sourceTitle(v.source), corpus: v.corpus_root ? v.corpus_root.split("").join(" ") : "—" })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function FormList({ forms, locale }: { forms: { form: string; occurrences: number; sample: string }[]; locale: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {forms.map((f) => (
        <li key={f.form}>
          <Link href={`/word/${f.sample}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-0.5 hover:border-ring">
            <span className="ar-classical text-[16px]" lang="ar">{f.form}</span>
            <span className="mono text-[11px] text-t3">{formatNumber(f.occurrences, locale)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
