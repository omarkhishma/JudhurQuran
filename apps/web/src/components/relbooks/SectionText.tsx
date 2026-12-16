"use client";

import { useMarks } from "@/lib/reader/marks";

/** A section of a book as its author wrote it, paragraph by paragraph, the vowel marks shown or hidden (D7). */
export function SectionText({ text, className = "" }: { text: string; className?: string }) {
  const shown = useMarks();
  return (
    <div className={"ar-classical flex flex-col gap-3 text-[18px] leading-[2] text-t1 " + className} lang="ar" dir="rtl">
      {text.split(/\n+/).map((p, i) => (
        <p key={i}>{shown(p)}</p>
      ))}
    </div>
  );
}
