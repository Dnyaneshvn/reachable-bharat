/**
 * Stands in for the backend while `/app` is built: the towns, two questions and then a recorded run, at the addresses and in the
 * shapes of docs/API.md. For Pune it plays `pune-farther`, without questions, and waits for the answer to its proposal. Nothing here is part of the site, and no Sarvam model is called.
 *
 *   SPEED=3 node scripts/stand-in.ts                      the same, but quicker calls
 *   FILM=<folder> node scripts/stand-in.ts                Pune plays the search in <folder>.jsonl, with its own questions (scripts/film.ts)
 *   node scripts/stand-in.ts                              on 8130 (PORT); needs a site built with NEXT_PUBLIC_API_URL=http://localhost:8130
 *   AREA_MS=8000 REAL=down node scripts/stand-in.ts       a place's area slow to come, and without OpenStreetMap
 *   AREA=busy node scripts/stand-in.ts                    a place's area refused, as at the day's limit
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

type Event = Record<string, unknown> & { type: string; at: string };
const here = (path: string) => new URL(path, import.meta.url);
const set = JSON.parse(await readFile(here("stand-in.json"), "utf8")) as { run: string; towns: { id: string }[]; questions: Record<string, (Record<string, unknown> & { question_id: string; options: { id: string; label: string }[] })[]> };
const lines = async (path: string) => (await readFile(here(path), "utf8")).trim().split("\n").map((l) => JSON.parse(l) as Event);
const elsewhere = await lines(`../../../fixtures/runs/${set.run}.jsonl`);
const film = process.env.FILM && pathToFileURL(resolve(process.env.FILM)).href;
const pune = await lines(film ? `${film}.jsonl` : "../../../fixtures/runs/pune-farther.jsonl");
const filmed = (film ? pune.filter((e) => e.type === "brief.question") : []) as unknown as (typeof set.questions)[string];
/** A run says everything in its buyer's language and in English. */
const inEnglish = (q: (typeof filmed)[number]): (typeof filmed)[number] => ({ ...q, text: q.text_en, options: q.options.map((o) => ({ ...o, label: (o as { label_en?: string }).label_en ?? o.label })) });
const asks = (run: Run) => (run.recorded === pune ? (run.lang === "en-IN" ? filmed.map(inEnglish) : filmed) : set.questions[run.lang] ?? []);
const firstCall = (recorded: Event[]) => recorded.findIndex((e) => e.type === "call.started");
/** The calls go this many times as fast. */
const SPEED = Number(process.env.SPEED ?? 1);
/** How long the model would think, in ms. */
const THINKS = 700;

interface Run { id: string; recorded: Event[]; rest: Event[]; lang: string; events: object[]; asked: number; planned: boolean; budget: number | undefined; timers: ReturnType<typeof setTimeout>[]; zero?: number; last?: number }
const runs = new Map<string, Run>();
/**
 * A film's calls keep the times they were filmed at, from when this run started, whatever SPEED plays them at: then the
 * run takes as long as the one filmed (pune-budget: 1 min 53 s). Never earlier than what was said before.
 */
const filmed_at = (run: Run, e: Partial<Event>) =>
  film && run.recorded === pune && run.zero !== undefined && e.at ? run.zero + (Date.parse(e.at) - Date.parse(pune[0]!.at)) : Date.now();
const say = (run: Run, { type, at, seq: __, run: ___, v: ____, ...rest }: Partial<Event>, keep = false) => {
  const when = Math.max(run.last ?? 0, keep ? filmed_at(run, { at }) : Date.now());
  run.zero ??= when;
  run.last = when;
  run.events.push({ v: 1, run: run.id, seq: run.events.length + 1, at: new Date(when).toISOString(), type, ...rest });
};
const later = (run: Run, ms: number, f: () => void) => run.timers.push(setTimeout(f, ms));

