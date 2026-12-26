"use client";

import { activeCall, initialState, openProposal, openQuestion, reduce, type RunEvent, type RunState } from "@reachable/run";
import type { Room } from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LiveClock } from "@/lib/run/clock.ts";
import { LevelTape } from "@/lib/run/levels.ts";
import { answerProposal, ApiProblem, beginCalls, planSearch, replyTo, runEvents, skipQuestions, stopSearch, takeCall, type LiveRoom, type SearchRequest } from "./api.ts";
import { Meter } from "./meter.ts";
import { askForMic, micProblem, openRoom, speakInto } from "./room.ts";

export type SearchProblem =
  | { kind: "offline" | "busy" | "cap" | "lost" }
  | { kind: "detail"; question: string };
/** Something that didn't work, while the search itself goes on. */
export type Hitch = "mic" | "nomic" | "take" | "answer" | null;

/** Without a room the events are fetched, so a network that blocks WebRTC loses the sound and nothing else. */
const POLL_MS = 1200;
/** Nothing at all from the backend for this long means the search can't be shown any further. */
const LOST_MS = 45_000;
/** Longer than this without a plan, and no worker was free (docs/API.md), or it is stuck. */
const NO_WORKER_MS = 20_000;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Everything one search holds open. Closing it twice is fine. */
class Session {
  open = true;
  runId = "";
  state: RunState = initialState();
  room: Room | null = null;
  mic: MediaStreamTrack | null = null;
  meter: Meter | null = null;
  audio: HTMLMediaElement[] = [];
  /** An answer is on its way to the backend, so the next move is its. */
  replied = false;
  readonly tape = new LevelTape();
  /** The shops the visitor answers for. */
  readonly takes = new Set<string>();

  look: (() => void) | null = null;

  hush() {
    this.mic?.stop();
    this.mic = null;
  }

  leaveRoom() {
    for (const el of this.audio) el.remove();
    this.audio = [];
    const { room } = this;
    this.room = null;
    void room?.disconnect();
  }

  close() {
    this.open = false;
    this.hush();
    this.leaveRoom();
    this.meter?.close();
    this.meter = null;
  }
}

