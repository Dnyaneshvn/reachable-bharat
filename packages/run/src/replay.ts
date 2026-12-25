import type { RunEvent } from "./types";

/** Parses a recorded run (one event per line). Throws with the line number on malformed JSON. */
export function parseJsonl(text: string): RunEvent[] {
  return text.split("\n").flatMap((line, i) => {
    if (line.trim() === "") return [];
    try {
      return [JSON.parse(line) as RunEvent];
    } catch (cause) {
      throw new Error(`Line ${i + 1} is not valid JSON`, { cause });
    }
  });
}

export interface PlayOptions {
  /** 1 is real time, 2 is twice as fast. Default 1. */
  speed?: number;
  onEvent: (event: RunEvent) => void;
  /** Called once, after the last event. Not called if the player is stopped. */
  onEnd?: () => void;
}

export interface Player {
  pause(): void;
  resume(): void;
  setSpeed(speed: number): void;
  /** Final. Call it on unmount. */
  stop(): void;
}

/**
 * Replays events with the gaps between their `at` times. The first event arrives on the next tick, so the
 * caller already holds the player by then.
 */
export function play(events: readonly RunEvent[], options: PlayOptions): Player {
  const queue = events.toSorted((a, b) => a.seq - b.seq);
  const start = queue[0] ? Date.parse(queue[0].at) : 0;
  let speed = checked(options.speed ?? 1);
  let next = 0;
  /** Position in the recording, in ms, as of `since` on the wall clock. */
  let position = 0;
  let since = Date.now();
  let running = true;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const sync = () => {
    const now = Date.now();
    if (running) position += (now - since) * speed;
    since = now;
  };

  const schedule = () => {
    clearTimeout(timer);
    if (!running || finished) return;
    const event = queue[next];
    const wait = event ? (Date.parse(event.at) - start - position) / speed : 0;
    timer = setTimeout(tick, Math.max(0, wait));
  };

  // One event per tick, so a handler that pauses or stops takes effect before the next event.
  const tick = () => {
    const event = queue[next];
    if (!event) {
      finished = true;
      options.onEnd?.();
      return;
    }
    sync();
    // Timers fire late, never early. Snap forward only, so lateness doesn't add up over a run.
    position = Math.max(position, Date.parse(event.at) - start);
    next += 1;
    options.onEvent(event);
    schedule();
  };

  schedule();

  return {
    pause() {
      sync();
      running = false;
      clearTimeout(timer);
    },
    resume() {
      sync();
      running = true;
      schedule();
    },
    setSpeed(value) {
      sync();
      speed = checked(value);
      schedule();
    },
    stop() {
      finished = true;
      clearTimeout(timer);
    },
  };
}

function checked(speed: number): number {
  if (!(speed > 0 && Number.isFinite(speed))) throw new RangeError(`speed must be above 0, got ${speed}`);
  return speed;
}
