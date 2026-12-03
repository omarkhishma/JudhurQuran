"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { cnt, formatNumber, verseRef } from "@/lib/format";
import { getJSON } from "@/lib/reader/api";
import type { Contrast, FieldRow, RelationSource, WordPayload, WordRelations, WujuhEntry } from "@/lib/reader/types";
import { Fold } from "../VerseKnowledge";
import { showHemistichs } from "@/lib/openiti";
import { ReviewMark, ReviewStatus } from "../BoardMark";
import { CreditLine } from "../CreditLine";
import { normalize } from "@/lib/arabic/normalize";

export function useWordRelations(slug: string, at: string | null) {
  return useQuery({
    queryKey: ["word-relations", slug, at],
    queryFn: () => getJSON<WordRelations>(`/words/${encodeURIComponent(slug)}/relations${at ? `?at=${at}` : ""}`),
    staleTime: Infinity,
  });
}

function pageRef(vol: number | null, page: number | null, locale: string): string {
  if (!page) return "";
  return locale === "ar" ? `ج${formatNumber(vol ?? 1, locale)} ص${formatNumber(page, locale)}` : `vol. ${vol ?? 1}, p. ${page}`;
}

function SourceLine({ s, vol, page }: { s: RelationSource | undefined; vol: number | null; page: number | null }) {
  const locale = useLocale();
  if (!s) return null;
  const died = s.death_hijri ? (locale === "ar" ? ` (ت ${formatNumber(s.death_hijri, locale)}هـ)` : ` (d. ${s.death_ce ?? ""})`) : "";
  return (
    <p className="text-[11px] text-t3">
      {locale === "ar" ? `${s.author_ar.split("،")[0]}${died}، ${s.title_ar}` : `${s.author_en}${died}, ${s.title_en}`}
      {page ? ` • ${pageRef(vol, page, locale)}` : ""}
    </p>
  );
}

function VerseChips({ verses, here }: { verses: string[]; here: string | null }) {
  const locale = useLocale();
  return (
    <span className="flex flex-wrap gap-1">
      {verses.map((k) => {
        const [s, a] = k.split(":");
        return (
          <Link key={k} href={`/quran/${s}/${a}`} className={"verse-chip" + (k === here ? " is-here" : "")} dir="ltr">
            {verseRef(k, locale)}
          </Link>
        );
      })}
    </span>
  );
}

function Entry({ e, src, here }: { e: WujuhEntry; src: RelationSource | undefined; here: string | null }) {
  const t = useTranslations("rd");
  const locale = useLocale();
  const [open, setOpen] = useState(e.senses.some((s) => s.cites_here) || e.scope !== "other-lemma");
  return (
    <div className="wujuh-entry">
      <button type="button" className="wujuh-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="ar-classical text-[16px] text-t1" lang="ar">{e.heading_ar.replace(/^\(|\)$/g, "")}</span>
        <span className="text-[11.5px] text-t3">{t("nSenses", cnt(e.senses.length, locale))}</span>
        <span className="flex-1" />
        <span className="layer-chev" aria-hidden="true">▾</span>
      </button>
      {open && (
        <>
          <SourceLine s={src} vol={e.page_vol} page={e.page} />
          <ol className="flex flex-col gap-2">
            {e.senses.map((s) => (
              <li key={s.id} className={"wujuh-sense" + (s.cites_here ? " is-here" : "")}>
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="mono text-[11px] text-t3">{formatNumber(s.sense_index, locale)}</span>
                  {s.sense_label_ar && <strong className="ar-classical text-[16px] font-bold text-t1" lang="ar">{s.sense_label_ar}</strong>}
                  {s.cites_here && <span className="tag-pill is-here">{t("citesHere")}</span>}
                </p>
                <Fold text={showHemistichs(s.text_ar)} lines={3} className="ar-classical text-[14.5px] leading-[1.95] text-t2" />
                {s.verses.length > 0 && <VerseChips verses={s.verses} here={here} />}
                <ReviewMark review={s.review} />
              </li>
            ))}
          </ol>
          {e.match_confidence && e.match_confidence !== "high" && <p className="text-[11px] text-amber">{t("matchedApprox")}</p>}
        </>
      )}
    </div>
  );
}

function ContrastList({ items, sources, title, lead }: { items: Contrast[]; sources: Record<string, RelationSource>; title: string; lead: string }) {
  const t = useTranslations("rd");
  const locale = useLocale();
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 4);
  return (
    <div className="flex flex-col gap-2">
      <p className="label-caps">{title}</p>
      {lead && <p className="text-[11.5px] text-t3">{lead}</p>}
      {shown.map((c) => (
        <div key={c.id} className="wujuh-sense">
          <p className="ar-classical text-[15px] font-bold text-t1" lang="ar">{c.heading_ar ?? `${c.headword_ar}${c.target_ar ? ` / ${c.target_ar}` : ""}`}</p>
          <Fold text={showHemistichs(c.text_ar)} lines={3} className="ar-classical text-[14.5px] leading-[1.95] text-t2" />
          <SourceLine s={sources[c.source_id]} vol={c.page_vol} page={c.page} />
          <ReviewMark review={c.review} />
        </div>
      ))}
      {items.length > 4 && (
        <button type="button" className="self-start text-[11.5px] text-t3 hover:text-t1" onClick={() => setAll(!all)}>
          {all ? t("showLess") : t("allN", { n: formatNumber(items.length, locale) })}
        </button>
      )}
    </div>
  );
}

