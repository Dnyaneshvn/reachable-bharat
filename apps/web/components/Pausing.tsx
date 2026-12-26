import css from "./Pausing.module.css";

/** Waiting, the way the town does it: a thread goes out, stops half way, and a mark there stays half drawn. */
export function Pausing({ children }: { children: string }) {
  return (
    <div role="status" className={css.pausing}>
      <svg viewBox="0 0 240 44" aria-hidden="true">
        <rect x="0" y="18.5" width="7" height="7" />
        <path className={css.way} d="M7 22H240" />
        <path className={css.thread} pathLength={1} d="M7 22H150" />
        <path className={css.mark} pathLength={1} d="M168 6a16 16 0 0 1 0 32M168 12a10 10 0 0 1 0 20M168 6c6 5 6 27 0 32" />
      </svg>
      <p>{children}</p>
    </div>
  );
}
