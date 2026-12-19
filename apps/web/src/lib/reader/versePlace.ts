const DIGITS = "٠١٢٣٤٥٦٧٨٩";
const num = (s: string) => Number([...s].map((c) => DIGITS.indexOf(c)).join(""));

/** A text's letters only, the ways of writing alif, yāʾ and tāʾ marbūṭa made one, so a quotation printed in the
 * mushaf's spelling or with its vowels matches the verse's everyday spelling. */
function letters(s: string): string {
  return s
    .normalize("NFC")
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\u0621-\u064A]/g, "");
}

/**
 * Where a commentary that heads many verses at once takes up one of them: the print sets the verse's number in brackets
 * at the start of a line, then quotes the verse it now explains («[٥] إِيَّاكَ نَعْبُدُ…» — Ibn ʿĀshūr's al-Fātiḥa is
 * one passage of 211,000 characters). A bracketed number that a reference carried onto a new line («[٣٩] على ما نبهنا…»)
 * is not followed by the verse, so the words after the bracket must open as the verse does (``verse``, its everyday
 * text), or a bare run's quotation carry the verse's number. Returns that line's [start, end] in the text, or null.
 */
export function versePlace(text: string, ayah: number, verse: string): [number, number] | null {
  const opening = letters(verse).slice(0, 10);
  if (opening.length < 4) return null;
  const line = /(^|\n)\[([٠-٩]+)((?:\s*[-،و]\s*[٠-٩]+)*)\][^\n]*/g;
  for (const m of text.matchAll(line)) {
    const first = num(m[2]);
    const rest = [...m[3].matchAll(/([-،و])\s*([٠-٩]+)/g)];
    const range = rest.length === 1 && rest[0][1] === "-";
    const covers = range ? first <= ayah && ayah <= num(rest[0][2]) : [first, ...rest.map((r) => num(r[2]))].includes(ayah);
    const start = (m.index ?? 0) + m[1].length; // the line's first character, its «[»
    const end = (m.index ?? 0) + m[0].length; // the line's end
    const close = text.indexOf("]", start) + 1;
    const quoted = text.slice(close, start + 600); // what follows the bracket, across lines
    // the verse quoted after its number, or a bare run «[١٦١- ١٦٣]» over a quotation that carries this verse's «(١٦٢)»
    const bare = !text.slice(close, end).trim();
    const carried = bare && quoted.includes(`(${[...String(ayah)].map((d) => DIGITS[Number(d)]).join("")})`);
    if (covers && (letters(quoted).startsWith(opening) || carried)) return [start, end];
  }
  return null;
}