/** The fields whose chapters name a word of this root (P8.4c): the field as the book titles it, where it sits in the
 * book, and the sentence that names the word — al-Thaʿālibī's «… فهو X» — verbatim. */
function FieldList({ items, sources }: { items: FieldRow[]; sources: Record<string, RelationSource> }) {
  const t = useTranslations("rd");
  const locale = useLocale();
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 4);
  return (
    <div className="flex flex-col gap-2">
      <p className="label-caps">{t("secFields")}</p>
      <p className="text-[11.5px] text-t3">{t("fieldsLead")}</p>
      {shown.map((f) => (
        <div key={f.id} className="wujuh-sense">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <strong className="ar-classical text-[15px] font-bold text-t1" lang="ar">{f.sense_label_ar}</strong>
            <span className="ar-classical text-[14px] text-t2" lang="ar">«{f.headword_ar}»</span>
          </p>
          {f.section_ar && <p className="text-[11px] text-t3" lang="ar">{f.section_ar}</p>}
          {/* a page break inside the sentence is the print's, not the author's */}
          <Fold text={f.text_ar.replace(/\s*\n\s*/g, " ")} lines={3} className="ar-classical text-[14.5px] leading-[1.95] text-t2" />
          <SourceLine s={sources[f.source_id]} vol={f.page_vol} page={f.page} />
          <ReviewMark review={f.review} />
        </div>
      ))}
      {items.length > 4 && (
        <button type="button" className="self-start text-[11.5px] text-t3 hover:text-t1" onClick={() => setAll(!all)}>
          {all ? t("showLess") : t("allN", { n: formatNumber(items.length, locale) })}
        </button>
      )}
    </div>
  );
}

/**
 * The classical wujūh literature (P3.1): how many senses a Quranic word carries and which verses
 * illustrate each — Ibn al-Jawzī's Nuzhat al-aʿyun and al-Dāmaghānī's Qāmūs, verbatim, with page
 * references; the sense whose verses include this occurrence is marked. Then al-ʿAskarī's furūq and
 * Ibn al-Anbārī's aḍdād for the root. Extracted, not yet reviewed (L3).
 */
export function WujuhBlock({ w }: { w: WordPayload }) {
  const t = useTranslations("rd");
  const locale = useLocale();
  const at = w.occurrence?.location ?? null;
  const here = at ? at.split(":").slice(0, 2).join(":") : null;
  const q = useWordRelations(w.slug, at);
  if (!q.data) return null;
  const r = q.data;
  // What is about this word leads; chapters tied to the root only, and furūq and aḍdād that name another word of it,
  // wait in one closed group, said to be about the root's other words — قيّوم opened «باب إقامة الصلاة» and «الفرق
  // بين المستقيم والصحيح» as if about itself (research 28 Q10). A root chapter citing this very verse stays in view.
  const main = r.wujuh.filter((e) => e.scope === "lemma" || (e.scope === "root" && e.senses.some((s) => s.cites_here)));
  const other = r.wujuh.filter((e) => !main.includes(e));
  const bare = (x: string) => normalize(x).replace(/^ال(?=..)/, "");
  const self = bare(w.ar.bare);
  const names = (c: Contrast) => [c.headword_ar, c.target_ar].some((x) => x && bare(x) === self);
  const furuq = r.furuq.filter(names);
  const addad = r.addad.filter(names);
  const kin = [...r.furuq, ...r.addad].filter((c) => !names(c));
  const fields = r.fields ?? [];
  if (!r.wujuh.length && !r.furuq.length && !r.addad.length && !fields.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {main.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="label-caps">{t("secWujuh")}</p>
          <p className="text-[11.5px] text-t3">{t("wujuhLead")}</p>
          {main.map((e) => (
            <Entry key={e.id} e={e} src={r.sources[e.source_id]} here={here} />
          ))}
        </div>
      )}
      <ContrastList items={furuq} sources={r.sources} title={t("secFuruq")} lead={t("furuqLead")} />
      <ContrastList items={addad} sources={r.sources} title={t("secAddad")} lead={t("addadLead")} />
      {(other.length > 0 || kin.length > 0) && (
        <details className="flex flex-col gap-2" data-testid="root-kin">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[12.5px] text-t2">{t("rootKin", { n: formatNumber(other.length + kin.length, locale) })}</summary>
          <p className="mt-1 text-[11.5px] text-t3">{t("rootKinLead")}</p>
          {other.map((e) => (
            <Entry key={e.id} e={e} src={r.sources[e.source_id]} here={here} />
          ))}
          <ContrastList items={kin.filter((c) => r.furuq.includes(c))} sources={r.sources} title={t("secFuruq")} lead="" />
          <ContrastList items={kin.filter((c) => r.addad.includes(c))} sources={r.sources} title={t("secAddad")} lead="" />
        </details>
      )}
      <FieldList items={fields} sources={r.sources} />
      <ReviewStatus items={[...r.wujuh.flatMap((e) => e.senses), ...r.furuq, ...r.addad, ...fields]} none={t("extractedNote")} />
      <ul className="flex flex-col gap-0.5">
        {[...new Set([...r.wujuh, ...r.furuq, ...r.addad, ...fields].map((x) => x.source_id))].map((id) => r.sources[id] && <CreditLine key={id} s={r.sources[id]} />)}
      </ul>
    </div>
  );
}
