"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Fragment, useRef, useState } from "react";
import { Segmented } from "@/components/ui/Segmented";
import { cnt, verseRef } from "@/lib/format";
import { getJSON } from "@/lib/reader/api";
import { findWord } from "@/lib/reader/findWord";
import { versePlace } from "@/lib/reader/versePlace";
import { usePrefs, useReader } from "@/lib/reader/store";
import type { Commentary, CommentaryPassage, Work } from "@/lib/types";

export function useCommentary(verseKey: string | null, works: string[], initialData?: Commentary) {
  return useQuery({
    queryKey: ["commentary", verseKey, works.join(",")],
    enabled: !!verseKey && works.length > 0,
    queryFn: () => getJSON<Commentary>(`/verses/${verseKey}/commentary?works=${encodeURIComponent(works.join(","))}`),
    initialData,
  });
}

const MAX_COMPARE = 3;

/**
 * The verse's tafsir (P2.5a, P2.10): one work at a time, or up to three side by side (columns when the
 * panel is wide enough, stacked when it is not); the chosen translation below; every work credited. The word the
 * reader opened in this verse is marked where each work names it (B3), and a work that never names it says so.
 * A work keyed by citation (al-Saʿdī's rules, D-TAF1) says so, and shows every rule that cites the verse under its own
 * title, the place it cites the verse marked and one tap away.
 */
