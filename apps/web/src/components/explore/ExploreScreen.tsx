"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { useAccount } from "@/lib/account/store";
import { getClasses } from "@/lib/classroom";
import { useIsClient } from "@/lib/client";
import { colourVar, fetchCoverage, type PathIndex, type PathLesson, type SetCard, type SetDetail, type SetItem } from "@/lib/collections";
import type { WordOfTheDay } from "@/lib/daily";
import { cnt, formatNumber, toArabicDigits, verseRef } from "@/lib/format";
import { encodeSeed } from "@/lib/graph/seedCodec";
import { getJSON } from "@/lib/reader/api";
import { type ReaderSet, usePersonal, type WordState } from "@/lib/reader/store";
import { classSet, classSets, colourOf, dropClassSet, evaluateSet, type EvaluatedSet, type SetRule } from "@/lib/sets";
import { useStar } from "@/lib/store/saved";
import { useTranslitOn } from "@/lib/useTranslit";
import { MyRoots } from "./MyRoots";
import { SetBuilder } from "./SetBuilder";
import { MadeSetCard, useRuleSummary } from "./SetSummary";
import { StudyDeck } from "./StudyDeck";

const pct = (x: number, locale: string) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en", { style: "percent", maximumFractionDigits: 1 }).format(x);
const met = (s: WordState | undefined) => s === "learning" || s === "known";

/**
 * Explore (06 §6.2, inventory COL-01…54 with the Quran notes COL-Q01…Q07): the word of the day with its root,
 * its root's statement in Ibn Fāris's words and its first verse; progress as words met and how much of the
 * Quran they cover — no streak, no loss (COL-13); the curated sets, each opening as a guided walk with Open
 * and Keep per word, the roots it touches, the set as a map, and a study deck.
 */
export function ExploreScreen({
  sets,
  word,
  wotdLabel,
  setId,
  initialSet,
  path,
  lessonN,
  initialLesson,
  mineId = null,
  classSetId = null,
}: {
  sets: SetCard[];
  word: WordOfTheDay | null;
  wotdLabel: string;
  setId: string | null;
  initialSet: SetDetail | null;
  path: PathIndex | null;
  lessonN: number | null;
  initialLesson: PathLesson | null;
  /** a set the reader made (B29), opened from their list */
  mineId?: string | null;
  /** a set a teacher made for one of the reader's classes (B29) */
  classSetId?: string | null;
}) {
  const t = useTranslations("explore");
  return (
    <div className="explore-screen">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-semibold">{t("title")}</h1>
        <span className="flex-1" />
        <Link href="/read?mode=ask" className="btn">{t("askAction")}</Link>
      </div>
      {mineId ? (
        <MySetView id={mineId} />
      ) : classSetId ? (
        <ClassSetView id={classSetId} />
      ) : lessonN ? (
        <LessonView n={lessonN} initial={initialLesson} />
      ) : setId ? (
        <SetView id={setId} initial={initialSet} />
      ) : (
        <>
          <div className="explore-top">
            <WordOfTheDayCard w={word} label={wotdLabel} />
            <ProgressCard />
          </div>
          <section className="flex flex-col gap-3" aria-labelledby="explore-sets">
            <div>
              <h2 id="explore-sets" className="text-[15px] font-semibold">{t("sets")}</h2>
              <p className="text-[12.5px] text-t3">{t("setsSub")}</p>
            </div>
            <ul className="set-grid">
              {sets.map((s) => (
                <li key={s.id}>
                  <SetCardView s={s} />
                </li>
              ))}
            </ul>
          </section>
          <MyRoots />
          <MySets />
          <ClassSets />
          {path && <PathSection path={path} />}
        </>
      )}
    </div>
  );
}