function plan(run: Run) {
  if (run.planned) return;
  run.planned = true;
  for (const e of run.recorded.slice(1, firstCall(run.recorded)).filter((e) => e.type === "brief.set" || e.type === "lead.added")) say(run, e.type === "brief.set" ? { ...e, budget_inr: run.budget ?? (film ? e.budget_inr : undefined) } : e);
}
/** The calls, up to the next question to the buyer. */
function play(run: Run) {
  const from = Date.parse(run.rest[0]?.at ?? "");
  const until = run.rest.findIndex((e) => e.type === "proposal.raised") + 1 || run.rest.length;
  for (const e of run.rest.splice(0, until)) later(run, 300 + (Date.parse(e.at) - from) / SPEED, () => say(run, e, true));
}
function next(run: Run) {
  const question = asks(run)[run.asked];
  if (question) say(run, { ...question, type: "brief.question" });
  else plan(run);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a stand-in's memory, shaped as docs/API.md says
const requests = new Map<string, any>();
const server = createServer(async (request, response) => {
  const send = (status: number, body: unknown) => {
    response.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*" });
    response.end(JSON.stringify(body));
  };
  if (request.method === "OPTIONS") return send(200, {});
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const sent = Buffer.concat(parts);
  const { pathname, searchParams } = new URL(request.url!, "http://localhost");
  const [, , what, id, act] = pathname.split("/");
  const type = request.headers["content-type"] ?? "";
  // Nobody listens or looks here: what comes back is always the same (HEARD, SEEN; SEEN="a|b" gives a choice).
  if (what === "dictate" || what === "photo") {
    console.log(what, type, sent.length);
    await new Promise((r) => setTimeout(r, 1500));
    if (!(what === "dictate" ? /^audio\/(webm|ogg|mp4|mpeg|wav)/ : /^image\/(jpeg|png|webp)/).test(type)) return send(415, { error: { code: "wrong_type" } });
    if (what === "dictate") return send(200, { text: process.env.HEARD ?? "750 वॅटची ड्रिल मशीन पाहिजे, 3000 रुपयांपर्यंत", lang: "mr-IN" });
    const seen = (process.env.SEEN ?? "Bearing 6203-2RS").split("|");
    const which = { "mr-IN": "यातली कोणती वस्तू शोधू?", "hi-IN": "इनमें से कौन सी चीज़ ढूँढूँ?" }[searchParams.get("buyer_lang")!] ?? "Which one should I look for?";
    return send(200, seen.length === 1 ? { text: seen[0], read: seen[0], question: null }
      : { text: null, read: seen.join("\n"), question: { text: which, text_en: "Which one should I look for?", options: seen.map((label, i) => ({ id: `item-${i + 1}`, label })) } });
  }
  const body = (sent.length ? JSON.parse(sent.toString()) : {}) as Record<string, unknown>;
  const wrong = (message: string) => send(422, { error: { code: "invalid_request", message } });
  if (what === "towns") return send(200, { towns: set.towns });
  // Anywhere (docs/API.md): the backend's fixtures, picked by what was asked. `AREA_MS` holds the area back, as a first
  // visit would; `REAL=down` gives the area without OpenStreetMap.
  if (what === "places") {
    const at = (name: string) => readFile(here(`../../../fixtures/api/anywhere/${name}.json`), "utf8");
    if (id === "reverse") {
      const lat = Number(searchParams.get("lat"));
      const name = lat === 11.018 ? "reverse-coimbatore" : lat === 12.301 ? "reverse-mysuru" : "reverse-outside";
      return send(name === "reverse-outside" ? 422 : 200, JSON.parse(await at(name)));
    }
    const q = (searchParams.get("q") ?? "").toLowerCase();
    if (q.includes("fail")) return send(503, JSON.parse(await at("error-unavailable")));
    return send(200, JSON.parse(await at(q.startsWith("gandhi") ? "places-gandhipu" : q.startsWith("saras") ? "places-sarasvatipuram" : "places-none")));
  }
  if (what === "area") {
    const lat = Number(searchParams.get("lat"));
    const name = process.env.REAL === "down" ? "area-real-unavailable" : lat === 12.301 ? "area-sarasvatipuram" : "area-gandhipuram";
    await new Promise((r) => setTimeout(r, Number(process.env.AREA_MS ?? 600)));
    if (process.env.AREA === "busy") return send(429, { error: { code: "rate_limited", message: "Too many", retry_after_s: 3600 } });
    return send(200, JSON.parse(await readFile(here(`../../../fixtures/api/anywhere/${name}.json`), "utf8")));
  }
  if (what === "search" && !id && body.place) {
    if ("town" in body) return wrong("town and place");
    const { events } = JSON.parse(await readFile(here("../../../fixtures/api/anywhere/search-place-events.json"), "utf8")) as { events: Event[] };
    const run: Run = { recorded: events, rest: [], id: `run_${Math.random().toString(36).slice(2)}`, lang: String(body.buyer_lang), events: [], asked: 0, planned: false, budget: undefined, timers: [] };
    runs.set(run.id, run);
    later(run, 100, () => say(run, { ...events[0]!, buyer_lang: run.lang }));
    later(run, THINKS, () => plan(run));
    return send(201, { run_id: run.id, live: null, questions: 0 });
  }
  if (what === "search" && !id) {
    // As strict as the real one, so that a wrong request shows here first.
    if (!set.towns.some((t) => t.id === body.town) || "origin" in body) return wrong("town");
    if (!["text", "voice", "photo"].includes(String(body.source ?? "text"))) return wrong("source");
    console.log("search", body.source, body.text);
    const recorded = body.town === "pune" ? pune : elsewhere;
    const run: Run = { recorded, rest: recorded.slice(firstCall(recorded)), id: `run_${Math.random().toString(36).slice(2)}`, lang: String(body.buyer_lang), events: [], asked: 0, planned: false, budget: body.max_price_inr as number | undefined, timers: [] };
    runs.set(run.id, run);
    later(run, 100, () => say(run, { ...recorded[0]!, buyer_lang: run.lang }));
    later(run, THINKS, () => next(run));
    return send(201, { run_id: run.id, live: null, questions: asks(run).length });
  }
  // Real calls on request (docs/API.md): kept here in memory. Approving one plays the Pune film's first call, simulated.
  const bearer = request.headers.authorization === `Bearer ${process.env.OWNER_KEY ?? "stand-in-owner"}`;
  if (what === "requests" && !id && request.method === "POST") {
    if (body.consent !== true) return send(400, { error: { code: "no_consent", message: "Tick the box" } });
    if ("phone" in body) return wrong("phone");
    const token = `tok_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    const req = { id: `req_${Math.random().toString(36).slice(2, 10)}`, token, status: "waiting", created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      name: String(body.name), item: String(body.item), budget_inr: (body.budget_inr as number | undefined) ?? null, place: (body.place as { label: string }).label, language: String(body.lang ?? "hi-IN"),
      shop: { osm_id: String(body.shop_osm_id), name: process.env.SHOP ?? "Murugan Medicals", address: "Gandhipuram, Coimbatore" }, callable: process.env.AGREED !== "no", run_id: null as string | null, result: undefined as unknown };
    requests.set(req.id, req);
    const message = req.callable ? "Waiting for the owner to approve the call." : "We'll call when this shop has agreed to be called.";
    return send(201, { id: req.id, status: "waiting", message, status_url: `/request/${req.id}#t=${token}`, token });
  }
  if (what === "requests") {
    const req = requests.get(id ?? "");
    if (!req || request.headers["x-request-token"] !== req.token) return send(404, { error: { code: "not_found" } });
    const { token: _, callable, run_id: __, answered: ___, ...shown } = req;
    const message = ({ waiting: callable ? "Waiting for the owner to approve the call." : "We'll call when this shop has agreed to be called.", approved: "Calling the shop now.", calling: "Calling the shop now.", declined: "This call won't be made.", done: "The call is over.", failed: "We couldn't reach the shop." } as Record<string, string>)[req.status];
    // The film's shopkeeper sent us on to Dongarmatha Hardware: once the call is over, the buyer is asked.
    const referrals = req.status === "done" && !req.answered ? [{ proposal_id: "prop-lead-1-r1", message: "डोंगरमाथा हार्डवेअर, कात्रज इथे आहे असं दुकानदार म्हणाले. त्यांना फोन करू का?", message_en: "The shopkeeper said Dongarmatha Hardware is in Katraj. Shall we call them?",
      place: { name: "Katraj", lat: 18.448, lng: 73.858, approx: true }, heard: "कॅटरज", candidates: [{ name: "Katraj", lat: 18.448, lng: 73.858 }, { name: "Katraj Dairy", lat: 18.452, lng: 73.861 }, { name: "Satara Road", lat: 18.47, lng: 73.86 }] }] : [];
    if (act === "answer") {
      if (!referrals.length) return send(409, { error: { code: "already_answered", message: "No such proposal still open." } });
      if (body.accepted && body.place === "nowhere") return send(409, { error: { code: "needs_place", message: "We don't know where nowhere is. Choose a place from the list, or type it." } });
      req.answered = true;
      if (!body.accepted) return send(200, { accepted: false });
      const token = `tok_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
      const next = { ...req, id: `req_${Math.random().toString(36).slice(2, 10)}`, token, status: "waiting", answered: false, result: undefined, run_id: null, shop: { osm_id: "osm-n202", name: "Dongarmatha Hardware", address: "Satara Road, Katraj" } };
      requests.set(next.id, next);
      return send(200, { accepted: true, request: { id: next.id, status: "waiting", message: "We'll call when this shop has agreed to be called.", shop: next.shop, status_url: `/request/${next.id}#t=${token}`, token } });
    }
    return send(200, { ...shown, message, ...(req.result ? { result: req.result } : {}), ...(referrals.length ? { referrals } : {}) });
  }
  if (what === "owner") {
    if (!bearer) return send(401, { error: { code: "unauthorized" } });
    const [, , , , rid, verb] = pathname.split("/");
    if (!rid) return send(200, { requests: [...requests.values()].reverse().map(({ token: _, result: __, ...r }) => ({ ...r, source: "buyer", referred_from: null, message: r.callable ? "Waiting for the owner to approve the call." : "We'll call when this shop has agreed to be called.", shop: { ...r.shop, phone_masked: "+91 98••• ••210" } })) });
    const req = requests.get(rid);
    if (!req) return send(404, { error: { code: "not_found" } });
    if (req.status !== "waiting") return send(409, { error: { code: "not_waiting" } });
    if (verb === "decline") { req.status = "declined"; return send(200, { id: req.id, status: "declined" }); }
    if (!req.callable) return send(403, { error: { code: "number_not_allowed" } });
    const first = pune.findIndex((e) => e.type === "verdict.set");
    const film = pune.slice(0, first + 1).filter((e) => e.type !== "brief.question" && e.type !== "brief.answer" && e.type !== "proposal.raised");
    const call: Run = { recorded: film, rest: [], id: `run_${Math.random().toString(36).slice(2)}`, lang: req.language, events: [], asked: 0, planned: true, budget: undefined, timers: [] };
    runs.set(call.id, call);
    const from = Date.parse(film[0]!.at);
    for (const e of film) later(call, 200 + (Date.parse(e.at) - from) / SPEED, () => say(call, e, true));
    const end = 400 + (Date.parse(film.at(-1)!.at) - from) / SPEED;
    later(call, end, () => {
      say(call, { type: "run.ended", reason: "found" });
      const said = (call.events as Event[]).filter((e) => e.type === "call.turn" && e.final).map((e) => ({ speaker: String(e.speaker), text: String(e.text) }));
      req.status = "done";
      req.result = { line: "Murugan Medicals said they don't have it.", lang: req.language, has_item: "no", price_inr: null, reached: true, transcript: said };
    });
    req.status = "calling"; req.run_id = call.id;
    return send(200, { id: req.id, status: "calling", run_id: call.id, attempt_id: "att_1", phone_masked: "+91 98••• ••210", max_duration_s: 120 });
  }
  const run = runs.get(id ?? "");
  if (!run) return send(404, { error: { code: "not_found" } });
  if (what === "runs") return send(200, { events: run.events.slice(Number(searchParams.get("after") ?? 0)) });
  const question = asks(run)[run.asked];
  if (act === "reply") {
    if (!question || body.question_id !== question.question_id) return wrong("question_id");
    const option = question.options.find((o) => o.id === body.option_id);
    if (!option && typeof body.text !== "string") return wrong("option_id");
    say(run, { type: "brief.answer", question_id: question.question_id, answer: option?.label ?? body.text, ...(option && { option_id: option.id }) });
    if (option && question.about === "budget") run.budget = Number(option.id.match(/\d+/)?.[0]) || undefined;
    run.asked += 1;
    later(run, THINKS, () => next(run));
  }
  if (act === "skip" && !run.planned) {
    if (question) say(run, { type: "brief.answer", question_id: question.question_id, answer: null });
    plan(run);
  }
  if (act === "start" && !run.planned) return send(409, { error: { code: "no_plan_yet" } });
  if (act === "start") {
    play(run);
  }
  if (act === "answer") {
    const [answered] = run.rest.splice(0, 1);
    say(run, { ...answered!, accepted: body.accepted });
    if (body.accepted) play(run);
    else later(run, 300, () => say(run, { type: "run.ended", reason: "declined" }));
  }
  if (act === "stop") for (const t of run.timers) clearTimeout(t);
  send(200, { run_id: run.id });
});
server.listen(Number(process.env.PORT ?? 8130), "127.0.0.1", () => console.log("standing in"));
