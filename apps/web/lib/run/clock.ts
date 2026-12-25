/** The run's own time, in ms since the epoch. Canvases read it every frame, so it lives outside React state. */
export interface Clock {
  now(): number;
  readonly speed: number;
}

/** A recording's clock: it can stop, run fast, and never gets ahead of the next event. */
export class RunClock implements Clock {
  #at = 0;
  #since = 0;
  #limit = Infinity;
  #speed = 1;
  #running = false;

  now(): number {
    if (!this.#running) return this.#at;
    return Math.min(this.#limit, this.#at + (performance.now() - this.#since) * this.#speed);
  }

  /** It is now `at`. `next` is when the following event is due: time can't run past it. */
  mark(at: number, next = Infinity) {
    this.#at = at;
    this.#since = performance.now();
    this.#limit = Math.max(at, next);
  }

  set(change: { speed?: number; running?: boolean }) {
    this.#at = this.now();
    this.#since = performance.now();
    this.#speed = change.speed ?? this.#speed;
    this.#running = change.running ?? this.#running;
  }

  get speed() {
    return this.#speed;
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