function WordOfTheDayCard({ w, label }: { w: WordOfTheDay | null; label: string }) {
  const t = useTranslations("explore");
  const locale = useLocale();
  const translit = useTranslitOn();
  if (!w) return <div className="wotd-card is-missing" role="alert">{t("wotdMissing")}</div>;
  const at = w.attestation;
  return (
    <article className="wotd-card" aria-labelledby="wotd-word">
      <p className="wotd-label">
        <span>{t("wotd")}</span> • <span>{label}</span>
      </p>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <Link id="wotd-word" href={`/read?mode=ask&q=${encodeURIComponent(w.lemma.ar.full)}`} className="wotd-word" lang="ar" dir="rtl">
          {w.lemma.ar.full}
        </Link>
        {(translit || locale !== "ar") && (
          <span className="wotd-sub" dir="ltr" lang="en">
            {[translit ? w.lemma.ar.translit : null, locale !== "ar" ? w.lemma.gloss_en : null].filter(Boolean).join(" — ")}
          </span>
        )}
      </div>
      {/* the word's own meaning at its first place, before the root's (research 28 Q07) */}
      {locale === "ar" && w.lemma.meaning_ar && (
        <p className="text-[17px] leading-relaxed text-t1" lang="ar" dir="rtl">
          {w.lemma.meaning_ar} <span className="text-[11.5px] text-t3">— {t("meaningCredit")}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Link href={`/roots/${encodeURIComponent(w.root.key)}`} className="wotd-pill">
          {t("wotdRoot", { root: w.root.ar_spaced })}
        </Link>
        {w.pattern && (
          <span className="wotd-pill">{t("wotdPattern", { pattern: w.pattern.ar.full })}</span>
        )}
        <span className="wotd-pill">{t("inQuran", cnt(w.lemma.occurrences, locale))}</span>
      </div>
      {w.gist && (
        <blockquote className="wotd-gist" lang="ar" dir="rtl">
          «{w.gist.text_ar}»
          <cite className="not-italic">
            {" "}— {t("wotdGistBy", locale === "ar" ? { author: w.gist.work.author_ar, title: w.gist.work.title_ar } : { author: w.gist.work.author_en, title: w.gist.work.title_en })}
            {w.gist.page_ref ? ` ${locale === "ar" ? toArabicDigits(w.gist.page_ref) : w.gist.page_ref}` : ""}
          </cite>
        </blockquote>
      )}
      <figure className="wotd-verse">
        <figcaption className="text-[11.5px] opacity-80">{t("wotdFirst")}</figcaption>
        <p className="quran text-[20px] leading-[2]" lang="ar" dir="rtl">
          {at.tokens.map((tok, i) => (
            <span key={i}>
              {i + 1 >= at.token_from && i + 1 <= at.token_to ? <mark className="wotd-mark">{tok}</mark> : tok}{" "}
            </span>
          ))}
        </p>
        {locale !== "ar" && at.translation && (
          <p className="text-[13px] leading-relaxed opacity-90" lang="en">
            {at.translation.text}
            {at.translation_work && <span className="opacity-80"> — {at.translation_work.title_en}</span>}
          </p>
        )}
        <Link href={`/quran/${at.surah.number}/${at.ayah}`} className="text-[12px] underline-offset-2 hover:underline">
          {locale === "ar" ? `${at.surah.name_ar}: ${formatNumber(at.ayah, locale)}` : `${at.surah.name_translit} ${at.verse_key}`}
        </Link>
      </figure>
      <p className="text-[11.5px] opacity-75">{t("wotdNote")}</p>
    </article>
  );
}

function ProgressCard() {
  const t = useTranslations("explore");
  const locale = useLocale();
  const client = useIsClient();
  const states = usePersonal((s) => s.wordStates);
  const slugs = client ? Object.keys(states).filter((k) => met(states[k])).sort() : [];
  const known = slugs.filter((s) => states[s] === "known").length;
  // how far the reader's words reach (COL-Q04): sent in a POST body, never kept
  const cov = useQuery({ queryKey: ["coverage", slugs.join(",")], queryFn: () => fetchCoverage(slugs), enabled: slugs.length > 0, staleTime: Infinity });
  return (
    <section className="progress-card" aria-labelledby="explore-progress">
      <p id="explore-progress" className="label-caps">{t("progress")}</p>
      <p className="text-[28px] font-semibold leading-tight">{t("met", cnt(slugs.length, locale))}</p>
      {slugs.length > 0 && <p className="text-[12.5px] text-t2">{t("metSplit", { known: formatNumber(known, locale), learning: formatNumber(slugs.length - known, locale) })}</p>}
      {/* nothing met yet: how words come to be counted here, and the door to it (audit 27 F26: a large empty card) */}
      {client && slugs.length === 0 && (
        <>
          <p className="text-[13px] leading-relaxed text-t2">{t("metNoneLead")}</p>
          <Link href="/read" className="btn self-start">
            {t("metNoneGo")}
          </Link>
        </>
      )}
      {/* the roots and the share of the Quran only once known: never a ٠ that is really "loading" (COL-11) */}
      {slugs.length > 0 && cov.isPending && <span className="block h-[34px] w-2/3 animate-pulse rounded-md bg-card-2" aria-hidden="true" />}
      {cov.data && cov.data.roots > 0 && (
        <p className="text-[12.5px] text-t2">
          {t("metRoots", cnt(cov.data.roots, locale))}
          {cov.data.coverage > 0 && <> • {t("coverage", { pct: pct(cov.data.coverage, locale) })}</>}
        </p>
      )}
      {cov.isError && (
        <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-t2" role="alert">
          {t("coverageFailed")}
          <button type="button" className="btn" onClick={() => void cov.refetch()}>{t("coverageRetry")}</button>
        </p>
      )}
      <p className="mt-auto text-[11.5px] text-t3">{t("noStreaks")}</p>
    </section>
  );
}

function SetCardView({ s }: { s: SetCard }) {
  const t = useTranslations("explore");
  const locale = useLocale();
  const client = useIsClient();
  const states = usePersonal((x) => x.wordStates);
  const k = client ? s.slugs.filter((slug) => met(states[slug])).length : 0;
  const status = k === 0 ? t("statusNew") : k === s.item_count ? t("statusDone") : t("statusPart", { k: formatNumber(k, locale), n: formatNumber(s.item_count, locale) });
  return (
    // a set opens on its own URL, pushed, so Back returns to the list (COL-18 fixed, COL-45)
    <Link href={`/explore?set=${s.id}`} className="set-card" style={{ borderTopColor: colourVar(s.colour) }}>
      <span className="text-[15px] font-semibold">{locale === "ar" ? s.title_ar : s.title_en}</span>
      <span className="text-[12px] text-t3">{t("setMeta", { words: t("words", cnt(s.item_count, locale)), roots: t("roots", cnt(s.root_count, locale)) })}</span>
      <span className="ar-classical text-[17px] text-t2" lang="ar" dir="rtl">{s.sample.join(" • ")}</span>
      <span className={"text-[11.5px] " + (k === 0 ? "text-t3" : k === s.item_count ? "text-good" : "text-amber")}>{status}</span>
    </Link>
  );
}

/** The path (B5): the roots in lessons of ten, in order of how much of the Quran each family makes up, with how much
 * more of the text each lesson lets the reader recognise and how many of its words they have met. */
function PathSection({ path }: { path: PathIndex }) {
  const t = useTranslations("explore");
  const locale = useLocale();
  const client = useIsClient();
  // how many of a lesson's roots the reader has looked up already (kept since the first lookup, NTB-45)
  const rootsMet = usePersonal((x) => x.rootsMet);
  const [shown, setShown] = useState(8);
  const last = path.lessons[path.lessons.length - 1];
  return (
    <section className="flex flex-col gap-3" aria-labelledby="explore-path">
      <div>
        <h2 id="explore-path" className="text-[15px] font-semibold">{t("path")}</h2>
        <p className="max-w-[720px] text-[12.5px] leading-relaxed text-t3">
          {t("pathSub", { first: pct(path.lessons[0].cumulative, locale), all: pct(last.cumulative, locale), ...cnt(path.lessons.length, locale) })}
        </p>
      </div>
      <ol className="path-list">
        {path.lessons.slice(0, shown).map((l) => {
          const met = client ? l.roots.filter((r) => rootsMet?.[r.key]).length : 0;
          return (
            <li key={l.n}>
              <Link href={`/explore?path=${l.n}`} className="path-row">
                <span className="path-n mono" aria-hidden="true">{formatNumber(l.n, locale)}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-[13.5px] font-medium">{t("pathLesson", { n: formatNumber(l.n, locale) })}</span>
                  <span className="ar-classical truncate text-[16px] text-root" lang="ar" dir="rtl">{l.roots.map((r) => r.spaced).join(" • ")}</span>
                  {met > 0 && <span className={"text-[11.5px] " + (met === l.roots.length ? "text-good" : "text-amber")}>{t("pathMet", { k: formatNumber(met, locale), ...cnt(l.roots.length, locale) })}</span>}
                </span>
                <span className="path-pct">
                  <span className="text-[13px] font-semibold">+{pct(l.coverage, locale)}</span>
                  <span className="text-[11px] text-t3">{t("pathCumulative", { pct: pct(l.cumulative, locale) })}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {shown < path.lessons.length && (
        <button type="button" className="btn self-start" onClick={() => setShown((n) => n + 12)}>{t("pathMore")}</button>
      )}
      <p className="text-[11.5px] text-t3">{t("pathNote")}</p>
    </section>
  );
}

/** One lesson of the path, shown as a set: its words, the deck, the map, and the way on to the next lesson. */
function LessonView({ n, initial }: { n: number; initial: PathLesson | null }) {
  const t = useTranslations("explore");
  const locale = useLocale();
  const q = useQuery({ queryKey: ["path-lesson", n], queryFn: () => getJSON<PathLesson>(`/path/${n}`), initialData: initial ?? undefined, staleTime: Infinity, retry: false });
  const l = q.data;
  const set: SetDetail | null = l
    ? (() => {
        const title = t("pathLessonTitle", { n: formatNumber(l.n, locale), of: formatNumber(l.of, locale) });
        const intro = l.n === 1 ? t("pathLessonIntroFirst", { coverage: pct(l.coverage, locale) }) : t("pathLessonIntro", { coverage: pct(l.coverage, locale), cumulative: pct(l.cumulative, locale) });
        const why = t("pathWhy");
        return { id: `path-${l.n}`, ordinal: l.n, colour: "root", title_ar: title, title_en: title, intro_ar: intro, intro_en: intro, why_ar: why, why_en: why, item_count: l.items.length, root_count: l.roots.length, occurrences: l.occurrences, coverage: l.coverage, quote: null, source: null, items: l.items, roots: l.roots };
      })()
    : null;
  return (
    <div className="flex flex-col gap-4">
      <SetView id={`path-${n}`} initial={set} loading={q.isLoading} />
      {l && (
        <nav className="flex flex-wrap gap-2" aria-label={t("pathNav")}>
          {l.n > 1 && <Link href={`/explore?path=${l.n - 1}`} className="btn">{t("pathPrev", { n: formatNumber(l.n - 1, locale) })}</Link>}
          {l.n < l.of && <Link href={`/explore?path=${l.n + 1}`} className="btn btn-primary">{t("pathNext", { n: formatNumber(l.n + 1, locale) })}</Link>}
        </nav>
      )}
    </div>
  );
}

function SetView({ id, initial, loading = false, custom }: { id: string; initial: SetDetail | null; loading?: boolean; custom?: { back: string; actions?: ReactNode; missing?: string } }) {
  const t = useTranslations("explore");
  const locale = useLocale();
  const router = useRouter();
  const [deck, setDeck] = useState(false);
  // a lesson of the path or a set someone made: its words come with it, nothing is fetched here
  const lesson = id.startsWith("path-") || !!custom;
  const q = useQuery({ queryKey: ["collection", id], queryFn: () => getJSON<SetDetail>(`/collections/${encodeURIComponent(id)}`), initialData: initial ?? undefined, staleTime: Infinity, retry: false, enabled: !lesson });
  const s = lesson ? initial : q.data;
  if (lesson ? loading : q.isLoading) return <div className="h-60 animate-pulse rounded-xl bg-card-2" role="status" aria-label={t("loading")} />;
  if (q.isLoading) return <div className="h-60 animate-pulse rounded-xl bg-card-2" role="status" aria-label={t("loading")} />;
  if (!s)
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-[14px] text-t2" role="alert">{custom?.missing ?? t("setMissing")}</p>
        <Link href="/explore" className="btn">{t("back")}</Link>
      </div>
    );
  const ar = locale === "ar";
  const intro = (ar ? s.intro_ar : s.intro_en).replace("{coverage}", pct(s.coverage, locale));
  const seed = encodeSeed({ seed: "set", name: ar ? s.title_ar : s.title_en, steps: s.items.map((x) => ({ kind: "word" as const, id: x.slug })) });
  return (
    <div className="set-view">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn" onClick={() => router.push(custom ? custom.back : lesson ? "/explore#explore-path" : "/explore")}>{lesson && !custom ? t("pathBack") : t("back")}</button>
          <h2 className="text-[20px] font-semibold" style={{ color: colourVar(s.colour) }}>{ar ? s.title_ar : s.title_en}</h2>
          <span className="text-[12px] text-t3">{t("words", cnt(s.item_count, locale))}</span>
        </div>
        <p className="max-w-[640px] text-[14px] leading-relaxed text-t2">{intro}</p>
        {s.quote && (
          <figure className="set-quote">
            <figcaption className="label-caps">{t("ruleQuote")}</figcaption>
            <blockquote className="ar-classical text-[17px] leading-[1.9]" lang="ar" dir="rtl">«{s.quote.text_ar}»</blockquote>
            {/* the attribution's dates and edition in the reader's digits (P5.6) — the quoted text itself is verbatim */}
            <cite className="text-[11.5px] not-italic text-t3">{ar ? toArabicDigits(s.quote.attribution_ar ?? "") : s.quote.attribution_en}</cite>
          </figure>
        )}
        {s.source && <p className="text-[12px] text-t3">{t("sourceLine", { work: ar ? s.source.work_ar : s.source.work_en })}</p>}
        <ol className="set-items">
          {s.items.map((x) => (
            <li key={x.slug}>
              <SetItemRow x={x} />
            </li>
          ))}
        </ol>
        {ar && s.items.some((x) => x.meaning_ar) && <p className="text-[11.5px] text-t3">{t("meaningsCredit")}</p>}
      </div>
      <aside className="set-side" aria-label={lesson && !custom ? t("pathWhyTitle") : t("why")}>
        <p className="label-caps">{lesson && !custom ? t("pathWhyTitle") : t("why")}</p>
        <p className="text-[13.5px] leading-relaxed text-t2">{ar ? s.why_ar : s.why_en}</p>
        {s.roots.length > 0 && (
          <>
            <p className="label-caps mt-2">{t("rootsInSet")}</p>
            <ul className="flex flex-wrap gap-1.5">
              {s.roots.map((r) => (
                <li key={r.key}>
                  <Link href={`/concordance?root=${encodeURIComponent(r.key)}`} prefetch={false} className="root-chip" lang="ar">{r.spaced}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-3 flex flex-col gap-2">
          <button type="button" className="btn btn-primary" onClick={() => setDeck(true)}>{t("study")}</button>
          <Link href={`/graph/seed?s=${seed}`} className="btn">{t("asMap")}</Link>
          <Link href="/read?mode=review" className="btn">{t("reviewKept")}</Link>
          {custom?.actions}
        </div>
      </aside>
      {deck && <StudyDeck title={ar ? s.title_ar : s.title_en} items={s.items} onClose={() => setDeck(false)} />}
    </div>
  );
}

/** One word of a set (COL-32…35, 52): its headword, what it is, its root as a chip, its count and first
 * place, Open (the Ask card) and Keep (learning → known → off), saved at once. */
function SetItemRow({ x }: { x: SetItem }) {
  const t = useTranslations("explore");
  const locale = useLocale();
  const client = useIsClient();
  const state = usePersonal((s) => s.wordStates[x.slug]);
  const setState = usePersonal((s) => s.setWordState);
  const [starred, toggleStar] = useStar(x.slug, x.ar.full);
  const translit = useTranslitOn();
  const shown = client ? state : undefined;
  const next: WordState = shown === "learning" ? "known" : shown === "known" ? "new" : "learning";
  // Keep stars the word, as the deck's Keep does, so it reaches the review (COL-38, RDR-360: one list, RDR-520);
  // the third press lets it go, star and all
  const keep = () => {
    setState(x.slug, next);
    if ((next === "new") === starred) toggleStar();
  };
  return (
    <div className="set-item">
      <span className="mono text-[11px] text-t3">{formatNumber(x.ordinal, locale).padStart(2, locale === "ar" ? "٠" : "0")}</span>
      <Link href={`/read?w=${encodeURIComponent(x.slug)}`} className="ar-classical min-w-[110px] text-[28px] leading-tight text-word" lang="ar" dir="rtl">{x.ar.full}</Link>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13.5px] text-t1">{locale === "ar" ? (x.pos.ar ?? "") : (x.gloss_en ?? x.pos.en ?? "")}</span>
        {/* the word's meaning where the set meets it first, from the Tafsir Center (research 28 Q07) */}
        {locale === "ar" && x.meaning_ar && (
          <span className="line-clamp-2 text-[13.5px] leading-relaxed text-t2" lang="ar" dir="rtl" title={x.meaning_ar}>
            {x.meaning_ar}
          </span>
        )}
        <span className="text-[12px] text-t3">
          {translit && (
            <>
              <span dir="ltr" lang="en">{x.ar.translit}</span>
              {" • "}
            </>
          )}
          {x.pattern && (
            <>
              <span className="ar-classical text-[14px]" lang="ar">{x.pattern.ar.full}</span>
              {" • "}
            </>
          )}
          {x.in_surah !== undefined && (
            <>
              <span className="font-medium text-t2">{t("inSurahCount", { n: formatNumber(x.in_surah, locale) })}</span>
              {" • "}
            </>
          )}
          {t("inQuran", cnt(x.occurrences, locale))}
          {x.first && (
            <>
              {" • "}
              <Link href={`/word/${x.first.location}`} prefetch={false} className="underline-offset-2 hover:underline">{t("firstAt", { ref: verseRef(x.first.verse_key, locale) })}</Link>
            </>
          )}
        </span>
      </span>
      {x.root ? (
        <Link href={`/concordance?root=${encodeURIComponent(x.root.key)}`} prefetch={false} className="root-chip" lang="ar">{x.root.spaced}</Link>
      ) : (
        <span className="text-[11.5px] text-t3">{t("noRoot")}</span>
      )}
      <span className="flex gap-1.5">
        <Link href={`/read?mode=ask&q=${encodeURIComponent(x.ar.full)}`} prefetch={false} className="btn">{t("open")}</Link>
        <button
          type="button"
          className={"btn keep-btn" + (shown === "learning" ? " is-learning" : shown === "known" ? " is-known" : "")}
          onClick={keep}
          title={t("keepHint")}
          aria-pressed={shown === "learning" || shown === "known"}
        >
          {shown === "learning" ? t("learning") : shown === "known" ? t("known") : t("keep")}
        </button>
      </span>
    </div>
  );
}

// ─── sets someone made (B29) ─────────────────────────────────────────────────

/** A set someone made, shaped as the curated sets are, so the same view, deck and map serve it. */
function asDetail(id: string, title: string, rule: SetRule, e: EvaluatedSet, intro: string, why: string): SetDetail {
  return { id, ordinal: 0, colour: colourOf(rule), title_ar: title, title_en: title, intro_ar: intro, intro_en: intro, why_ar: why, why_en: why, item_count: e.item_count, root_count: e.root_count, occurrences: e.occurrences, coverage: e.coverage, quote: null, source: null, items: e.items, roots: e.roots };
}

/** The reader's own sets (B29): made by a rule here, kept in this browser and synced with their account. */
function MySets() {
  const t = useTranslations("explore");
  const client = useIsClient();
  const router = useRouter();
  const sets = usePersonal((s) => s.sets);
  const save = usePersonal((s) => s.saveSet);
  const summary = useRuleSummary();
  const [building, setBuilding] = useState(false);
  return (
    <section id="explore-mine" className="flex flex-col gap-3" aria-labelledby="explore-mine-h">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="explore-mine-h" className="text-[15px] font-semibold">{t("mySets")}</h2>
          <p className="max-w-[720px] text-[12.5px] leading-relaxed text-t3">{t("mySetsSub")}</p>
        </div>
        {!building && <button type="button" className="btn" onClick={() => setBuilding(true)}>{t("newSet")}</button>}
      </div>
      {building && (
        <SetBuilder
          onSave={(title, rule) => {
            const id = save({ title, rule });
            setBuilding(false);
            router.push(`/explore?mine=${id}`);
          }}
          onCancel={() => setBuilding(false)}
        />
      )}
      {client && sets.length > 0 && (
        <ul className="set-grid">
          {sets.map((s) => (
            <li key={s.id}>
              <MadeSetCard href={`/explore?mine=${s.id}`} title={s.title} line={summary(s.rule)} rule={s.rule} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The sets the reader's teachers made for their classes (B29), shown to a member signed in. */
function ClassSets() {
  const t = useTranslations("explore");
  const session = useAccount((s) => s.session);
  const summary = useRuleSummary();
  const classes = useQuery({ queryKey: ["classes", session], queryFn: getClasses, enabled: !!session, staleTime: 60_000, retry: false });
  const mine = [...(classes.data?.learning ?? []), ...(classes.data?.teaching ?? [])];
  const lists = useQueries({ queries: mine.map((c) => ({ queryKey: ["class-sets", c.id], queryFn: () => classSets(c.id), staleTime: 60_000, retry: false })) });
  const all = mine.flatMap((c, i) => (lists[i]?.data?.data ?? []).map((s) => ({ s, c })));
  if (!all.length) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="explore-class-sets">
      <div>
        <h2 id="explore-class-sets" className="text-[15px] font-semibold">{t("classSets")}</h2>
        <p className="text-[12.5px] text-t3">{t("classSetsSub")}</p>
      </div>
      <ul className="set-grid">
        {all.map(({ s, c }) => (
          <li key={s.id}>
            <MadeSetCard href={`/explore?cset=${s.id}`} title={s.title} line={summary(s.rule)} rule={s.rule} from={t("fromClass", { name: c.name })} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One of the reader's own sets: its words read from the data now, editable and removable here. */
function MySetView({ id }: { id: string }) {
  const t = useTranslations("explore");
  const client = useIsClient();
  const router = useRouter();
  const mine = usePersonal((s) => s.sets.find((x) => x.id === id)) as ReaderSet | undefined;
  const save = usePersonal((s) => s.saveSet);
  const remove = usePersonal((s) => s.removeSet);
  const summary = useRuleSummary();
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const q = useQuery({ queryKey: ["set-eval", mine?.rule], queryFn: () => evaluateSet(mine!.rule), enabled: !!mine, retry: false, staleTime: 60_000 });
  if (!client) return <div className="h-60 animate-pulse rounded-xl bg-card-2" role="status" aria-label={t("loading")} />;
  if (editing && mine)
    return (
      <SetBuilder
        initial={mine}
        onSave={(title, rule) => {
          save({ id, title, rule });
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  const detail = mine && q.data ? asDetail(`mine-${id}`, mine.title, mine.rule, q.data, summary(mine.rule), t("myWhy")) : null;
  return (
    <SetView
      id={`mine-${id}`}
      initial={detail}
      loading={!!mine && q.isLoading}
      custom={{
        back: "/explore#explore-mine",
        missing: t("setGone"),
        actions: (
          <span className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => setEditing(true)}>{t("editSet")}</button>
            {sure ? (
              <button type="button" className="btn btn-danger" onClick={() => { remove(id); router.push("/explore#explore-mine"); }}>{t("deleteSetSure")}</button>
            ) : (
              <button type="button" className="btn" onClick={() => setSure(true)}>{t("deleteSet")}</button>
            )}
          </span>
        ),
      }}
    />
  );
}

/** A set made for one of the reader's classes: read with their session, removable by the class's instructor. */
function ClassSetView({ id }: { id: string }) {
  const t = useTranslations("explore");
  const router = useRouter();
  const session = useAccount((s) => s.session);
  const client = useIsClient();
  const summary = useRuleSummary();
  const [sure, setSure] = useState(false);
  const q = useQuery({ queryKey: ["class-set", id, session], queryFn: () => classSet(id), enabled: !!session, retry: false });
  if (!client || (session && q.isLoading)) return <div className="h-60 animate-pulse rounded-xl bg-card-2" role="status" aria-label={t("loading")} />;
  const s = q.data;
  const detail = s ? asDetail(`class-${id}`, s.title, s.rule, s, summary(s.rule), t("classWhy", { name: s.class.name })) : null;
  return (
    <SetView
      id={`class-${id}`}
      initial={detail}
      custom={{
        back: s ? `/classroom/${s.class.id}` : "/explore",
        missing: t("setGone"),
        actions:
          s?.role === "instructor" ? (
            sure ? (
              <button type="button" className="btn btn-danger" onClick={async () => { await dropClassSet(id); router.push(`/classroom/${s.class.id}`); }}>{t("deleteSetSure")}</button>
            ) : (
              <button type="button" className="btn" onClick={() => setSure(true)}>{t("deleteSet")}</button>
            )
          ) : null,
      }}
    />
  );
}
