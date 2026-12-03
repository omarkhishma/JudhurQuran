"use client";

/**
 * Reader v5 state (design 03 §3.12). Session state lives in one store; preferences and personal data
 * persist locally (local-first, law L6) under jadhr-* keys and will sync to the account in P6.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Seed } from "@/lib/graph/seedCodec";
import { progressByIdentifier } from "@/lib/library/ids";
import type { SetRule } from "@/lib/sets";
import type { LayerId } from "./layers";
import { safeJSONStorage } from "@/lib/store/safeStorage";

export type Mode = "empty" | "word" | "verse" | "index" | "surah";
export type Selection = { slug: string; at: string | null };
export type SectionId = "senses" | "family" | "patterns" | "lexica" | "timeline" | "usage";
export const SECTIONS: SectionId[] = ["senses", "family", "patterns", "lexica", "timeline", "usage"];
export type CiteTarget =
  | { kind: "word"; slug: string; label: string; at?: string | null }
  | { kind: "root"; key: string; label: string }
  | { kind: "verse"; key: string; label: string }
  | {
      kind: "article";
      slug: string;
      label: string;
      dict: { title_ar: string; title_en: string; author_ar: string; author_en: string };
      root: { spaced: string; translit: string };
      page: string | null;
    };
/** What a reader may propose (RDR-567): a sense, a gloss or a morphology tag — never the Quranic text. */
export type SuggestKind = "edit" | "sense" | "error" | "gloss" | "morphology" | "attest" | "entry";
/** A morphology field open to correction: its label's message key and the value shown now. */
export type MorphKey = "gRoot" | "gLemma" | "gPos" | "gForm" | "gAspect" | "gVoice" | "gDerivation" | "gPgn" | "gCase" | "gMood" | "gGroup";
/** A layer the build made by rule that a reader may correct (B58): a hadith's split, a name in its isnād, a dictionary
 * article's root, a book paragraph's printed page. */
export type CorrectionField = "split" | "narrator" | "filing" | "page";
export type SuggestField = { key: MorphKey; value: string };
export type SuggestTarget = { kind: SuggestKind; slug: string; label: string; ordinal?: number; current: string; at?: string; fields?: SuggestField[] };

type ReaderState = {
  mode: Mode;
  ask: boolean;
  // what the address asked the ask box to hold (?mode=ask&q=…), taken before the reader's own address replaces it
  askQ: string;
  review: boolean;
  selection: Selection | null;
  verse: string | null;
  history: Selection[];
  cursor: number;
  sheet: "half" | "full";
  railOverlay: boolean;
  omnibox: boolean;
  cite: CiteTarget | null;
  handoff: Seed | null;
  suggest: SuggestTarget | null;
  trailMap: boolean;
  focusRoot: string | null;
  toast: { text: string; id: number } | null;
  scrollTo: SectionId | null;
  /** a layer of meaning to open and bring into view inside Meanings (P15): the data card's doors */
  meaningLayer: LayerId | null;
  // the Shapes section: which view, and the last pattern chosen (RDR-226, 232) — a door or the omnibox may set them
  shapesView: "root" | "pattern";
  shapesPattern: string | null;
  onbBeat: number; // onboarding beat; session state so it survives the jump to the demo sūra
  /** a first visit that came by a sūra, verse or word address: the tour waits for a later visit, so it hides nothing the reader came for (research 28 Q02) */
  onbDeferred: boolean;

  openWord: (sel: Selection, opts?: { fromHistory?: boolean }) => void;
  openVerse: (key: string) => void;
  setMode: (m: Mode) => void;
  back: () => void;
  forward: () => void;
  setAsk: (on: boolean, q?: string) => void;
  setReview: (on: boolean) => void;
  setSheet: (s: "half" | "full") => void;
  setRailOverlay: (on: boolean) => void;
  setOmnibox: (on: boolean) => void;
  setCite: (t: CiteTarget | null) => void;
  setHandoff: (s: Seed | null) => void;
  setSuggest: (t: SuggestTarget | null) => void;
  setTrailMap: (on: boolean) => void;
  setFocusRoot: (k: string | null) => void;
  showToast: (text: string) => void;
  jumpTo: (s: SectionId | null) => void;
  focusLayer: (id: LayerId | null) => void;
  setShapes: (p: { view?: "root" | "pattern"; pattern?: string | null }) => void;
  openShapes: (pattern: string) => void;
  closeEntry: () => void;
  setOnbBeat: (n: number) => void;
};

