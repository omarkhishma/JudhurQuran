"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Term } from "@/components/terms/Term";
import { Link, useRouter } from "@/i18n/navigation";
import { hasArabic } from "@/lib/arabic/normalize";
import { looksLikeQuestion } from "@/lib/ask";
import { useIsClient } from "@/lib/client";
import { cnt, formatNumber, verseRef } from "@/lib/format";
import { paragraphHref } from "@/lib/books";
import { articleHref, dictHref } from "@/lib/dictionary";
import { type TextHit, hadithHref, refText, unnumbered } from "@/lib/hadith";
import { searchMyTexts } from "@/lib/library/searchTexts";
import { getJSON } from "@/lib/reader/api";
import { useDebounced } from "@/lib/useDebounced";

type Verse = { key: string; surah: number; ayah: number; text_qpc: string; text_imlaei: string; name_ar: string; name_translit: string };
type Root = { key: string; letters?: string[]; spaced: string; translit: string; occurrences: number; lemma_count: number; verse_count?: number; gist_ar?: string | null; gloss_en?: string | null };
type Lemma = { id: number; slug?: string; ar: string; envelope?: { translit: string }; translit?: string | null; pos: string; pos_label?: { ar: string; en: string }; occurrences: number; root: string | null; root_spaced?: string; gloss_en?: string | null; senses_en?: string[]; pattern?: string | null };
type DictEntry = { entry_id: number; uri?: string | null; work: { id: string; title_ar: string; title_en: string; author_ar: string; author_en: string; lang: string } | null; root_key: string | null; root_spaced: string | null; dict_root?: string | null; headword: string; excerpt: string | null };
/** A root of the dictionary (P11.1): the Quran's or not. */
type DictRootHit = { key: string; display: string; letters: number; quran_root: string | null; lexica: number };
/** A verse whose human sources hold the query (B12): up to three of them, each with its work and the words found. */
type MeaningHit = { verse: { key: string; surah: number; ayah: number; text_qpc: string; name_ar: string; name_translit: string }; sources: { kind: "tafsir" | "translation" | "gharib"; work: { id: string; title_ar?: string; title_en?: string }; excerpt: string | null }[] };
/** A verse close in meaning (P17): the model's ranking fused with the sources' words, with the text the model read. */
type SemanticHit = { verse: MeaningHit["verse"]; source: { work: { id: string; title_ar: string; title_en: string } | null; text: string | null }; by_meaning: number | null; by_words: number | null };
type Passage = { uri: string; ref: string; text: { slug: string; kind: string }; verse?: Verse; highlight_ar?: string | null; highlight_en?: string | null; trans_en?: string | null };
export type SearchPayload = {
  query: string;
  engine?: string;
  detected: { kind: string; label_ar: string; label_en: string; intent?: "meaning"; term?: string; surah_hint?: number; surah?: number; ayah?: number; word?: number; to?: number | null; number?: number; pattern?: string; ar?: string; translit?: string };
  results: {
    verses: Verse[];
    surahs: { number: number; name_ar: string; name_translit: string; verse_count: number; revelation_place?: string }[];
    roots: Root[];
    lemmas: Lemma[];
    words: { form: string; display: string; occurrences: number; sample: string; lemma_id: number | null; lemma: string | null; root: string | null; exact: boolean; rasm_differs?: boolean; mushaf?: string }[];
    patterns?: { slug: string; ar: { full: string; translit: string }; lemma_count: number; occurrences?: number; form_number?: number | null }[];
    passages?: Passage[];
    dictionary?: DictEntry[];
    dict_roots?: DictRootHit[];
    // the texts beyond the Quran (P11.4a): a hadith whose words hold the query, with its collection and kitāb
    texts?: TextHit[];
    // the classical books (P11.3): a paragraph whose words hold the query, with its book and section
    books?: TextHit[];
    // what the human sources say (B12): the verses whose tafsir, translation or gharīb meaning holds the query
    meanings?: MeaningHit[];
    // verses close in meaning (P17): an open model's ranking on our server, fused with the sources' words
    semantic?: SemanticHit[];
  };
  totals?: Partial<Record<"verses" | "lemmas" | "roots" | "patterns" | "surahs" | "dictionary" | "words" | "texts" | "books" | "meanings" | "semantic", number>>;
  // how the semantic group was made, or why it is missing
  semantic?: { status: "ok" | "weak" | "unavailable" | "no_vectors" | "model_mismatch"; lang?: "ar" | "en"; model?: string; fused_with_words?: boolean };
};

const KINDS = ["verses", "words", "roots", "patterns", "surahs"] as const;
const SOURCES = ["semantic", "meanings", "dictionary", "hadith", "books", "mine"] as const;
type Kind = (typeof KINDS)[number] | (typeof SOURCES)[number];
const ALL: Kind[] = [...KINDS, ...SOURCES];
const EXAMPLES = ["الرحمن", "ك ت ب", "2:255", "الصلاة", "مَفْعُول", "s-b-r", "mercy"];
const REFERENCE = ["verse_ref", "word_loc", "juz", "hizb", "page"];
const DETECT_NOTE: Record<string, string> = {
  verse_ref: "noteVerse",
  word_loc: "noteWordLoc",
  juz: "noteDivision",
  hizb: "noteDivision",
  page: "noteDivision",
  root: "noteRoot",
  pattern: "notePattern",
  arabic_word: "noteArabic",
  arabic_phrase: "noteArabic",
  latin: "noteLatin",
  translit: "noteTranslit",
  english: "noteEnglish",
  surah: "noteSurah",
};
const PAGE = 30;
// a hamza on any seat is the stored ء, alef maqṣūra the stored ي (SRC-15), as the API folds them
const RADICAL: Record<string, string> = { "أ": "ء", "إ": "ء", "آ": "ء", "ؤ": "ء", "ئ": "ء", "ٱ": "ء", "ى": "ي" };
const foldRadical = (c: string) => RADICAL[c] ?? c;

