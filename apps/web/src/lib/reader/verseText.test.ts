import { describe, expect, it } from "vitest";
import { SAJDA, splitFurniture, verseEnd } from "./verseText";

describe("splitFurniture (RDR-547)", () => {
  it("splits the sajda sign off the word it ends, and the two join back to the stored token", () => {
    const stored = "يَسۡتَكۡبِرُونَ" + SAJDA; // 32:15, as the KFGQPC text writes it
    const { word, sajda } = splitFurniture(stored);
    expect(sajda).toBe(true);
    expect(word.endsWith(SAJDA)).toBe(false);
    expect(word + SAJDA).toBe(stored);
  });

  it("leaves waqf signs on the word: they are marks on its last letter, not furniture of their own", () => {
    const stored = "رَيۡبَۛ"; // 2:2, small high three dots
    expect(splitFurniture(stored)).toEqual({ word: stored, sajda: false });
  });

  it("leaves a word without furniture as it is", () => {
    expect(splitFurniture("ٱللَّهِ")).toEqual({ word: "ٱللَّهِ", sajda: false });
  });
});

describe("verseEnd", () => {
  it("cuts the verse's number off at the no-break space the mushaf's text puts before it, without the last word", () => {
    const stored = "وَهُوَ ٱلۡعَلِيُّ ٱلۡعَظِيمُ\u00a0\ufcfe"; // 2:255's end, as content.verses stores it
    expect(verseEnd(stored)).toBe("\ufcfe");
  });

  it("cuts at a plain space too", () => {
    expect(verseEnd("ٱلۡعَظِيمُ \ufcfe")).toBe("\ufcfe");
  });
});