const HISTORY_CAP = 30;

export const useReader = create<ReaderState>((set, get) => ({
  mode: "empty",
  ask: false,
  askQ: "",
  review: false,
  selection: null,
  verse: null,
  history: [],
  cursor: -1,
  sheet: "half",
  railOverlay: false,
  omnibox: false,
  cite: null,
  handoff: null,
  suggest: null,
  trailMap: false,
  focusRoot: null,
  toast: null,
  scrollTo: null,
  meaningLayer: null,
  shapesView: "root",
  shapesPattern: null,
  onbBeat: 0,
  onbDeferred: false,

  openWord: (sel, opts) => {
    const s = get();
    let { history, cursor } = s;
    if (!opts?.fromHistory) {
      const cur = history[cursor];
      if (!cur || cur.slug !== sel.slug || cur.at !== sel.at) {
        // a new selection truncates forward history (RDR-191), capped at 30
        history = [...history.slice(0, cursor + 1), sel].slice(-HISTORY_CAP);
        cursor = history.length - 1;
      }
    }
    // choosing any word while onboarding shows its first beat moves it to the second (RDR-406)
    set({ selection: sel, verse: null, mode: "word", history, cursor, ask: false, sheet: "half", onbBeat: s.onbBeat === 0 ? 1 : s.onbBeat });
    if (sel.slug) usePersonal.getState().recordTrail("word", sel.slug);
  },
  openVerse: (key) => {
    set({ verse: key, selection: null, mode: "verse", ask: false, sheet: "half" });
    usePersonal.getState().recordTrail("verse", key);
  },
  setMode: (m) => set({ mode: m }),
  back: () => {
    const { cursor, history } = get();
    if (cursor <= 0) return;
    set({ cursor: cursor - 1, selection: history[cursor - 1], mode: "word", verse: null });
  },
  forward: () => {
    const { cursor, history } = get();
    if (cursor >= history.length - 1) return;
    set({ cursor: cursor + 1, selection: history[cursor + 1], mode: "word", verse: null });
  },
  setAsk: (on, q) => set(q === undefined ? { ask: on } : { ask: on, askQ: q }),
  setReview: (on) => set({ review: on }),
  setSheet: (sheet) => set({ sheet }),
  setRailOverlay: (on) => set({ railOverlay: on }),
  setOmnibox: (on) => set({ omnibox: on }),
  setCite: (cite) => set({ cite }),
  setHandoff: (handoff) => set({ handoff }),
  setSuggest: (suggest) => set({ suggest }),
  setTrailMap: (trailMap) => set({ trailMap }),
  setFocusRoot: (focusRoot) => {
    set({ focusRoot });
    if (focusRoot) usePersonal.getState().recordTrail("root", focusRoot);
  },
  showToast: (text) => set({ toast: { text, id: Date.now() } }),
  jumpTo: (scrollTo) => {
    if (scrollTo) {
      const p = usePrefs.getState();
      // in tabs mode the jump selects that tab and keeps it once the jump is done (RDR-209, 589)
      if (p.panelTabs) p.set({ layerOpen: { senses: false, family: false, patterns: false, lexica: false, timeline: false, usage: false, [scrollTo]: true } });
      else p.openLayer(scrollTo);
    }
    set({ scrollTo });
  },
  focusLayer: (meaningLayer) => {
    set({ meaningLayer });
    if (meaningLayer) get().jumpTo("senses");
  },
  setShapes: (p) => set((s) => ({ shapesView: p.view ?? s.shapesView, shapesPattern: p.pattern === undefined ? s.shapesPattern : p.pattern })),
  // the shape door and the omnibox's pattern rows open Shapes on that pattern (RDR-332, 377)
  openShapes: (pattern) => {
    set({ shapesView: "pattern", shapesPattern: pattern });
    get().jumpTo("patterns");
  },
  closeEntry: () => set({ selection: null, verse: null, mode: "empty" }),
  setOnbBeat: (onbBeat) => set({ onbBeat }),
}));