/** One search on the backend, from the plan to the summary. One of its calls can be taken by the visitor. */
export function useSearch() {
  const [status, setStatus] = useState<"idle" | "asking" | "on" | "done">("idle");
  const [problem, setProblem] = useState<SearchProblem | null>(null);
  const [hitch, setHitch] = useState<Hitch>(null);
  const [state, setState] = useState<RunState>(initialState);
  const [clock, setClock] = useState(() => new LiveClock());
  /** Only once there is a voice to measure. */
  const [levels, setLevels] = useState<LevelTape | null>(null);
  const [begun, setBegun] = useState(false);
  /** An answer to the open question is on its way. */
  const [answering, setAnswering] = useState(false);
  /** What was just tapped, until it comes back as an event. `null`: "search anyway". */
  const [reply, setReply] = useState<{ id: string; text: string | null } | null>(null);
  /** The shops the visitor answers for. */
  const [taken, setTaken] = useState<readonly string[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [muffled, setMuffled] = useState(false);
  const [muted, setMuted] = useState(false);
  const quiet = useRef(false);
  const session = useRef<Session | null>(null);
  const enter = useRef<(live: LiveRoom) => Promise<void>>(async () => {});

  useEffect(() => () => session.current?.close(), []);

  /** No search after all: back to the question, with why. */
  const refuse = useCallback((s: Session, why: SearchProblem) => {
    s.close();
    if (session.current !== s) return;
    setStatus("idle");
    setProblem(why);
  }, []);

  const plan = useCallback(async (request: SearchRequest): Promise<void> => {
    session.current?.close();
    const s = new Session();
    session.current = s;
    const time = new LiveClock();
    setClock(time);
    setLevels(null);
    setState(s.state);
    setProblem(null);
    setHitch(null);
    setBegun(false);
    setAnswering(false);
    setReply(null);
    setTaken([]);
    setSpeaking(false);
    setMuffled(false);
    setStatus("asking");
    // Made inside the click, or Safari keeps it silent.
    s.meter = new Meter(s.tape, () => time.now());

    const finish = (why: SearchProblem | null) => {
      if (!s.open) return;
      s.close();
      setMuffled(false);
      setSpeaking(false);
      setProblem(why);
      setStatus("done");
    };
    const take = (events: readonly RunEvent[], late = false) => {
      if (!s.open) return;
      const before = s.state;
      for (const event of events) {
        if (event.run !== s.runId) continue;
        // Fetched events are old by the time they get here and say nothing about the clocks.
        if (!late) time.heard(Date.parse(event.at));
        s.state = reduce(s.state, event);
      }
      if (s.state === before) return;
      setState(s.state);
      if (s.state.questions !== before.questions) {
        s.replied = openQuestion(s.state) === null;
        setReply(null);
      }
      if (!openProposal(s.state)) setAnswering(false);
      // The visitor's own call is over: stop listening at once.
      const was = activeCall(before);
      if (s.mic && was && s.takes.has(was.lead_id) && activeCall(s.state)?.call_id !== was.call_id) {
        s.hush();
        setSpeaking(false);
      }
      if (s.state.ended) finish(null);
    };
    const catchUp = async () => take(await runEvents(s.runId, s.state.events.at(-1)?.seq), true);

    s.look = () => void catchUp().catch(() => {});

    enter.current = async (live) => {
      const room = await openRoom({
        event: (event) => take([event]),
        audio(track, who, el) {
          el.muted = quiet.current;
          s.audio.push(el);
          s.meter?.listen(who, track);
          setLevels(s.tape);
        },
        muffled: setMuffled,
        back: () => void catchUp().catch(() => {}),
        gone(from) { if (s.room === from) s.leaveRoom(); },
      });
      if (!s.open) return;
      s.leaveRoom();
      s.room = room;
      try {
        await room.connect(live.url, live.token);
      } catch (error) {
        // The search goes on without it: the events are fetched instead.
        if (s.room === room) s.leaveRoom();
        console.error("The room could not be joined.", error);
      }
      // Listening first, then the backlog: nothing falls in between, and the reducer drops duplicates.
      await catchUp().catch(() => {});
    };

    try {
      const made = await planSearch(request);
      if (!s.open) return;
      s.runId = made.run_id;
      setStatus("on");
      if (made.live) void enter.current(made.live);
    } catch (error) {
      if (!s.open) return;
      refuse(s, !(error instanceof ApiProblem) ? { kind: "offline" } : error.kind === "detail" ? { kind: "detail", question: error.question } : { kind: error.kind });
      return;
    }

    void (async () => {
      let since = Date.now();
      let heard = since;
      while (s.open) {
        // While a question is open it is the buyer who takes their time.
        if (openQuestion(s.state) && !s.replied) since = Date.now();
        if (!s.state.brief && Date.now() - since > NO_WORKER_MS) return refuse(s, { kind: "offline" });
        // Before the plan is there it is fetched even with a room: a busy worker can write it down and fail to send it.
        if (s.room && s.state.brief) heard = Date.now();
        else {
          try {
            await catchUp();
            heard = Date.now();
          } catch {
            if (Date.now() - heard > LOST_MS) finish({ kind: "lost" });
          }
        }
        await wait(POLL_MS);
      }
    })();
  }, [refuse]);

  const begin = useCallback(() => {
    const s = session.current;
    if (!s?.open) return;
    setBegun(true);
    setProblem(null);
    beginCalls(s.runId).catch((error) => {
      // The calls may have begun all the same; the events will say.
      if (session.current !== s || !s.open || s.state.calls.length > 0) return;
      // Only starting counts towards the day's searches, so this is where they run out.
      if (error instanceof ApiProblem && (error.kind === "cap" || error.kind === "busy")) return refuse(s, { kind: error.kind });
      setBegun(false);
      setProblem({ kind: "offline" });
    });
  }, [refuse]);

  const answer = useCallback((accepted: boolean) => {
    const s = session.current;
    const open = s && openProposal(s.state);
    if (!s?.open || !open) return;
    setAnswering(true);
    setHitch(null);
    // The run moves on when `proposal.answered` arrives, not when this returns.
    answerProposal(s.runId, open.proposal_id, accepted).catch(() => {
      if (session.current !== s) return;
      setAnswering(false);
      setHitch("answer");
    });
  }, []);

  /** Answers the open question. With null, no more of them. */
  const say = useCallback((id: string, answer: { option_id: string; text: string } | { text: string } | null) => {
    const s = session.current;
    if (!s?.open) return;
    setReply({ id, text: answer?.text ?? null });
    setHitch(null);
    s.replied = true;
    (answer === null ? skipQuestions(s.runId) : replyTo(s.runId, id, "option_id" in answer ? { option_id: answer.option_id } : { text: answer.text })).then(
      // Without a room, don't wait for the next look at the events.
      () => s.look?.(),
      () => {
        if (session.current !== s) return;
        s.replied = false;
        setReply(null);
        setHitch("answer");
      },
    );
  }, []);

  /** Asks for the microphone first, so that the permission doesn't use up the ringing. Nothing is sent before `pickUp`. */
  const take = useCallback(async (leadId: string) => {
    const s = session.current;
    if (!s?.open) return;
    setHitch(null);
    try {
      const mic = await askForMic();
      if (!mic) return setHitch("nomic");
      if (!s.open) return mic.stop();
      s.hush();
      s.mic = mic;
      const { live } = await takeCall(s.runId, leadId);
      if (!s.open) return;
      s.takes.add(leadId);
      setTaken([...s.takes]);
      if (live) await enter.current(live);
    } catch (error) {
      s.hush();
      if (session.current === s) setHitch(micProblem(error) ?? "take");
    }
  }, []);

  const pickUp = useCallback(() => {
    const s = session.current;
    if (!s?.open || !s.mic || !s.room) return setHitch("take");
    s.meter?.listen("shop", s.mic);
    setLevels(s.tape);
    setSpeaking(true);
    speakInto(s.room, s.mic).catch(() => {
      setSpeaking(false);
      setHitch("take");
    });
  }, []);

  /** Taking the microphone back is what hanging up means to the agent; the room stays, for the next shops. */
  const hangUp = useCallback(() => {
    const s = session.current;
    if (!s?.mic) return;
    void s.room?.localParticipant.unpublishTrack(s.mic);
    s.hush();
    setSpeaking(false);
  }, []);

  const mute = useCallback((next: boolean) => {
    quiet.current = next;
    setMuted(next);
    for (const el of session.current?.audio ?? []) el.muted = next;
  }, []);
  const unmuffle = useCallback(() => void session.current?.room?.startAudio(), []);

  /** Leaves, and tells the backend not to call anyone else. */
  const leave = useCallback(() => {
    const s = session.current;
    if (s?.open && s.runId) stopSearch(s.runId).catch(() => {});
    s?.close();
    setStatus("idle");
    setProblem(null);
  }, []);

  return { status, problem, hitch, state, clock, levels, begun, answering, reply, taken, speaking, muffled, muted, plan, begin, answer, say, take, pickUp, hangUp, mute, unmuffle, leave };
}

export type LiveSearch = ReturnType<typeof useSearch>;
