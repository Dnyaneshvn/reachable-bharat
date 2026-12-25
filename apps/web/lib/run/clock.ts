/** The run's own time. Canvases read it every frame, so it lives outside React state. */
export class RunClock {
  #at = 0;
  #since = 0;
  #limit = Infinity;
  #speed = 1;
  #running = false;

  /** ms since the epoch, on the recording's clock. */
  now(): number {
    if (!this.#running) return this.#at;
    return Math.min(this.#limit, this.#at + (performance.now() - this.#since) * this.#speed);
  }

  /** An event happened at `at`. `next` is when the following one is due: time can't run past it. */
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

  get running() {
    return this.#running;
  }

  get speed() {
    return this.#speed;
  }
}