export type Prefs = {
  size: number; // reading text multiplier: floor 0.8, cap 1.6 (RDR-116 reconciled with the spec)
  translitLine: boolean | null; // null → locale default (off in Arabic, on in English)
  translationLine: boolean | null; // null → locale default
  muyassarLine: boolean; // al-Muyassar's plain Arabic explanation under each verse (Arabic UI option)
  imlaeiLine: boolean; // D7: the verse in standard spelling, labelled, under the mushaf text (never instead of it)
  marks: boolean; // D7: the vowel marks of the dictionaries, the hadith, the books and the reader's texts — never the mushaf's
  tintRoot: boolean; // underline the open word's root family (RDR-038)
  grammarBand: boolean; // RDR-039
  wordStates: boolean; // D20: an opt-in study mode, off by default on the Quran
  panelTabs: boolean; // RDR-042
  explainTerms: boolean; // RDR-043
  dictOff: Record<string, boolean>;
  railOpen: boolean;
  panelOpen: boolean;
  panelW: number;
  lexMode: "list" | "compare" | "apparatus";
  compare: string[];
  layerOpen: Record<SectionId, boolean>;
  translation: string;
  tafsirs: string[];
  reciter: string | null;
  /** plan B30: the count of roots due, on the home page and in the tab's title; quiet, and the reader's to turn off */
  dueSignal: boolean;
  /** plan B6: the sūras in the mushaf's order, or in the traditional order of revelation (the index, the rail, the
   * way to the next sūra) */
  order: "mushaf" | "revelation";
  /** plan B9: each verse one stop for a screen reader, read in today's spelling, ↑ ↓ between verses */
  readByVerse: boolean;
  /** plan B2: under each word its meaning, its root and its pattern */
  interlinear: boolean;
};

type PrefsState = Prefs & {
  set: (p: Partial<Prefs>) => void;
  openLayer: (s: SectionId) => void;
  toggleLayer: (s: SectionId) => void;
};

export const DEFAULT_PREFS: Prefs = {
  size: 1,
  translitLine: null,
  translationLine: null,
  muyassarLine: false,
  imlaeiLine: false,
  marks: true,
  tintRoot: true,
  grammarBand: false,
  wordStates: false,
  panelTabs: false,
  explainTerms: true,
  dictOff: {},
  railOpen: true,
  panelOpen: true,
  panelW: 420,
  lexMode: "list",
  compare: ["mufradat", "maqayis", "lisan"],
  layerOpen: { senses: true, family: true, patterns: false, lexica: false, timeline: false, usage: false },
  translation: "saheeh",
  tafsirs: ["muyassar", "saadi", "ibn-kathir", "tabari", "qurtubi", "baghawi", "mukhtasar"],
  reciter: null,
  dueSignal: true,
  order: "mushaf",
  readByVerse: false,
  interlinear: false,
};

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      ...DEFAULT_PREFS,
      set: (p) => set(p),
      openLayer: (s) => set((st) => ({ layerOpen: { ...st.layerOpen, [s]: true } })),
      toggleLayer: (s) =>
        set((st) => {
          const next = { ...st.layerOpen, [s]: !st.layerOpen[s] };
          // never a fully-folded panel (RDR-577): folding the last open layer keeps Meanings open
          if (!Object.values(next).some(Boolean)) next.senses = true;
          return { layerOpen: next };
        }),
    }),
    {
      name: "jadhr-prefs",
      storage: safeJSONStorage,
      version: 2,
      migrate: (old) => ({ ...DEFAULT_PREFS, ...((old as Partial<Prefs>) ?? {}) }),
    },
  ),
);

