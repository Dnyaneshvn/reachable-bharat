/** Real lines from the recorded test calls, for the landing. Picked while building. Server only. */
import type { CallTurn, Lang, Speaker, VerdictSet } from "@reachable/run";
import { recording } from "./recordings.ts";

export interface Line {
  run: string;
  speaker: Speaker;
  text: string;
  lang: Lang;
  gloss: string;
}

/** Test calls are recorded without an English line, so these are translated by hand. */
const GLOSS = {
  "live-found": {
    "call-1-t1": "Hello, I'm Reachable's AI assistant, calling for a customer.",
    "call-1-t3": "Yes, we do. For a double bed, with a zip.",
    "call-1-t4": "How much is it?",
    "call-1-t5": "₹1350.",
    "call-1-t6": "One thousand three hundred and fifty rupees? Is that right?",
    "call-1-t7": "Yes, that's right.",
  },
  "live-referral": { "call-1-t3": "No, we don't have the double-bed one." },
} as const;

export interface TestLines {
  opening: Line;
  mixed: Line;
  question: Line;
  numbers: Line[];
  no: Line;
  /** Prism's answers for the call that has it, the one that doesn't, and the one nobody took. */
  yesVerdict: VerdictSet;
  noVerdict: VerdictSet;
  silentVerdict: VerdictSet;
}

export async function testLines(): Promise<TestLines> {
  const runs = Object.fromEntries(await Promise.all(["live-found", "live-referral", "live-no-answer"].map(async (id) => [id, await recording(id)] as const)));
  const line = <R extends keyof typeof GLOSS>(run: R, turn: keyof (typeof GLOSS)[R] & string): Line => {
    const said = runs[run]!.find((e): e is CallTurn => e.type === "call.turn" && e.final && e.turn_id === turn);
    if (!said) throw new Error(`${run} has no finished turn ${turn}`);
    return { run, speaker: said.speaker, text: said.text, lang: said.lang, gloss: GLOSS[run][turn] as string };
  };
  const verdict = (run: string) => {
    const set = runs[run]!.find((e): e is VerdictSet => e.type === "verdict.set");
    if (!set) throw new Error(`${run} has no verdict`);
    return set;
  };
  return {
    opening: line("live-found", "call-1-t1"),
    mixed: line("live-found", "call-1-t3"),
    question: line("live-found", "call-1-t4"),
    numbers: [line("live-found", "call-1-t5"), line("live-found", "call-1-t6"), line("live-found", "call-1-t7")],
    no: line("live-referral", "call-1-t3"),
    yesVerdict: verdict("live-found"),
    noVerdict: verdict("live-referral"),
    silentVerdict: verdict("live-no-answer"),
  };
}
