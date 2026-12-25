import type { CSSProperties } from "react";
import type { RunClock } from "@/lib/run/clock.ts";
import type { Speech } from "@/lib/run/speech.ts";

/**
 * A turn's words, each lighting up as it is spoken. The agent's sentence is known before it is said; the
 * shopkeeper's arrives in pieces, so those words are simply there.
 */
export function Words({ text, speech, clock, className }: { text: string; speech?: Speech | undefined; clock: RunClock; className?: string | undefined }) {
  if (!speech || speech.speaker === "shop") return <span className={className}>{text}</span>;
  const words = text.split(/(\s+)/);
  const span = speech.to - speech.from;
  const done = clock.now() - speech.from;
  let chars = 0;
  return (
    <span className={className}>
      {words.map((word, i) => {
        const at = (chars / text.length) * span - done;
        chars += word.length;
        return /^\s*$/.test(word) ? word : (
          <span key={i} data-word="" style={{ "--at": `${Math.round(at / clock.speed)}ms` } as CSSProperties}>{word}</span>
        );
      })}
    </span>
  );
}