export type WordState = "new" | "learning" | "known";
/** A step of the curiosity trail: a word (lemma slug), a verse (2:255) or a root (علم) — RDR-568. */
export type TrailStep = { kind: "word" | "verse" | "root"; id: string; ts: number };
/** Where the reader was in a text: the Quran's sūra and verse, a reader's text's passage; in a hadith collection or a
 * book (LIB-Q03) also the record or paragraph read (``ref``) and the words that name the place (``label``: a kitāb's or
 * a section's title). */
export type ProgressEntry = { chapter: number; passage: number; at: number; ref?: string; label?: string };
export type SavedTrail = { id: string; steps: TrailStep[]; ts: number };
/** What the reader last looked up (RDR-441): read by the hub, the concordance and the shell. */
/** What the reader looked up last (RDR-113): the word's slug and its Arabic, its root, the verse — and, for the split
 * view's context strip and its "send to the map" (P8.6), the word's transliteration, its root's letters and its
 * place. */
export type ReadingContext = {
  word: string | null;
  wordAr: string | null;
  root: string | null;
  verse: string | null;
  wordTr?: string | null;
  rootAr?: string | null;
  at?: string | null;
  /** a word looked up in a hadith or a book (SHL-Q09): that page's address and the words that name it, for the way back */
  place?: { href: string; label: string } | null;
  ts: number;
};
/** One day's reading in one text (RDR-437): what was looked up, for the Notebook, Classroom and Profile.
 * A count of lookups, not a time — nothing here pretends to measure minutes. */
export type Session = { day: string; text: string; words: string[]; roots: string[]; verses: string[]; lookups: number; /** another device's, when the journal syncs (P6) */ device?: string };
/** One day's reading in one text across the reader's devices: their lookups added, their words joined. */
export function mergeSessions(sessions: Session[]): Session[] {
  const by = new Map<string, Session>();
  const join = (a: string[], b: string[]) => [...a, ...b.filter((x) => !a.includes(x))];
  for (const x of sessions) {
    const k = `${x.day}\u0000${x.text}`;
    const cur = by.get(k);
    by.set(k, cur ? { day: x.day, text: x.text, words: join(cur.words, x.words), roots: join(cur.roots, x.roots), verses: join(cur.verses, x.verses), lookups: cur.lookups + x.lookups } : { ...x, device: undefined });
  }
  return [...by.values()];
}
const SESSION_CAP = 60;
/** The reader's local calendar day, YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString("en-CA");
/** A topic of the reader's own (RDR-157, 555); curated themes come with P8.3. */
export type Topic = { id: string; label: string; ts: number };
/** Verse keys in personal data carry their text, so links never collide across texts (RDR-432 BUG). */
export const verseRef = (key: string) => `quran:${key}`;
export type Proposal = {
  id: string;
  kind: SuggestKind | "correction";
  /** a word's lemma, or a correction's item by its address (hadith:bukhari:1; B58) */
  slug: string;
  label: string;
  ordinal: number | null;
  /** the occurrence a gloss or morphology proposal is about */
  at?: string | null;
  /** the morphology field corrected (a SuggestField key) */
  field?: MorphKey | CorrectionField | null;
  /** where a correction's item is read (B58): the page it was written on */
  href?: string;
  current: string;
  text: string;
  why: string;
  /** a lexicon's id, or a structured source: a lexicon with its entry or page, a verse, a grammar (RVQ-Q05) */
  sources: (string | { work: string; ref: string })[];
  status: "pending";
  ts: number;
  /** the queue refused it, and why (its reason code): kept, and not sent again until the reader asks (audit 12 F17) */
  refused?: { code: string | null; at: number };
};

/** A set of words the reader made (B29): their title and the rule its words are computed by. */
export type ReaderSet = { id: string; title: string; rule: SetRule; ts: number };