/** «⁨…⁩» from the search index's highlight (FSI…PDI) becomes a <mark>, bidi-safe. */
function Highlight({ text }: { text: string }) {
  const parts = text.split(/⁨|⁩/);
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <mark key={i} className="kwic-key">{p}</mark> : <span key={i}>{p}</span>))}
    </>
  );
}

/**
 * A verse found by its words, in the mushaf's own text (law L1; audit 27 F03): the index matches the everyday
 * spelling and marks it there; the marks are carried to the mushaf's words by position where both spellings hold the
 * same number of words (the verse-end sign aside), and otherwise the verse is shown unmarked rather than misplaced.
 */
function MushafMarked({ qpc, highlight }: { qpc: string; highlight?: string | null }) {
  const words = qpc.split(" ");
  const end = words.length && !/[\u0621-\u064A]/.test(words[words.length - 1]) ? words.pop()! : null;
  const marked = new Set<number>();
  if (highlight) {
    let inMark = false;
    highlight
      .split(" ")
      .filter(Boolean)
      .forEach((w, i) => {
        if (w.includes("\u2068")) inMark = true;
        if (inMark) marked.add(i);
        if (w.includes("\u2069")) inMark = false;
      });
    if (highlight.replace(/[\u2068\u2069]/g, "").split(" ").filter(Boolean).length !== words.length) marked.clear();
  }
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {marked.has(i) ? <mark className="kwic-key">{w}</mark> : w}
        </Fragment>
      ))}
      {end && <> {end}</>}
    </>
  );
}

type VerseRow = { verse: Verse; highlight?: string | null; trans?: string | null };
const verseRowsOf = (d: SearchPayload): VerseRow[] =>
  d.results.passages?.length ? d.results.passages.filter((p) => p.verse).map((p) => ({ verse: p.verse!, highlight: p.highlight_ar, trans: p.highlight_en ?? p.trans_en })) : d.results.verses.map((v) => ({ verse: v }));

/**
 * One kind, paged (SRC-12, 21, 23): the first page comes with the search, each "show more" reveals `step`
 * more and asks the API for the next page when the loaded rows run out. Counts are the matches, not the rows.
 */
function usePaged<T>(dq: string, only: "verses" | "lemmas" | "dictionary" | "texts" | "books" | "meanings" | "semantic", first: T[], total: number, pick: (d: SearchPayload) => T[], key: (x: T) => string, step: number) {
  const [state, setState] = useState({ dq, shown: step });
  const shown = state.dq === dq ? state.shown : step;
  const pages = Math.max(0, Math.ceil((Math.min(shown, total) - first.length) / PAGE));
  const extra = useQueries({
    queries: Array.from({ length: pages }, (_, i) => ({
      queryKey: ["search-page", dq, only, i],
      queryFn: () => getJSON<SearchPayload>(`/search?q=${encodeURIComponent(dq)}&limit=${PAGE}&offset=${PAGE * (i + 1)}&only=${only}`),
      staleTime: Infinity,
    })),
  });
  const seen = new Set<string>();
  const rows = [...first, ...extra.flatMap((x) => (x.data ? pick(x.data) : []))].filter((x) => !seen.has(key(x)) && !!seen.add(key(x)));
  return {
    rows: rows.slice(0, shown),
    total,
    loading: extra.some((x) => x.isFetching),
    more: shown < total ? () => setState({ dq, shown: shown + step }) : null,
  };
}

/**
 * Search (design 05 §5.2, inventory SRC-01…43 with the Quran notes SRC-Q01…Q07): live results as you
 * type, what the query was understood as, kind and source facets with the true count of matches, a
 * positional root builder (first radical on the right), ayat first with the keyword marked, words (all the
 * words on a pattern when the query names one), roots with their meaning, patterns leading to their words,
 * sūras, dictionary entries, and the reader's own texts searched in the browser; a verse reference or range
 * is pinned and Enter goes to it; kinds and letters live in the URL; empty, loading and error states, and a
 * note when the simpler engine answers.
 */
