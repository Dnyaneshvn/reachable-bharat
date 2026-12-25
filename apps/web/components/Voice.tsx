import type { Speaker } from "@reachable/run";
import { levelAt } from "@/lib/run/speech.ts";
import css from "./Voice.module.css";

const BARS = 48;

/** A sentence as a strip of sound, from the rhythm of its syllables. No text: a line nobody spoke on. */
export function Voice({ text, speaker = "shop" }: { text?: string; speaker?: Speaker }) {
  const said = text && { turn_id: "", speaker, text, from: 0, to: BARS };
  const bars = Array.from({ length: BARS }, (_, i) => (said ? Math.max(levelAt(said, i + 0.3), levelAt(said, i + 0.7)) : 0));
  return (
    <svg className={css.voice} data-speaker={text ? speaker : undefined} viewBox={`0 0 ${BARS * 4 - 2} 32`} aria-hidden="true">
      {bars.map((v, i) => {
        const h = Math.max(2, Math.round(v * 30));
        return <rect key={i} x={i * 4} y={16 - h / 2} width="2" height={h} />;
      })}
    </svg>
  );
}