type PersonalState = {
  wordStates: Record<string, WordState>;
  trail: TrailStep[];
  progress: Record<string, ProgressEntry>;
  visited: boolean;
  onboarded: boolean;
  proposals: Proposal[];
  savedTrails: SavedTrail[];
  links: Record<string, string[]>;
  topics: Topic[];
  verseTopics: Record<string, string[]>;
  context: ReadingContext | null;
  sessions: Session[];
  /** every root the reader has looked up, with when first: the journal's all-time count outlives the
   * session log's cap (NTB-45) */
  rootsMet: Record<string, number>;
  read: Record<string, number>;
  /** when the reader last cleared the hub's resume strip: older positions stay hidden (HUB, SHL-27) */
  contextClearedAt: number;
  /** the hub's local-first note, dismissed (HUB-48: dismissible, never a wall) */
  hubPromptHidden: boolean;
  /** the sets of words the reader made, kept here and synced with their other records (B29) */
  sets: ReaderSet[];
  saveSet: (s: { id?: string; title: string; rule: SetRule }) => string;
  removeSet: (id: string) => void;
  setWordState: (slug: string, s: WordState) => void;
  recordLookup: (c: Partial<Omit<ReadingContext, "ts">>) => void;
  markRead: (surah: number, ayah: number) => void;
  toggleLink: (from: string, to: string) => void;
  addTopic: (label: string) => string;
  toggleVerseTopic: (verse: string, topicId: string) => void;
  recordTrail: (kind: TrailStep["kind"], id: string) => void;
  truncateTrail: (index: number) => void;
  clearTrail: () => void;
  saveTrail: () => void;
  deleteTrail: (id: string) => void;
  setProgress: (text: string, p: Omit<ProgressEntry, "at">) => void;
  markVisited: () => void;
  setOnboarded: () => void;
  addProposal: (p: Omit<Proposal, "id" | "status" | "ts">) => void;
  clearContext: () => void;
  hideHubPrompt: () => void;
};

const TRAIL_CAP = 40;