export function SearchScreen({ initialQ, initial, initialKinds, initialLetters }: { initialQ: string; initial: SearchPayload | null; initialKinds: string; initialLetters: string }) {
  const t = useTranslations("search");
  const th = useTranslations("hadith");
  const locale = useLocale();
  const router = useRouter();
  const client = useIsClient();
  const [q, setQ] = useState(initialQ);
  const dq = useDebounced(q.trim(), 160);
  const [kinds, setKinds] = useState<Record<Kind, boolean>>(() => {
    const on = initialKinds ? new Set(initialKinds.split(",")) : null;
    return Object.fromEntries(ALL.map((k) => [k, on ? on.has(k) : true])) as Record<Kind, boolean>;
  });
  const [letters, setLetters] = useState<[string, string, string]>(() => {
    const l = initialLetters.split(",");
    return [l[0] ?? "", l[1] ?? "", l[2] ?? ""].map((x) => [...x].pop() ?? "") as [string, string, string];
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const res = useQuery({
    queryKey: ["search", dq],
    queryFn: () => getJSON<SearchPayload>(`/search?q=${encodeURIComponent(dq)}&limit=${PAGE}`),
    enabled: dq.length > 0,
    initialData: dq === initialQ.trim() && initial ? initial : undefined,
    placeholderData: (prev) => prev,
  });
  const lettered = letters.some(Boolean);
  const byLetters = useQuery({
    queryKey: ["roots-by-letters", letters.join("|")],
    queryFn: () => {
      const p = new URLSearchParams({ limit: "200" });
      letters.forEach((l, i) => l && p.set(`l${i + 1}`, l));
      return getJSON<{ data: Root[]; total: number }>(`/roots?${p}`);
    },
    enabled: lettered && !dq,
  });
  const mine = useQuery({ queryKey: ["search-mine", dq], queryFn: () => searchMyTexts(dq), enabled: client && dq.length > 1 });

  // The address bar carries the query, the kinds turned on and the root letters, so a search can be shared
  // and reloaded as it was (SRC-31, SHL-S04).
  useEffect(() => {
    const url = new URL(window.location.href);
    const set = (k: string, v: string) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k));
    set("q", dq);
    set("k", ALL.every((k) => kinds[k]) ? "" : ALL.filter((k) => kinds[k]).join(","));
    set("l", lettered ? letters.join(",") : "");
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url.href);
  }, [dq, kinds, letters, lettered]);

  const data = dq ? res.data : undefined;
  const r = data?.results;
  const totals = data?.totals ?? {};
  const detected = data?.detected;
  const reference = !!detected && REFERENCE.includes(detected.kind);
  const firstVerses = useMemo(() => (data ? verseRowsOf(data) : []), [data]);
  const verses = usePaged(dq, "verses", firstVerses, reference ? firstVerses.length : (totals.verses ?? firstVerses.length), verseRowsOf, (x) => x.verse.key, 20);

  // the letters narrow roots and words by position, with the hamza seats folded (SRC-15)
  const fits = (l: string[] | undefined) => !!l && letters.every((x, i) => !x || foldRadical(x) === l[i]);
  const firstLemmas = useMemo(() => r?.lemmas ?? [], [r]);
  const words = usePaged(dq, "lemmas", firstLemmas, totals.lemmas ?? firstLemmas.length, (d) => d.results.lemmas, (x) => String(x.id), 12);
  const shownWords = lettered ? words.rows.filter((l) => fits(l.root ? [...l.root].map(foldRadical) : undefined)) : words.rows;
  const roots = lettered ? (r ? r.roots.filter((x) => fits(x.letters)) : (byLetters.data?.data ?? [])) : (r?.roots ?? []);
  const rootsTotal = lettered && !r ? (byLetters.data?.total ?? 0) : roots.length;
  const firstDict = useMemo(() => r?.dictionary ?? [], [r]);
  const dict = usePaged(dq, "dictionary", firstDict, totals.dictionary ?? firstDict.length, (d) => d.results.dictionary ?? [], (x) => String(x.entry_id), 5);
  const firstTexts = useMemo(() => r?.texts ?? [], [r]);
  const hadith = usePaged(dq, "texts", firstTexts, totals.texts ?? firstTexts.length, (d) => d.results.texts ?? [], (x) => x.uri, 10);
  const firstBooks = useMemo(() => r?.books ?? [], [r]);
  const books = usePaged(dq, "books", firstBooks, totals.books ?? firstBooks.length, (d) => d.results.books ?? [], (x) => x.uri, 10);
  const firstMeanings = useMemo(() => r?.meanings ?? [], [r]);
  const meanings = usePaged(dq, "meanings", firstMeanings, totals.meanings ?? firstMeanings.length, (d) => d.results.meanings ?? [], (x) => x.verse.key, 5);
  const firstSemantic = useMemo(() => r?.semantic ?? [], [r]);
  const semantic = usePaged(dq, "semantic", firstSemantic, totals.semantic ?? firstSemantic.length, (d) => d.results.semantic ?? [], (x) => x.verse.key, 5);
  const patterns = r?.patterns ?? [];
  const surahs = r?.surahs ?? [];
  const mineHits = dq ? (mine.data?.hits ?? []) : [];
  const counts: Record<Kind, number> = {
    verses: verses.total,
    words: lettered ? shownWords.length : words.total,
    roots: rootsTotal,
    patterns: patterns.length,
    surahs: surahs.length,
    semantic: semantic.total,
    meanings: meanings.total,
    dictionary: dict.total + (r?.dict_roots?.length ?? 0),
    hadith: hadith.total,
    books: books.total,
    mine: dq ? (mine.data?.total ?? 0) : 0,
  };
  const total = ALL.reduce((a, k) => a + (kinds[k] ? counts[k] : 0), 0); // only what is shown (SRC-26)
  const exact = reference ? firstVerses[0]?.verse : undefined;
  const range = detected?.kind === "verse_ref" && detected.to && firstVerses.length > 1 ? `${verseRef(firstVerses[0].verse.key, locale)}–${formatNumber(firstVerses[firstVerses.length - 1].verse.ayah, locale)}` : null;
  // a word's place opens the word there; a verse its panel; a juzʾ, ḥizb or page the reading where it begins
  const exactHref = exact ? (detected?.kind === "word_loc" ? `/word/${exact.surah}:${exact.ayah}:${detected.word}` : detected?.kind === "verse_ref" ? `/quran/${exact.surah}/${exact.ayah}` : `/quran/${exact.surah}#v${exact.ayah}`) : null;
  // the verses as a concordance: the root asked for, or the root of the first word found
  const concordanceHref = detected?.kind === "root" && r?.roots[0] ? `/concordance?root=${encodeURIComponent(r.roots[0].key)}` : words.rows[0]?.slug && words.rows[0].root ? `/concordance?w=${encodeURIComponent(words.rows[0].slug)}` : null;
  // initial results come from the server render, so "has data" — not "has fetched" — decides
  const empty = !!dq && !!data && !res.isError && total === 0 && !mine.isFetching;
  const onPattern = detected?.kind === "pattern";
  // plan B28: the word typed as everyday spelling is written otherwise in the mushaf — said, with the term
  const spelled = (r?.words ?? []).filter((w) => w.exact).sort((a, b) => b.occurrences - a.occurrences)[0];
  const spelledNote = spelled?.rasm_differs && spelled.mushaf ? spelled : null;

  function setLetter(i: number, v: string) {
    const ch = [...v.replace(/[^ء-ي]/g, "")].pop() ?? "";
    const next = [...letters] as [string, string, string];
    next[i] = ch;
    setLetters(next);
    if (ch && i < 2) boxes.current[i + 1]?.focus(); // typing advances (SRC-37, SRC-Q04)
  }
  const facetRow = (k: Kind, label: string) => (
    <label key={k} className="facet-row">
      <input type="checkbox" checked={kinds[k]} onChange={(e) => setKinds({ ...kinds, [k]: e.target.checked })} />
      <span className="flex-1">{label}</span>
      <span className="mono text-[11px] text-t3">{formatNumber(counts[k], locale)}</span>
    </label>
  );

  const facets = (
    <div className="search-facets">
      <fieldset className="flex flex-col gap-1">
        <legend className="label-caps mb-1">{t("facetKind")}</legend>
        {KINDS.map((k) => facetRow(k, t(`kind_${k}`)))}
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="label-caps mb-1">{t("facetSource")}</legend>
        {facetRow("verses", t("sourceQuran"))}
        {facetRow("semantic", t("sourceSemantic"))}
        {facetRow("meanings", t("sourceMeanings"))}
        {facetRow("dictionary", t("sourceDictionaries"))}
        {facetRow("hadith", t("sourceHadith"))}
        {facetRow("books", t("sourceBooks"))}
        {facetRow("mine", t("sourceMine"))}
        <p className="text-[11px] leading-relaxed text-t3">{t("sourceMineNote")}</p>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="label-caps mb-1">{t("rootBuilder")}</legend>
        <div className="flex gap-1.5" dir="rtl">
          {[0, 1, 2].map((i) => (
            <input
              key={i}
              ref={(el) => {
                boxes.current[i] = el;
              }}
              value={letters[i]}
              onChange={(e) => setLetter(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !letters[i] && i > 0) boxes.current[i - 1]?.focus();
              }}
              className="letter-box"
              aria-label={t("letter", { n: formatNumber(i + 1, locale) })}
              placeholder="–"
              lang="ar"
              dir="rtl"
              inputMode="text"
            />
          ))}
          {lettered && (
            <button type="button" className="text-[11.5px] text-t3 hover:text-t1" onClick={() => setLetters(["", "", ""])}>
              {t("clearLetters")}
            </button>
          )}
        </div>
        <p className="text-[11px] leading-relaxed text-t3">{t("rootBuilderHint")}</p>
      </fieldset>
    </div>
  );

  // A single word, root, transliteration or English gloss is answered by the word itself: a card with the best match,
  // then words, roots and patterns before the verses (design 05 §5.2: Words · Roots · Patterns · Passages). A phrase or a
  // reference keeps the verses first. The verses-first order for every query (SRC-17, adapted) left the word a casual
  // reader typed three screens down (audit 27 F01).
  const wordFirst = !!detected && ["arabic_word", "root", "translit", "english", "latin", "surah"].includes(detected.kind);
  // a sūra asked for by name — or a word that is also a sūra's name — has its own card, so not a group as well
  const surahLead = kinds.surahs && (detected?.kind === "surah" || !!detected?.surah_hint) ? surahs[0] : undefined;
  const order: Kind[] = wordFirst
    ? ["words", "roots", "patterns", ...(surahLead ? [] : (["surahs"] as Kind[])), "verses", "semantic", "meanings", "dictionary", "hadith", "books", "mine"]
    : ["verses", "semantic", "meanings", "words", "roots", "patterns", "surahs", "dictionary", "hadith", "books", "mine"];
  // a sūra asked for with more than its name («سورة الكهف») has no word to offer; its bare name («الكهف») does
  const bestLemma = wordFirst && !lettered && detected?.kind !== "root" && !(detected?.kind === "surah" && /\s/.test(dq.trim())) && kinds.words ? shownWords.find((l) => l.slug) : undefined;
  const bestRoot = wordFirst && !lettered && kinds.roots ? (bestLemma ? roots.find((x) => x.key === bestLemma.root) : detected?.kind === "root" ? roots[0] : undefined) : undefined;
  const bestCard =
    bestLemma || bestRoot ? (
      <section className="best-match" aria-labelledby="best-match-title" data-testid="best-match">
        <h2 id="best-match-title" className="label-caps">
          {t("bestMatch")}
        </h2>
        {bestLemma ? (
          <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="best-head ar-classical text-word" lang="ar" dir="rtl">
              {bestLemma.ar}
            </span>
            <span className="text-[12.5px] text-t2">{[bestLemma.envelope?.translit ?? bestLemma.translit, locale === "ar" ? bestLemma.pos_label?.ar : bestLemma.pos_label?.en].filter(Boolean).join(" • ")}</span>
            <span className="text-[12.5px] text-t2">{t("bestCount", cnt(bestLemma.occurrences, locale))}</span>
          </p>
        ) : (
          bestRoot && (
            <p className="best-head ar-classical tracking-[.06em] text-root" lang="ar" dir="rtl">
              {bestRoot.spaced}
            </p>
          )
        )}
        {locale !== "ar" && bestLemma?.gloss_en && (
          <p className="text-[14px] text-t1" lang="en" dir="ltr">
            {bestLemma.gloss_en}
          </p>
        )}
        {bestRoot && (
          <div className="flex flex-col gap-1 text-[13px] text-t2">
            <p>
              {bestLemma && (
                <>
                  <span className="ar-classical text-[17px] text-root" lang="ar">
                    {bestRoot.spaced}
                  </span>
                  {" — "}
                </>
              )}
              {t(bestLemma ? "bestRootLine" : "bestRootOnly", cnt(bestRoot.occurrences, locale))}
            </p>
            {bestRoot.gist_ar && (
              <p className="ar-classical text-[17px] leading-[1.8] text-t1" lang="ar" dir="rtl">
                {bestRoot.gist_ar} <span className="text-[11.5px] text-t3">{t("bestGistBy")}</span>
              </p>
            )}
          </div>
        )}
        <p className="flex flex-wrap gap-2">
          {bestLemma?.slug && (
            <Link href={`/read?w=${encodeURIComponent(bestLemma.slug)}`} className="btn btn-primary">
              {t("bestOpenWord")}
            </Link>
          )}
          {bestRoot && (
            <Link href={`/roots/${encodeURIComponent(bestRoot.key)}`} className="btn">
              {t("bestOpenRoot")}
            </Link>
          )}
          <Link href={bestLemma?.slug ? `/concordance?w=${encodeURIComponent(bestLemma.slug)}` : `/concordance?root=${encodeURIComponent(bestRoot!.key)}`} className="btn">
            {t("bestPlaces")}
          </Link>
        </p>
      </section>
    ) : null;

  // A sūra named in any spelling — «سورة الكهف», «يس», «surah yasin» — is answered by the sūra itself, first; a word that
  // is also a sūra's name («nur», «kahf») keeps its word first and offers the sūra beside it (research 28 Q03)
  const surahCard = surahLead ? (
    <section className={"best-match" + (detected?.kind === "surah" ? "" : " is-aside")} aria-labelledby="surah-lead-title" data-testid="surah-lead">
      <h2 id="surah-lead-title" className="label-caps">
        {detected?.kind === "surah" ? t("bestMatch") : t("surahAlso")}
      </h2>
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <Link href={`/quran/${surahLead.number}`} className="best-head ar-classical text-word" lang="ar" dir="rtl">
          {`سورة ${surahLead.name_ar}`}
        </Link>
        <span className="text-[12.5px] text-t2">
          {[locale === "ar" ? null : surahLead.name_translit, t("versesN", cnt(surahLead.verse_count, locale)), surahLead.revelation_place === "meccan" ? t("surahMeccan") : surahLead.revelation_place === "medinan" ? t("surahMedinan") : null].filter(Boolean).join(" • ")}
        </span>
      </p>
      <p className="flex flex-wrap gap-2">
        <Link href={`/quran/${surahLead.number}`} className={"btn" + (detected?.kind === "surah" ? " btn-primary" : "")}>
          {t("surahRead")}
        </Link>
        <Link href={`/quran/${surahLead.number}?mode=about`} className="btn">
          {t("surahAbout")}
        </Link>
      </p>
    </section>
  ) : null;

  // each kind's section, rendered in the order the query calls for (below)
  const sections: Record<Kind, React.ReactNode> = {
    verses: kinds.verses && verses.rows.length > 0 && (
          <ResultGroup title={t("sectionVerses")} n={verses.total} link={concordanceHref ? { href: concordanceHref, label: t("openConcordance") } : undefined}>
            <ul className="flex flex-col gap-2">
              {verses.rows.map(({ verse: v, highlight, trans }) => (
                <li key={v.key}>
                  <Link href={`/quran/${v.surah}/${v.ayah}`} className="result-row is-verse">
                    <span className="dot" style={{ background: "var(--c-sentence)" }} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="quran text-[19px] leading-[1.9] text-t1" lang="ar" dir="rtl">
                        <MushafMarked qpc={v.text_qpc} highlight={highlight} />
                      </span>
                      {trans && locale === "en" && <span className="truncate text-[12px] text-t2" lang="en" dir="ltr"><Highlight text={trans} /></span>}
                    </span>
                    <span className="mono shrink-0 text-[11px] text-t3" dir="ltr">{verseRef(v.key, locale)}</span>
                    <span className="shrink-0 text-[11.5px] text-t3" lang="ar">{v.name_ar}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <More paged={verses} />
          </ResultGroup>
    ),
    semantic: kinds.semantic && semantic.rows.length > 0 && (
          <ResultGroup title={t("sectionSemantic")} n={semantic.total}>
            <p className="-mt-1 mb-2 text-[12px] leading-relaxed text-t3">{t(data?.semantic?.lang === "en" ? "semanticNoteEn" : "semanticNoteAr")}</p>
            <ul className="flex flex-col gap-2">
              {semantic.rows.map((m) => {
                const en = data?.semantic?.lang === "en";
                const work = m.source.work ? (locale === "ar" ? m.source.work.title_ar : m.source.work.title_en) : "";
                return (
                  <li key={m.verse.key} className="result-row flex-col items-stretch" data-semantic={m.verse.key}>
                    <Link href={`/quran/${m.verse.surah}/${m.verse.ayah}`} className="flex flex-wrap items-baseline gap-x-2 hover:underline">
                      <span className="mono text-[12px] text-t3">{verseRef(m.verse.key, locale)}</span>
                      <span className="text-[12.5px] text-t2" lang={locale === "ar" ? "ar" : "en"}>{locale === "ar" ? `سورة ${m.verse.name_ar}` : m.verse.name_translit}</span>
                      <span className="ms-auto text-[11px] text-t3">{t(m.by_meaning && m.by_words ? "foundBoth" : m.by_meaning ? "foundMeaning" : "foundWords")}</span>
                    </Link>
                    <p className="quran line-clamp-2 text-[19px] leading-[1.9]" lang="ar" dir="rtl">{m.verse.text_qpc}</p>
                    {m.source.text && (
                      <div className="flex flex-col gap-0.5 border-t border-line pt-1.5">
                        <span className="text-[11.5px] text-t3">{t("semanticRead", { work })}</span>
                        <span className={"line-clamp-3 text-[14px] leading-[1.8] text-t1" + (en ? "" : " ar-classical text-[16px]")} lang={en ? "en" : "ar"} dir={en ? "ltr" : "rtl"}>
                          {m.source.text}
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <More paged={semantic} />
          </ResultGroup>
    ),
    meanings: kinds.meanings && meanings.rows.length > 0 && (
          <ResultGroup title={t("sectionMeanings")} n={meanings.total}>
            <p className="-mt-1 mb-2 text-[12px] leading-relaxed text-t3">{t("meaningsNote")}</p>
            <ul className="flex flex-col gap-2">
              {meanings.rows.map((m) => (
                <li key={m.verse.key} className="result-row flex-col items-stretch">
                  <Link href={`/quran/${m.verse.surah}/${m.verse.ayah}`} className="flex flex-wrap items-baseline gap-x-2 hover:underline">
                    <span className="mono text-[12px] text-t3">{verseRef(m.verse.key, locale)}</span>
                    <span className="text-[12.5px] text-t2" lang={locale === "ar" ? "ar" : "en"}>{locale === "ar" ? `سورة ${m.verse.name_ar}` : m.verse.name_translit}</span>
                  </Link>
                  <p className="quran line-clamp-2 text-[19px] leading-[1.9]" lang="ar" dir="rtl">{m.verse.text_qpc}</p>
                  <ul className="flex flex-col gap-1.5">
                    {m.sources.map((s, i) => (
                      <li key={`${s.work.id}-${i}`} className="flex flex-col gap-0.5 border-t border-line pt-1.5">
                        <span className="text-[11.5px] text-t3">
                          <bdi lang={s.kind === "translation" ? "en" : "ar"}>{(locale === "ar" ? s.work.title_ar : s.work.title_en) ?? s.work.title_ar ?? s.work.id}</bdi> • {t(`meaningKind.${s.kind}`)}
                        </span>
                        {s.excerpt && (
                          <span className={"line-clamp-3 text-[14px] leading-[1.8] text-t1" + (s.kind === "translation" ? "" : " ar-classical text-[16px]")} lang={s.kind === "translation" ? "en" : "ar"} dir={s.kind === "translation" ? "ltr" : "rtl"}>
                            <Highlight text={s.excerpt} />
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            <More paged={meanings} />
          </ResultGroup>
    ),
    words: kinds.words && shownWords.length > 0 && (
          <ResultGroup title={onPattern && detected?.ar ? t("sectionLemmasOnPattern", { pattern: detected.ar }) : t("sectionLemmas")} n={counts.words}>
            <ul className="result-grid">
              {shownWords.map((l) => (
                <li key={l.id}>
                  <Link href={l.slug ? `/read?w=${encodeURIComponent(l.slug)}` : `/search?q=${encodeURIComponent(l.ar)}`} className="result-row">
                    <span className="dot" style={{ background: "var(--c-word)" }} />
                    <span className="ar-classical min-w-[80px] text-[20px] text-word" lang="ar" dir="rtl">{l.ar}</span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-t2">
                      {[l.envelope?.translit ?? l.translit, locale === "ar" ? l.pos_label?.ar : (l.gloss_en ?? l.senses_en?.[0])].filter(Boolean).join(" • ")}
                    </span>
                    {l.root_spaced && <span className="ar-classical shrink-0 text-[15px] text-root" lang="ar">{l.root_spaced}</span>}
                  </Link>
                </li>
              ))}
            </ul>
            {!lettered && <More paged={words} />}
            {spelledNote && (
              <p className="mt-2 text-[12.5px] text-t2" data-testid="rasm-note">
                {t.rich("rasmNote", {
                  mushaf: () => (
                    <span className="quran text-[17px]" lang="ar" dir="rtl">
                      {spelledNote.mushaf}
                    </span>
                  ),
                  term: (c) => <Term id="rasm">{c}</Term>,
                })}
              </p>
            )}
            {(r?.words.length ?? 0) > 0 && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-t3">
                {t("formsLead")}
                {r!.words.slice(0, 10).map((w) => (
                  <Link key={`${w.form}-${w.lemma_id}`} href={`/word/${w.sample}`} className="chip" title={t("formMeta", cnt(w.occurrences, locale))}>
                    <span className="ar-classical text-[15px]" lang="ar">{w.display}</span>
                    <span className="mono text-[10.5px]">{formatNumber(w.occurrences, locale)}</span>
                  </Link>
                ))}
              </p>
            )}
          </ResultGroup>
    ),
    roots: kinds.roots && roots.length > 0 && (
          <ResultGroup title={t("sectionRoots")} n={rootsTotal} link={{ href: "/concordance", label: t("concordanceLink") }}>
            <ul className="result-grid">
              {roots.slice(0, lettered && !r ? 200 : 12).map((x) => (
                <li key={x.key}>
                  <Link href={`/concordance?root=${encodeURIComponent(x.key)}`} className="result-row is-root">
                    <span className="dot" style={{ background: "var(--c-root)" }} />
                    <span className="ar-classical min-w-[80px] text-[20px] tracking-[.06em] text-root" lang="ar" dir="rtl">{x.spaced}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="mono truncate text-[11.5px] text-t3" dir="ltr">{x.translit}</span>
                      {/* the root's meaning: Ibn Fāris's statement, or the English gloss where one exists (SRC-18) */}
                      {locale !== "ar" && x.gloss_en ? (
                        <span className="truncate text-[12px] text-t2">{x.gloss_en}</span>
                      ) : (
                        x.gist_ar && <span className="truncate text-[12.5px] text-t2" lang="ar" dir="rtl">{x.gist_ar}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-[11.5px] text-t3">{t("rootMetaN", { ...cnt(x.occurrences, locale) })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </ResultGroup>
    ),
    patterns: kinds.patterns && patterns.length > 0 && (
          <ResultGroup title={t("sectionPatterns")} n={patterns.length}>
            <ul className="result-grid">
              {patterns.slice(0, 6).map((p) => (
                <li key={p.slug}>
                  {/* a pattern leads to its words (SRC-20): the query that names it lists them */}
                  <Link href={`/search?q=${encodeURIComponent(p.ar.full)}`} className="result-row" aria-current={onPattern && detected?.pattern === p.slug ? "true" : undefined}>
                    <span className="dot" style={{ background: "var(--c-form)" }} />
                    <span className="ar-classical min-w-[80px] text-[20px] text-form" lang="ar" dir="rtl">{p.ar.full}</span>
                    <span className="mono min-w-0 flex-1 truncate text-[11.5px] text-t3" dir="ltr">{p.ar.translit}</span>
                    <span className="shrink-0 text-[11.5px] text-t3">{t("wordsOnPattern", cnt(p.lemma_count, locale))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </ResultGroup>
    ),
    surahs: kinds.surahs && surahs.length > 0 && (
          <ResultGroup title={t("sectionSurahs")} n={surahs.length}>
            <ul className="result-grid">
              {surahs.map((s) => (
                <li key={s.number}>
                  <Link href={`/quran/${s.number}`} className="result-row">
                    <span className="dot" style={{ background: "var(--c-sentence)" }} />
                    <span className="ar-classical flex-1 text-[20px]" lang="ar">{`سورة ${s.name_ar}`}</span>
                    <span className="shrink-0 text-[11.5px] text-t3">{t("versesN", cnt(s.verse_count, locale))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </ResultGroup>
    ),
    dictionary: kinds.dictionary && (dict.rows.length > 0 || (r?.dict_roots?.length ?? 0) > 0) && (
          <ResultGroup title={t("sectionDictionary")} n={dict.total + (r?.dict_roots?.length ?? 0)}>
            {/* the roots themselves first: a page each in the dictionary, the Quran's or not (P11.1) */}
            {(r?.dict_roots?.length ?? 0) > 0 && (
              <ul className="mb-3 flex flex-wrap gap-2" aria-label={t("dictRoots")}>
                {r!.dict_roots!.map((x) => (
                  <li key={x.key}>
                    <Link href={`/dictionary/${encodeURIComponent(x.key)}`} className="chip min-h-[40px] gap-2">
                      <span className="ar-classical text-[18px]" lang="ar">{x.display}</span>
                      <span className="text-[11.5px] text-t3">{x.quran_root ? t("dictRootQuran") : t("dictRootLexica", cnt(x.lexica, locale))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <ul className="flex flex-col gap-2">
              {dict.rows.map((e) => {
                const body = (
                  <>
                    <span className="dot" style={{ background: "var(--c-desc)" }} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="ar-classical text-[18px] text-t1" lang="ar">{e.headword}</span>
                        {e.work && <span className="text-[11.5px] text-t3">{t("dictBy", locale === "ar" ? { title: e.work.title_ar, author: e.work.author_ar } : { title: e.work.title_en, author: e.work.author_en })}</span>}
                      </span>
                      {e.excerpt && (
                        <span className={"line-clamp-2 text-[13px] leading-relaxed text-t2" + (e.work?.lang === "ar" ? " ar-classical text-[15px]" : "")} lang={e.work?.lang === "en" ? "en" : "ar"} dir={e.work?.lang === "en" ? "ltr" : "rtl"}>
                          <Highlight text={e.excerpt} />
                        </span>
                      )}
                    </span>
                    {e.root_spaced && <span className="ar-classical shrink-0 text-[15px] text-root" lang="ar">{e.root_spaced}</span>}
                  </>
                );
                // an article opens on its root's page in the dictionary, every lexicon's article beside it
                // the article itself on its root's page, by its identifier (P1.7a)
                const href = e.dict_root ? (e.uri ? articleHref(e.dict_root, e.uri) : dictHref(e.dict_root)) : e.root_key ? `/roots/${encodeURIComponent(e.root_key)}#lexicon` : null;
                return <li key={e.entry_id}>{href ? <Link href={href} className="result-row">{body}</Link> : <div className="result-row">{body}</div>}</li>;
              })}
            </ul>
            <More paged={dict} />
          </ResultGroup>
    ),
    hadith: kinds.hadith && hadith.rows.length > 0 && (
          <ResultGroup title={t("sectionHadith")} n={hadith.total}>
            <ul className="flex flex-col gap-2">
              {hadith.rows.map((h) => (
                <li key={h.uri}>
                  <Link href={hadithHref(h.text.slug, h.ref)} className="result-row">
                    <span className="dot" style={{ background: "var(--c-sentence)" }} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="line-clamp-2 ar-classical text-[16px] leading-[1.8] text-t1" lang="ar" dir="rtl">
                        {h.excerpt ? <Highlight text={h.excerpt} /> : `${h.start}…`}
                      </span>
                      <span className="text-[11.5px] text-t3">
                        {t("hadithIn", { book: locale === "ar" ? h.text.title_ar : h.text.title_en, ref: unnumbered(h.ref) ? th("unnumbered", { n: refText(h.ref, locale) }) : refText(h.ref, locale) })} — <bdi lang="ar">{h.top.title_ar}</bdi>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <More paged={hadith} />
          </ResultGroup>
    ),
    books: kinds.books && books.rows.length > 0 && (
          <ResultGroup title={t("sectionBooks")} n={books.total}>
            <ul className="flex flex-col gap-2">
              {books.rows.map((h) => (
                <li key={h.uri}>
                  <Link href={paragraphHref(h.text.slug, h.ref)} className="result-row">
                    <span className="dot" style={{ background: "var(--c-desc)" }} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="line-clamp-2 ar-classical text-[16px] leading-[1.8] text-t1" lang="ar" dir="rtl">
                        {h.excerpt ? <Highlight text={h.excerpt} /> : `${h.start}…`}
                      </span>
                      <span className="text-[11.5px] text-t3">
                        <bdi lang="ar">{h.text.title_ar}</bdi>
                        {h.chapter.title_ar && (
                          <>
                            {" — "}
                            <bdi lang="ar">{h.chapter.title_ar}</bdi>
                          </>
                        )}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <More paged={books} />
          </ResultGroup>
    ),
    mine: kinds.mine && mineHits.length > 0 && (
          <ResultGroup title={t("sectionMine")} n={counts.mine}>
            <ul className="flex flex-col gap-2">
              {mineHits.map((h) => (
                <li key={`${h.id}-${h.passage}`}>
                  <Link href={`/library/text/${h.id}#p${h.passage}`} className="result-row">
                    <span className="dot" style={{ background: "var(--c-sentence)" }} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="ar-classical text-[16px] leading-[1.8] text-t1" lang="ar" dir="rtl">
                        {h.before && `… ${h.before} `}
                        <mark className="kwic-key">{h.match}</mark>
                        {h.after && ` ${h.after} …`}
                      </span>
                      <span className="text-[11.5px] text-t3">{t("mineIn", { title: h.title, n: formatNumber(h.passage, locale) })}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </ResultGroup>
    ),
  };
  return (
    <div className="search-screen">
      <form
        role="search"
        className="search-bar"
        onSubmit={(e) => {
          e.preventDefault();
          // an exact reference goes straight to its verse (SRC-05, SRC-Q01)
          if (exactHref) router.push(exactHref);
        }}
      >
        <Icon name="search" size={17} className="text-t3" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t("pageTitle")}
          placeholder={t("placeholder")}
          dir="auto"
          className={"search-input " + (hasArabic(q) ? "ar-classical" : "")}
          enterKeyHint="search"
          autoFocus={!initialQ}
        />
        <span className="text-[12px] text-t3" aria-live="polite">{dq && data ? t("totalN", cnt(total, locale)) : ""}</span>
      </form>
      <div className="search-detect" aria-live="polite">
        <span className="text-t3">{t("understoodAs")}</span>
        <span className={"detect-pill" + (detected?.kind === "root" ? " is-root" : onPattern ? " is-form" : "")}>
          {detected ? (detected.intent === "meaning" ? t("intentMeaning") : locale === "ar" ? detected.label_ar : detected.label_en) : "—"}
          {detected?.intent === "meaning" && detected.term && (
            <span className="ar-classical ms-1.5 text-[15px]" dir="auto">
              {detected.term}
            </span>
          )}
          {onPattern && detected?.ar && (
            <span className="ar-classical ms-1.5 text-[15px]" lang="ar">
              {detected.ar}
            </span>
          )}
        </span>
        {/* «the word itself is searched too» holds for an Arabic sūra name only: a Latin one is not searched as a word */}
        <span className="text-t3">{detected ? (DETECT_NOTE[detected.kind] && !(detected.kind === "surah" && !hasArabic(dq)) ? t(DETECT_NOTE[detected.kind]) : "") : t("typeQuery")}</span>
        {exactHref && (
          <Link href={exactHref} className="btn ms-auto min-h-[32px]">
            {range ? t("goToRange", { ref: range }) : detected?.kind === "word_loc" ? t("goToWord", { ref: verseRef(`${exact!.key}:${detected.word}`, locale) }) : t("goToVerse", { ref: verseRef(exact!.key, locale) })}
          </Link>
        )}
      </div>
      {data?.engine === "postgres" && (
        <p className="search-fallback" role="note">
          {t("fallbackNote")}
        </p>
      )}
      {/* a verse quoted («قل هو الله احد») is found, not asked: the banner waits for a query no verse holds (research 28 Q19) */}
      {dq && looksLikeQuestion(dq) && detected?.intent !== "meaning" && !(detected?.kind === "arabic_phrase" && verses.total > 0 && !/[؟?]\s*$/.test(dq)) && (
        <p className="search-fallback" role="note">
          {t("askBanner")}{" "}
          <Link href={`/ask?q=${encodeURIComponent(dq)}`} className="text-word underline">{t("askBannerGo")}</Link>
        </p>
      )}
      {data?.semantic?.status === "unavailable" && (
        <p className="search-fallback" role="note">
          {t("semanticUnavailable")}
        </p>
      )}
      <button type="button" className="btn search-filters-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
        <Icon name="sliders" size={13} />
        {t("filters")}
      </button>
      <div className="search-body">
        <aside className={"search-side" + (filtersOpen ? " is-open" : "")} aria-label={t("filters")}>
          {facets}
        </aside>
        <div className="search-results" aria-busy={res.isFetching}>
          {!dq && !lettered && (
            <div className="flex flex-col gap-3">
              <p className="text-[13px] text-t2">{t("hint")}</p>
              <ul className="flex flex-wrap gap-2">
                {EXAMPLES.map((e) => (
                  <li key={e}>
                    <button type="button" className="chip min-h-[36px]" onClick={() => setQ(e)} dir="auto">{e}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {dq && !res.data && res.isFetching && (
            <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-card-2" />)}
            </div>
          )}
          {res.isError && (
            <p className="rounded-xl border border-line bg-card p-4 text-[13px] text-bad" role="alert">
              {t("error")} <button type="button" className="underline" onClick={() => res.refetch()}>{t("retry")}</button>
            </p>
          )}
          {empty && (
            <div className="rounded-xl border border-line bg-card p-5 text-[13.5px] text-t2">
              <p>{t("emptyFor", { q: dq })}</p>
              <p className="mt-2">
                <Link href={`/read?mode=ask&q=${encodeURIComponent(dq)}`} className="text-word underline">{t("askInstead")}</Link>
              </p>
              <p className="mt-1">
                <Link href={`/ask?q=${encodeURIComponent(dq)}`} className="text-word underline">{t("askInstead2")}</Link>
              </p>
            </div>
          )}
          {detected?.kind === "surah" ? (
            <>
              {surahCard}
              {bestCard}
            </>
          ) : (
            <>
              {bestCard}
              {surahCard}
            </>
          )}
          {order.map((k) => (
            <Fragment key={k}>{sections[k]}</Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

function More({ paged }: { paged: { rows: unknown[]; total: number; loading: boolean; more: (() => void) | null } }) {
  const t = useTranslations("search");
  const locale = useLocale();
  if (!paged.more && !paged.loading) return null;
  return (
    <button type="button" className="btn mt-2 self-start" onClick={paged.more ?? undefined} disabled={paged.loading}>
      {paged.loading ? t("loadingMore") : t("showMore", { shown: formatNumber(paged.rows.length, locale), total: formatNumber(paged.total, locale) })}
    </button>
  );
}

function ResultGroup({ title, n, link, children }: { title: string; n: number; link?: { href: string; label: string }; children: React.ReactNode }) {
  const locale = useLocale();
  return (
    <section className="result-group">
      <div className="flex items-center gap-2">
        <h2 className="text-[13px] font-medium text-t1">{title}</h2>
        <span className="mono text-[11px] text-t3">{formatNumber(n, locale)}</span>
        <span className="h-px flex-1 bg-line" />
        {link && <Link href={link.href} className="text-[11.5px] text-t3 hover:text-t1">{link.label}</Link>}
      </div>
      {children}
    </section>
  );
}
