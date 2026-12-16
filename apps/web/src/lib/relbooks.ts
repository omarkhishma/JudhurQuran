/** The books of wujūh, furūq, aḍdād and fields read as books (P11.1f): the API's shapes and their addresses. */

export type RelBookKind = "wujuh" | "furuq" | "addad" | "fields";

export type RelBook = {
  id: string;
  kind: RelBookKind;
  sort_order: number;
  title_ar: string;
  title_en: string;
  author_ar: string;
  author_en: string;
  death_hijri: number | null;
  death_ce: number | null;
  edition_ar: string | null;
  edition_en: string | null;
  source_url: string;
  licence: string;
  licence_url: string;
  redistributable: string;
  attribution_ar: string;
  attribution_en: string;
  shown_extracted: boolean;
  sections?: number;
  sections_with_text?: number;
};

export type RelSectionRow = {
  id: string;
  source_id: string;
  seq: number;
  printed_number: string | null;
  heading_ar: string;
  headword_ar: string;
  section_ar: string | null;
  root_key: string | null;
  match_method: string | null;
  match_confidence: string | null;
  page_vol: number | null;
  page: number | null;
  length: number;
};

export type RelSection = RelSectionRow & {
  body_ar: string | null;
  intro_ar: string | null;
  locator: string | null;
  verses: string[];
  prev: { seq: number; heading_ar: string } | null;
  next: { seq: number; heading_ar: string } | null;
  book: RelBook;
};

/** A section that concerns a root: the book's own section on a word of it, or one that names a word of it. */
export type RootBookSection = RelSectionRow & { body_ar: string; why: "own" | "names"; named: string[] | null; hit: string | null };
export type RootBookSections = { root: string; data: { book: RelBook; total: number; sections: RootBookSection[] }[] };

export const relBooksHref = "/dictionary/books";
export const relBookHref = (id: string) => `/dictionary/books/${id}`;
export const relSectionHref = (id: string, seq: number) => `/dictionary/books/${id}/${seq}`;

/** A section's page in its printed edition, «١/٨٨» in Arabic. */
export function pageOf(s: { page_vol: number | null; page: number | null }): string | null {
  if (s.page == null) return null;
  return s.page_vol ? `${s.page_vol}/${s.page}` : String(s.page);
}