export function TafsirSection({ verseKey }: { verseKey: string }) {
  const t = useTranslations("panel");
  const tr = useTranslations("rd");
  const locale = useLocale();
  const tafsirs = usePrefs((s) => s.tafsirs);
  const translation = usePrefs((s) => s.translation);
  const [mode, setMode] = useState<"one" | "compare">("one");
  const [active, setActive] = useState<string>(tafsirs[0] ?? "muyassar");
  const [picked, setPicked] = useState<string[]>(tafsirs.slice(0, 2));
  const works = useQuery({ queryKey: ["works"], queryFn: async () => (await getJSON<{ data: Work[] }>("/works")).data, staleTime: Infinity });
  const shown = mode === "one" ? [active] : picked;
  const { data, isLoading, isError } = useCommentary(verseKey, [...shown, translation]);
  const trans = data?.data.find((d) => d.work.id === translation);
  const tafsirWorks = (works.data ?? []).filter((w) => w.kind === "tafsir");
  // the word the reader opened last, when it stands in this verse: its everyday spelling is what the tafsirs write
  const focusAt = useReader((s) => {
    const last = s.history[s.cursor]?.at;
    return last && last.startsWith(`${verseKey}:`) ? last : null;
  });
  const focus = useQuery({ queryKey: ["word-at", focusAt], enabled: !!focusAt, staleTime: Infinity, queryFn: () => getJSON<{ text_imlaei: string; text_uthmani: string }>(`/words/${focusAt}`) });
  const [marking, setMarking] = useState(true);
  const word = marking ? (focus.data?.text_imlaei ?? null) : null;

  function pick(id: string) {
    if (mode === "one") return setActive(id);
    // at most three columns, the oldest dropped first (as in the dictionaries' side by side)
    setPicked((p) => (p.includes(id) ? (p.length > 1 ? p.filter((x) => x !== id) : p) : [...p, id].slice(-MAX_COMPARE)));
  }

  return (
    <>
      <section className="passage-tools flex flex-col gap-2 border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="label-caps flex-1">{t("chooseTafsir")}</p>
          <Segmented
            label={tr("tafsirView")}
            value={mode}
            onChange={setMode}
            options={[
              { value: "one", label: tr("tafsirOne") },
              { value: "compare", label: tr("tafsirCompare") },
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("chooseTafsir")}>
          {tafsirWorks.map((w) => {
            const on = shown.includes(w.id);
            return (
              <button
                key={w.id}
                type="button"
                aria-pressed={on}
                className={"chip " + (on ? "is-on" : "")}
                title={locale === "ar" ? w.title_ar : w.title_en}
                onClick={() => pick(w.id)}
              >
                {locale === "ar" ? (
                  <span className="ar-classical text-[14px]" lang="ar">
                    {w.short_ar ?? w.title_ar}
                  </span>
                ) : (
                  <span>{w.short_en ?? w.title_en}</span>
                )}
              </button>
            );
          })}
        </div>
        {mode === "compare" && <p className="text-[11px] text-t3">{tr("tafsirCompareNote")}</p>}
        {focus.data && (
          <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-t2">
            <span>
              {t.rich(marking ? "tafsirMarked" : "tafsirUnmarked", {
                word: () => (
                  <span className="ar-classical text-[15px] text-t1" lang="ar">
                    {focus.data.text_uthmani}
                  </span>
                ),
              })}
            </span>
            <button type="button" className="btn min-h-[36px] px-2.5 text-[12px]" aria-pressed={marking} onClick={() => setMarking((m) => !m)}>
              {t(marking ? "tafsirUnmark" : "tafsirMark")}
            </button>
          </p>
        )}
      </section>
      <section className={"tafsir-cols px-4 py-4" + (mode === "compare" ? " is-compare" : "")} aria-busy={isLoading}>
        {isLoading && <p className="text-t3">…</p>}
        {isError && <p className="text-[12.5px] text-bad" role="alert">{t("loadFailed")}</p>}
        {shown.map((id) => {
          const c = data?.data.find((d) => d.work.id === id);
          if (!c) return null;
          const passages = c.passages ?? (c.passage ? [c.passage] : []);
          const cited = c.work.keyed_by === "citation";
          const scope = locale === "ar" ? c.work.scope_ar : c.work.scope_en;
          return (
            <article key={id} className="flex min-w-0 flex-col gap-2" data-work={id}>
              {mode === "compare" && (
                <p className="ar-classical text-[15px] font-bold" lang="ar">
                  {c.work.title_ar}
                </p>
              )}
              {scope && <p className="tafsir-scope">{scope}</p>}
              {passages.length === 0 && <p className="text-t3">{t(cited ? "noCitation" : "noPassage")}</p>}
              {cited && passages.length > 1 && <p className="text-[12.5px] text-t2">{t("citedInRules", cnt(passages.length, locale))}</p>}
              {passages.map((p, i) =>
                cited ? (
                  <CitedRule key={i} passage={p} word={word} open={i === 0} />
                ) : (
                  <Fragment key={i}>
                    {p.verse_from !== p.verse_to && (
                      <p className="text-[12px] text-t3">{t("passageRange", { from: verseRef(p.verse_from, locale), to: verseRef(p.verse_to, locale) })}</p>
                    )}
                    <PassageText passage={p} verseKey={verseKey} word={word} />
                    {p.footnotes && (
                      <details className="tafsir-notes">
                        <summary className="more-toggle cursor-pointer text-t3">{t("footnotes")}</summary>
                        <p className="ar-classical mt-1 whitespace-pre-line text-[15px] leading-[1.95] text-t2" dir="rtl" lang="ar">
                          {p.footnotes}
                        </p>
                      </details>
                    )}
                  </Fragment>
                ),
              )}
              {word && passages.length > 0 && passages.every((p) => findWord(p.text, word).length === 0) && <p className="text-[12px] text-t3">{t("tafsirNotNamed")}</p>}
              <WorkCredit work={c.work} />
            </article>
          );
        })}
      </section>
      {trans?.passage && (
        <section className="border-t border-line px-4 py-4">
          <p className="label-caps mb-2">{t("translationTab")} — {trans.work.title_en}</p>
          <p className="text-[15px] leading-relaxed text-t1" dir="ltr" lang="en">{trans.passage.text}</p>
          {trans.passage.footnotes && (
            <details className="mt-2 text-[13px] text-t2" dir="ltr" lang="en">
              <summary className="more-toggle cursor-pointer text-t3">{t("footnotes")}</summary>
              <p className="mt-1 whitespace-pre-line">{trans.passage.footnotes}</p>
            </details>
          )}
          <WorkCredit work={trans.work} />
        </section>
      )}
    </>
  );
}

/** A commentary's passage. Where it heads many verses at once and takes this one up at a place of its own (the
 * print's «[٥]» before the verse, B73), the place is marked and one tap away: Ibn ʿĀshūr's al-Fātiḥa is one passage of
 * 211,000 characters, and the reader at 1:5 wants «إِيَّاكَ نَعْبُدُ», not the sūra's introduction. */
function PassageText({ passage, verseKey, word }: { passage: CommentaryPassage; verseKey: string; word: string | null }) {
  const t = useTranslations("panel");
  const body = useRef<HTMLDivElement>(null);
  const many = passage.verse_from !== passage.verse_to;
  // the verse's everyday text, to know the place by the quotation that follows its number
  const verse = useQuery({
    queryKey: ["verse-text", verseKey],
    enabled: many,
    staleTime: Infinity,
    queryFn: () => getJSON<{ text_imlaei: string }>(`/verses/${verseKey}`),
  });
  const place = many && verse.data ? versePlace(passage.text, Number(verseKey.split(":")[1]), verse.data.text_imlaei) : null;
  return (
    <>
      {place && (
        <button
          type="button"
          className="btn tafsir-rule-jump self-start"
          onClick={() => body.current?.querySelector("mark.tafsir-cite")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        >
          {t("toVersePlace")}
        </button>
      )}
      <div ref={body} className="ar-classical whitespace-pre-line text-[17px] leading-[2.05] text-t1" dir="rtl" lang="ar">
        <Marked text={passage.text} word={word} cites={place ? [place] : []} />
      </div>
    </>
  );
}

/** One rule that cites the verse: its own title, folded but for the first; the place it cites the verse marked, with a
 * way straight to it — a rule runs to pages, and the citation may stand at its end. */
function CitedRule({ passage, word, open }: { passage: CommentaryPassage; word: string | null; open: boolean }) {
  const t = useTranslations("panel");
  const body = useRef<HTMLDivElement>(null);
  return (
    <details className="tafsir-rule" open={open}>
      <summary className="tafsir-rule-head">
        <span className="ar-classical" lang="ar">
          {passage.heading}
        </span>
      </summary>
      {(passage.marks?.length ?? 0) > 0 && (
        <button
          type="button"
          className="btn tafsir-rule-jump"
          onClick={() => body.current?.querySelector("mark.tafsir-cite")?.scrollIntoView({ behavior: "smooth", block: "center" })}
        >
          {t("toCitation")}
        </button>
      )}
      <div ref={body} className="ar-classical whitespace-pre-line text-[17px] leading-[2.05] text-t1" dir="rtl" lang="ar">
        <Marked text={passage.text} word={word} cites={passage.marks ?? []} />
      </div>
    </details>
  );
}

function WorkCredit({ work }: { work: Work }) {
  const locale = useLocale();
  const t = useTranslations("panel");
  const edition = locale === "ar" ? work.edition_ar : work.edition_en;
  return (
    <p className="mt-1 border-t border-line pt-2 text-[11.5px] leading-relaxed text-t3">
      {locale === "ar" ? `${work.title_ar} — ${work.author_ar}` : `${work.title_en} — ${work.author_en}`}
      {edition && (
        <>
          {" • "}
          {edition}
        </>
      )}
      {" • "}
      {t("version", { version: work.version })}
      {" • "}
      <a href={work.source_url} target="_blank" rel="noreferrer" className="hover:underline">
        {locale === "ar" ? work.attribution_ar : work.attribution_en}
      </a>
    </p>
  );
}

/** The text with the word marked where it stands, and the places it cites the verse (``cites``: [start, end] offsets)
 * marked around them; the text itself as it is. */
function Marked({ text, word, cites = [] }: { text: string; word: string | null; cites?: number[][] }) {
  if (cites.length) {
    const parts: React.ReactNode[] = [];
    let at = 0;
    [...cites]
      .sort((a, b) => a[0] - b[0])
      .forEach(([from, to], i) => {
        if (from < at) return;
        if (from > at) parts.push(<Marked key={`t${i}`} text={text.slice(at, from)} word={word} />);
        parts.push(
          <mark key={`c${i}`} className="tafsir-cite">
            <Marked text={text.slice(from, to)} word={word} />
          </mark>,
        );
        at = to;
      });
    if (at < text.length) parts.push(<Marked key="end" text={text.slice(at)} word={word} />);
    return <>{parts}</>;
  }
  const ranges = word ? findWord(text, word) : [];
  if (!ranges.length) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([from, to], i) => {
    if (from > at) parts.push(<Fragment key={`t${i}`}>{text.slice(at, from)}</Fragment>);
    parts.push(
      <mark key={`m${i}`} className="tafsir-mark">
        {text.slice(from, to)}
      </mark>,
    );
    at = to;
  });
  if (at < text.length) parts.push(<Fragment key="end">{text.slice(at)}</Fragment>);
  return <>{parts}</>;
}
