import { describe, expect, it } from "vitest";
import { versePlace } from "./versePlace";

const V5 = "إياك نعبد وإياك نستعين";
const text =
  "مقدمة السورة.\nقَوْلُهُ: [٥] في وسط السطر ليس موضعًا\n[٥] على ما نبهنا عليه في سياق آية أخرى\n[٤] مَالِكِ يَوْمِ الدِّينِ.\nشرح.\n[٥] إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ.\nشرح.\n[١٦١- ١٦٣]\nفَإِنَّكُمْ وَما تَعْبُدُونَ (١٦١)\n[١٧٥، ١٧٦] وَاتْلُ عَلَيْهِمْ نَبَأَ";

describe("versePlace", () => {
  it("finds the line where the commentary takes the verse up and quotes it, at a line's start only", () => {
    const at = versePlace(text, 5, V5)!;
    expect(text.slice(at[0], at[1])).toBe("[٥] إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ.");
  });
  it("passes over a reference carried onto a new line, which the verse does not follow", () => {
    expect(versePlace("[٥] على ما نبهنا عليه", 5, V5)).toBeNull();
  });
  it("reads a run, the verse on the next line, and a list of verses", () => {
    expect(text.slice(...versePlace(text, 161, "فإنكم وما تعبدون")!)).toBe("[١٦١- ١٦٣]");
    expect(text.slice(...versePlace(text + " ما أنتم عليه بفاتنين (١٦٢)", 162, "ما أنتم عليه بفاتنين")!)).toBe("[١٦١- ١٦٣]");
    expect(versePlace("[٦٥- ٧٠].\nوتعليقا على ذلك", 66, "قل إنما أنا منذر")).toBeNull();
    expect(text.slice(...versePlace(text, 175, "واتل عليهم نبأ الذي آتيناه آياتنا")!)).toBe("[١٧٥، ١٧٦] وَاتْلُ عَلَيْهِمْ نَبَأَ");
  });
  it("says nothing where the commentary has no place of its own for the verse", () => {
    expect(versePlace(text, 7, "صراط الذين أنعمت عليهم")).toBeNull();
    expect(versePlace("[البقرة: ٥] مرجع", 5, V5)).toBeNull();
  });
});
