/** The run's own time, in ms since the epoch. Canvases read it every frame, so it lives outside React state. */
export interface Clock {
  now(): number;
  readonly speed: number;
}

/** How fast the run goes at time `t`, and until when that holds. `until` is always after `t`. */
export type Pace = (t: number) => { rate: number; until: number };

/** A recording's clock: it can stop, run fast in some stretches, and never gets ahead of the next event. */
export class RunClock implements Clock {
  #at = 0;
  #since = 0;
  #limit = Infinity;
  #pace: Pace = () => ({ rate: 1, until: Infinity });
  #running = false;

  now(): number {
    return Math.min(this.#limit, this.free());
  }

  /** The time without waiting for an event that is a few ms late. Sound follows this one. */
  free(): number {
    if (!this.#running) return this.#at;
    let at = this.#at;
    let left = performance.now() - this.#since;
    for (;;) {
      const { rate, until } = this.#pace(at);
      const room = (until - at) / rate;
      if (left < room) return at + left * rate;
      left -= room;
      at = until;
    }
  }

  /** Real ms until the run gets to `to`. */
  until(to: number): number {
    let at = this.free();
    let ms = 0;
    while (at < to) {
      const { rate, until } = this.#pace(at);
      const end = Math.min(until, to);
      ms += (end - at) / rate;
      at = end;
    }
    return ms;
  }

  /** It is now `at`. `next` is when the following event is due: time can't run past it. */
  mark(at: number, next = Infinity) {
    this.#at = at;
    this.#since = performance.now();
    this.#limit = Math.max(at, next);
  }

  /** An event was shown, and the following one is due at `next`. Doesn't touch the time, so lateness never adds up. */
  expect(next: number) {
    this.#limit = Math.max(this.#limit, next);
  }

  set(change: { pace?: Pace; running?: boolean }) {
    // A stopped clock stands on what has been shown; a running one goes on where it is.
    this.#at = change.running === false ? this.now() : this.free();
    this.#since = performance.now();
    this.#pace = change.pace ?? this.#pace;
    this.#running = change.running ?? this.#running;
  }

  get speed() {
    return this.#pace(this.now()).rate;
  }
}

/** A live call's clock: this device's time, shifted to the agent's. */
export class LiveClock implements Clock {
  readonly speed = 1;
  #behind = Infinity;

  now(): number {
    return Date.now() - (this.#behind === Infinity ? 0 : this.#behind);
  }

  /** The event that got here quickest gives the best guess of the difference between the two clocks. */
  heard(at: number) {
    this.#behind = Math.min(this.#behind, Date.now() - at);
  }
}
