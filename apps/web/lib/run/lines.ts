/** Real lines from the recorded test calls, for the landing. Picked while building. Server only. */
import { reduceAll, type CallTurn, type Lang, type RunEvent, type Speaker, type VerdictSet } from "@reachable/run";
import { recording } from "./recordings.ts";
import { levelAt, speeches } from "./speech.ts";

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
    "call-1-t1": "Hello, I’m Reachable’s AI assistant, calling for a customer.",
    "call-1-t2": "Do you have a double-bed mosquito net?",
    "call-1-t3": "Yes, we do. For a double bed, with a zip.",
    "call-1-t4": "How much is it?",
    "call-1-t5": "₹1350.",
    "call-1-t6": "One thousand three hundred and fifty rupees? Is that right?",
    "call-1-t7": "Yes, that’s right.",
    "call-1-t8": "All right, thank you!",
  },
  "live-referral": { "call-1-t3": "No, we don’t have the double-bed one." },
} as const;

/** One answered call as a score: who was heard when, from the moment it was picked up to the verdict. Times in seconds. */
export interface Score {
  run: string;
  turns: { line: Line; from: number; to: number }[];
  hungUp: number;
  judged: number;
  /** Loudness from 0 to 1 in equal steps from start to verdict. The one who isn't talking is at 0. */
  loud: Record<Speaker, number[]>;
}

export const STEPS = 220;

function score(events: readonly RunEvent[], line: (turn: string) => Line): Score {
  const call = reduceAll(events).calls[0]!;
  const at = (what: string, test: (e: RunEvent) => boolean) => {
    const e = events.find(test);
    if (!e) throw new Error(`This call has no ${what}`);
    return Date.parse(e.at);
  };
  const start = at("answer", (e) => e.type === "call.status" && e.status === "connected");
  const judged = at("verdict", (e) => e.type === "verdict.set");
  const spoken = speeches(events, call);
  const s = (ms: number) => (ms - start) / 1000;
  const loud = (who: Speaker) => Array.from({ length: STEPS }, (_, i) => {
    const t = start + ((i + 0.5) / STEPS) * (judged - start);
    return Number(Math.max(0, ...spoken.filter((x) => x.speaker === who).map((x) => levelAt(x, t))).toFixed(2));
  });
  return {
    run: "live-found",
    turns: spoken.map((x) => ({ line: line(x.turn_id), from: s(x.from), to: s(x.to) })),
    hungUp: s(at("end", (e) => e.type === "call.ended")), judged: s(judged),
    loud: { agent: loud("agent"), shop: loud("shop") },
  };
}

export interface TestLines {
  score: Score;
  opening: Line;
  mixed: Line;
  numbers: Line[];
  no: Line;
  /** Prism’s answers for the call that has it, the one that doesn’t, and the one nobody took. */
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
    score: score(runs["live-found"]!, (turn) => line("live-found", turn as keyof (typeof GLOSS)["live-found"])),
    opening: line("live-found", "call-1-t1"),
    mixed: line("live-found", "call-1-t3"),
    numbers: [line("live-found", "call-1-t5"), line("live-found", "call-1-t6"), line("live-found", "call-1-t7")],
    no: line("live-referral", "call-1-t3"),
    yesVerdict: verdict("live-found"),
    noVerdict: verdict("live-referral"),
    silentVerdict: verdict("live-no-answer"),
  };
}
