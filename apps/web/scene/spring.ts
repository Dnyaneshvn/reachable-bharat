import type { SpringSpec } from "@/lib/tokens.ts";

/** A value that follows its target. Steps of any length are exact, so slow phones don't overshoot. */
export class Follow {
  value: number;
  target: number;
  #velocity = 0;

  /** `rest`: how close counts as arrived, in the value's own unit. */
  constructor(value: number, private spec: SpringSpec, private rest?: number) {
    this.value = value;
    this.target = value;
  }

  /** Critically damped. Returns true while still moving. */
  step(dt: number): boolean {
    const w = this.spec.omega;
    const gap = this.value - this.target;
    const push = (this.#velocity + w * gap) * dt;
    const decay = Math.exp(-w * dt);
    this.value = this.target + (gap + push) * decay;
    this.#velocity = (this.#velocity - w * push) * decay;
    if (Math.abs(this.value - this.target) + Math.abs(this.#velocity) > (this.rest ?? 1e-3 * (1 + Math.abs(this.target)))) return true;
    this.jump();
    return false;
  }

  jump(to = this.target) {
    this.value = this.target = to;
    this.#velocity = 0;
  }
}