export const usePersonal = create<PersonalState>()(
  persist(
    (set, get) => ({
      wordStates: {},
      trail: [],
      progress: {},
      visited: false,
      onboarded: false,
      proposals: [],
      savedTrails: [],
      links: {},
      topics: [],
      verseTopics: {},
      context: null,
      sessions: [],
      rootsMet: {},
      read: {},
      contextClearedAt: 0,
      hubPromptHidden: false,
      sets: [],
      saveSet: ({ id, title, rule }) => {
        const key = id ?? `s${Date.now()}`;
        set((st) => ({ sets: [...st.sets.filter((x) => x.id !== key), { id: key, title, rule, ts: Date.now() }].sort((a, b) => a.ts - b.ts) }));
        return key;
      },
      removeSet: (id) => set((st) => ({ sets: st.sets.filter((x) => x.id !== id) })),
      setWordState: (slug, s) => set((st) => ({ wordStates: { ...st.wordStates, [slug]: s } })),
      // every lookup updates the reading context and today's session (RDR-113, 437, 441)
      recordLookup: (c) =>
        set((st) => {
          const context: ReadingContext = { word: null, wordAr: null, root: null, verse: null, ...(c.word ? {} : st.context ?? {}), ...c, ts: Date.now() };
          const day = today();
          const add = (xs: string[], x: string | null | undefined) => (x && !xs.includes(x) ? [...xs, x] : xs);
          const i = st.sessions.findIndex((x) => x.day === day && x.text === "quran" && !x.device);
          const cur = i >= 0 ? st.sessions[i] : { day, text: "quran", words: [], roots: [], verses: [], lookups: 0 };
          const next = { ...cur, words: add(cur.words, c.word), roots: add(cur.roots, c.root), verses: add(cur.verses, c.verse), lookups: cur.lookups + 1 };
          const sessions = i >= 0 ? st.sessions.map((x, k) => (k === i ? next : x)) : [...st.sessions, next].slice(-SESSION_CAP);
          const rootsMet = c.root && !st.rootsMet?.[c.root] ? { ...st.rootsMet, [c.root]: Date.now() } : st.rootsMet;
          return { context, sessions, rootsMet };
        }),
      // the furthest verse read in each sūra (RDR-071): reading on only moves it forward
      markRead: (surah, ayah) =>
        set((st) => {
          const key = `quran:${surah}`;
          return (st.read[key] ?? 0) >= ayah ? {} : { read: { ...st.read, [key]: ayah } };
        }),
      // a link is the reader's own, from one verse to another (RDR-156); the other side shows it as incoming
      toggleLink: (from, to) =>
        set((st) => {
          const cur = st.links[from] ?? [];
          const next = cur.includes(to) ? cur.filter((x) => x !== to) : [...cur, to];
          const links = { ...st.links, [from]: next };
          if (!next.length) delete links[from];
          return { links };
        }),
      addTopic: (label) => {
        const clean = label.trim();
        const found = get().topics.find((x) => x.label === clean);
        if (found) return found.id;
        const id = `tp${Date.now().toString(36)}`;
        set((st) => ({ topics: [...st.topics, { id, label: clean, ts: Date.now() }] }));
        return id;
      },
      toggleVerseTopic: (verse, topicId) =>
        set((st) => {
          const cur = st.verseTopics[verse] ?? [];
          const next = cur.includes(topicId) ? cur.filter((x) => x !== topicId) : [...cur, topicId];
          const verseTopics = { ...st.verseTopics, [verse]: next };
          if (!next.length) delete verseTopics[verse];
          return { verseTopics };
        }),
      recordTrail: (kind, id) =>
        set((st) => {
          const last = st.trail[st.trail.length - 1];
          if (last?.kind === kind && last.id === id) return {}; // consecutive duplicates are not appended (RDR-587)
          // back to the step before the last (a word, its verse, the word again) is going back, as a press on that step
          // is: the trail ends there, not «صبر › ٢:٤٥ › صبر» (audit 27 F20)
          const prev = st.trail[st.trail.length - 2];
          if (prev?.kind === kind && prev.id === id) return { trail: st.trail.slice(0, -1) };
          return { trail: [...st.trail, { kind, id, ts: Date.now() }].slice(-TRAIL_CAP) };
        }),
      truncateTrail: (index) => set((st) => ({ trail: st.trail.slice(0, index + 1) })),
      clearTrail: () => set({ trail: [] }),
      // Kept on this device for the Notebook (P4.4); synced once accounts exist (P6).
      saveTrail: () => set((st) => (st.trail.length ? { savedTrails: [...st.savedTrails, { id: `t${Date.now()}`, steps: st.trail, ts: Date.now() }] } : {})),
      deleteTrail: (id) => set((st) => ({ savedTrails: st.savedTrails.filter((x) => x.id !== id) })),
      setProgress: (text, p) => set((st) => ({ progress: { ...st.progress, [text]: { ...p, at: Date.now() } } })),
      markVisited: () => set({ visited: true }),
      setOnboarded: () => set({ onboarded: true }),
      addProposal: (p) =>
        set((st) => ({ proposals: [...st.proposals, { ...p, id: `p${Date.now()}`, status: "pending" as const, ts: Date.now() }] })),
      // Clear forgets where the reader was, not what they read: positions and sessions stay (SHL-27)
      clearContext: () => set({ context: null, contextClearedAt: Date.now() }),
      hideHubPrompt: () => set({ hubPromptHidden: true }),
    }),
    {
      name: "jadhr-personal",
      storage: safeJSONStorage,
      version: 3,
      // version 2 adds the reader's verse links and topics, the reading context, sessions and furthest verses read;
      // version 3 keeps the place in a reader's own text under its identifier, user:<id> (P1.7a), not text:<id>
      migrate: (old) => {
        const s = { links: {}, topics: [], verseTopics: {}, context: null, sessions: [], read: {}, ...((old as Partial<PersonalState>) ?? {}) } as PersonalState;
        return { ...s, progress: progressByIdentifier(s.progress ?? {}) };
      },
    },
  ),
);
