import { readFileSync } from "node:fs";
import { initialState, reduceAll, type RunEvent } from "@reachable/run";
import { expect, test } from "vitest";
import { address, translator } from "@/lib/i18n/index.ts";
import { NO_LIMITS } from "./limits.ts";
import { sentence, settle } from "./questions.ts";
import { stageOf } from "./rows.ts";
import { readTowns } from "./towns.ts";

const event = (seq: number, type: string, more: object = {}) => ({ v: 1, run: "r", seq, at: `2026-12-26T10:00:0${seq}.000Z`, type, ...more }) as unknown as RunEvent;
const SIZE = event(2, "brief.question", { question_id: "q-size", about: "size", text: "Which size?", options: [{ id: "size-1", label: "3 litre" }, { id: "size-2", label: "5 litre" }, { id: "any", label: "Any" }] });
const BUDGET = event(4, "brief.question", { question_id: "q-price", about: "budget", text: "How much?", options: [{ id: "up-to-1000", label: "Up to ₹1,000" }, { id: "any", label: "Any price" }] });
const DAY = event(6, "brief.question", { question_id: "q-date", about: "needed_by", text: "By when?", options: [{ id: "today", label: "Today" }, { id: "tomorrow", label: "Tomorrow" }] });
const START = event(1, "run.started", { buyer_lang: "en-IN", origin: { name: "Phaltan", lat: 17.99, lng: 74.43 } });
const answer = (seq: number, question_id: string, words: string | null, option_id?: string) => event(seq, "brief.answer", { question_id, answer: words, ...(option_id && { option_id }) });
const run = (...events: RunEvent[]) => reduceAll([START, ...events], initialState());
const words = (...events: RunEvent[]) => sentence({ ...NO_LIMITS, by: "today" }, run(...events).questions, translator("en")).map((p) => p.words).join(" · ");
const FIVE = answer(3, "q-size", "5 litre", "size-2");

test("the page asks as soon as there is a question", () => {
  expect(stageOf(run())).toBe("reading");
  expect(stageOf(run(SIZE))).toBe("asking");
});

test("answers fill the sentence as they are given", () => {
  expect(words(SIZE)).toBe("Any price · today · within 5 km");
  expect(words(SIZE, FIVE)).toBe("5 litre · any price · today · within 5 km");
  expect(words(SIZE, FIVE, BUDGET, answer(5, "q-price", "Up to ₹1,000", "up-to-1000"))).toBe("5 litre · under ₹1,000 · today · within 5 km");
  expect(words(DAY, answer(7, "q-date", "Tomorrow", "tomorrow"))).toBe("Any price · tomorrow · within 5 km");
  // Whatever was typed instead stays in the buyer's words.
  expect(words(BUDGET, answer(5, "q-price", "as cheap as possible"))).toBe("as cheap as possible · today · within 5 km");
});

test("'any' and a skipped question add nothing", () => {
  expect(words(SIZE, answer(3, "q-size", "Any", "any"), BUDGET, answer(5, "q-price", null))).toBe("Any price · today · within 5 km");
});

test("they are the limits the next search begins with", () => {
  const from = { ...NO_LIMITS, price: 700 };
  const after = (...events: RunEvent[]) => settle(from, run(...events).questions);
  expect(after(BUDGET, answer(5, "q-price", "Up to ₹1,000", "up-to-1000"), DAY, answer(7, "q-date", "Tomorrow", "tomorrow"))).toEqual({ price: 1000, by: "tomorrow", km: 5 });
  expect(after(BUDGET, answer(5, "q-price", "Any price", "any")).price).toBeNull();
  expect([after(BUDGET, answer(5, "q-price", null)).price, after(BUDGET, answer(5, "q-price", "not much")).price]).toEqual([700, 700]);
});

test("a real run's questions read the same way", () => {
  const lines = readFileSync(new URL("../../../../fixtures/runs/demo-questions.jsonl", import.meta.url), "utf8").trim().split("\n");
  const { questions } = reduceAll(lines.map((l) => JSON.parse(l) as RunEvent), initialState());
  expect(sentence(NO_LIMITS, questions, translator("en")).map((p) => p.words)).toEqual(["a standard folding one", "under ₹15,000", "any day", "within 5 km"]);
});

test("only towns with a map are offered, whatever the list says", () => {
  const town = (id: string) => ({ id, name: id, name_local: id, state: "Maharashtra", languages: ["mr-IN", "hi-IN"], center: { name: id === "pune" ? "Narhe" : id, lat: 18, lng: 74 } });
  expect(readTowns({ towns: [town("phaltan"), town("baramati"), town("atlantis"), { id: "phaltan" }, null] }).map((t) => [t.id, t.lat, t.lang])).toEqual([["phaltan", 18, "mr-IN"], ["baramati", 18, "mr-IN"]]);
  expect(readTowns({ towns: [{ ...town("pune"), name: "Pune" }] }).map((t) => address(t, "en"))).toEqual(["Narhe, Pune"]);
  expect([readTowns(null), readTowns({ detail: "Not Found" })]).toEqual([[], []]);
});
