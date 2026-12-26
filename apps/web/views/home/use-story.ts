"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { eventsAt, type Step } from "@/lib/run/story.ts";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Follows the reader: which step they are on, and how many of its events they have scrolled past. Nothing here runs
 * on its own, so the scene rests when the hand does. With reduced motion each step shows its last frame.
 */
export function useSteps(steps: readonly Step[]): [RefObject<HTMLOListElement | null>, { step: number; count: number }] {
  const list = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState({ step: 0, count: steps[0]!.from });
  useEffect(() => {
    let raf = 0;
    const look = () => {
      raf = 0;
      // Phones have the map on top, so a step starts lower down.
      const line = innerHeight * (innerWidth < 760 ? 0.86 : 0.7);
      const boxes = [...(list.current?.children ?? [])].map((el) => el.getBoundingClientRect());
      const step = Math.max(0, boxes.findLastIndex((b) => b.top < line));
      const box = boxes[step];
      if (!box) return;
      const count = eventsAt(steps[step]!, calm() ? 1 : (line - box.top) / (box.height * 0.72));
      setAt((was) => (was.step === step && was.count === count ? was : { step, count }));
    };
    const ask = () => { raf ||= requestAnimationFrame(look); };
    look();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
    };
  }, [steps]);
  return [list, at];
}

/** Whether an element is on screen, or within `margin` of it. */
export function useOnScreen(ref: RefObject<HTMLElement | null>, margin = "0px", first = false): boolean {
  const [on, setOn] = useState(first);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(([e]) => setOn(e!.isIntersecting), { rootMargin: margin });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref, margin]);
  return on;
}

const onTurn = (f: () => void) => { document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); };
/** This tab is the one being looked at. */
export const useFront = () => useSyncExternalStore(onTurn, () => document.visibilityState === "visible", () => true);

/** Marks an element `data-wait` until it is scrolled to. Without JavaScript, or if it is already in view, it is simply there. */
export function useArrival<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm() || el.getBoundingClientRect().top < innerHeight) return;
    el.dataset.wait = "";
    const watch = new IntersectionObserver(([e]) => {
      if (!e!.isIntersecting) return;
      delete el.dataset.wait;
      watch.disconnect();
    }, { rootMargin: "0px 0px -30% 0px" });
    watch.observe(el);
    return () => { watch.disconnect(); delete el.dataset.wait; };
  }, []);
  return ref;
}
