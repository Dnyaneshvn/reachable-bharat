"use client";

import type { HasItem } from "@reachable/run";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Mark } from "@/components/Mark.tsx";
import { pieces, plan, reached, spot, type Corner, type Way } from "@/lib/way.ts";
import css from "./Thread.module.css";

/** Three shops of the run on the first screen: the thread below it passes them in the order they were called. */
export interface Tried { seed: string; look: HasItem }

interface Drawn { way: Way; w: number; h: number; stops: (Corner & Tried & { along: number })[]; plans: number[] }

/** Where on the screen the light keeps level with the reader's eye. */
const EYE = 0.66;
/** Higher on a phone, where the answer needs the room under it. As `--eye` in Hello.module.css. */
const eye = () => (innerWidth < 760 ? 0.56 : EYE);
const GRAINS = 9;

/**
 * The call from the first screen, going on down the page. It moves only when the reader does, turns corners like a
 * street, goes into the map of "How a search runs" and out again, over the score of the test call, along the plans, and ends at the button.
 * Decoration for what the page says anyway, so it is hidden from screen readers.
 */
export function Thread({ tried, waiting, onPlans, children }: { tried: readonly Tried[]; waiting: boolean; onPlans(lit: number): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [passed, setPassed] = useState(0);
  // The greetings are ringing: the light gets as far as them and no further until somebody answers.
  const held = useRef(waiting);
  held.current = waiting;
  const go = useRef<() => void>(() => {});
  useEffect(() => { if (!waiting) go.current(); }, [waiting]);

  useEffect(() => {
    const host = box.current!;
    const measure = () => setDrawn(layout(host, tried));
    const watch = new ResizeObserver(measure);
    watch.observe(host);
    return () => watch.disconnect();
  }, [tried]);

  useEffect(() => {
    if (!drawn || !svg.current) return;
    const { way, stops, plans } = drawn;
    const all = way.along.at(-1)!;
    const lines = [...svg.current.querySelectorAll<SVGPathElement>("[data-lit]")];
    const grains = [...svg.current.querySelectorAll<SVGCircleElement>("circle")];
    const parts = pieces(way);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // At the very bottom it has arrived, however tall the screen.
    const free = () => (calm || scrollY + innerHeight > document.documentElement.scrollHeight - 4 ? all : reached(way, scrollY + innerHeight * eye() - (host.getBoundingClientRect().top + scrollY)));
    const host = box.current!;
    const goal = () => {
      const hello = held.current && host.querySelector("[data-way=hello]");
      if (!hello) return free();
      const end = hello.getBoundingClientRect().bottom - host.getBoundingClientRect().top - innerHeight * (1 - eye());
      return Math.min(free(), reached(way, end));
    };
    // The head, and grains that each run after the one in front.
    const at = Array.from({ length: GRAINS }, goal);
    let raf = 0;
    let last = 0;
    let count = -1;
    let lit = -1;
    const show = () => {
      const head = at[0]!;
      for (const [i, p] of parts.entries()) {
        const left = String(Math.round(Math.min(p.length, Math.max(0, p.from + p.length - head))));
        for (const el of [lines[i * 2]!, lines[i * 2 + 1]!]) if (el.style.strokeDashoffset !== left) el.style.strokeDashoffset = left;
      }
      for (const [i, el] of grains.entries()) {
        const { x, y } = spot(way, at[i]!);
        el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        // Caught up, they are one light. At either end there is nothing on its way.
        el.style.opacity = head < 1 || head > all - 1 ? "0" : i === 0 ? "1" : String(Math.min(1, (at[i - 1]! - at[i]!) ** 2 / 60) * (1 - i / GRAINS));
      }
      const n = stops.filter((s) => head >= s.along - 1).length;
      if (n !== count) setPassed((count = n));
      const m = plans.filter((along) => head >= along).length;
      if (m !== lit) onPlans((lit = m));
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      const to = goal();
      let moving = false;
      at.forEach((v, i) => {
        const aim = i === 0 ? to : at[i - 1]!;
        const next = aim + (v - aim) * Math.exp(-dt * (i === 0 ? 9 : 26));
        at[i] = Math.abs(aim - next) < 0.4 ? aim : next;
        moving ||= at[i] !== aim || v !== at[i];
      });
      show();
      raf = moving ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    show();
    go.current = calm ? () => { at.fill(goal()); show(); } : wake;
    if (calm) return;
    addEventListener("scroll", wake, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", wake);
    };
  }, [drawn, onPlans]);

  return (
    <div ref={box} className={css.below}>
      {drawn && (
        <div className={css.thread} aria-hidden="true" data-found={passed === drawn.stops.length || undefined}>
          <svg ref={svg} width={drawn.w} height={drawn.h}>
            {pieces(drawn.way).map(({ d, length }, i) => (
              <g key={i}>
                <path d={d} className={css.road} />
                {(["halo", "light"] as const).map((k) => <path key={k} d={d} data-lit className={css[k]} strokeDasharray={`${Math.ceil(length)} ${Math.ceil(length) + 2}`} strokeDashoffset={Math.ceil(length)} />)}
              </g>
            ))}
            {Array.from({ length: GRAINS }, (_, i) => <circle key={i} r={i === 0 ? 3.5 : 2.4 - i * 0.14} className={i === 0 ? css.head : css.grain} style={{ opacity: 0 }} />)}
          </svg>
          {drawn.stops.map((s, i) => (
            <div key={s.seed} className={css.stop} style={{ left: s.x, top: s.y }} data-look={s.look} data-on={i < passed || undefined}>
              {i < passed && <><i /><Mark seed={s.seed} look={s.look} draw /></>}
            </div>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

/** Finds the page's own landmarks and runs the way between them, through the empty parts only. */
function layout(host: HTMLElement, tried: readonly Tried[]): Drawn | null {
  const home = host.getBoundingClientRect();
  const find = (css: string) => {
    const r = host.querySelector(css)?.getBoundingClientRect();
    return r && { left: r.left - home.left, right: r.right - home.left, top: r.top - home.top, bottom: r.bottom - home.top };
  };
  const [one, two, search, three, four, five, plans, goal] = ["[data-label='1']", "[data-label='2']", "[data-way=search]", "[data-label='3']", "[data-label='4']", "[data-label='5']", "[data-way=plans]", "[data-way=goal] a"].map(find);
  if (!one || !two || !search || !three || !four || !five || !plans || !goal) return null;
  const w = home.width;
  const phone = w < 760;
  const lane = one.left * (phone ? 0.35 : 0.44);
  const [left, right] = [lane, w - lane];
  const gap = phone ? 34 : 64;
  // The map has its own half of a wide page. A phone has it on top of the words, so there the way stays outside.
  const into = phone ? right : w * 0.74;
  const mid = (r: { top: number; bottom: number }) => (r.top + r.bottom) / 2;
  const mark = phone ? 0 : 34;
  const end = { x: goal.right + (w - goal.right > 130 && !phone ? 20 + mark : 0), y: mid(goal) };
  const stops = [{ x: left, y: mid(one) }, { x: left, y: mid(three) }, end];
  const corners: Corner[] = [
    // On a wide page the greetings are on its left and the first line of the call on its right. A phone has no room between.
    ...(phone ? [{ x: w * 0.5, y: 0 }, { x: w * 0.5, y: gap }, { x: left, y: gap }] : [{ x: w * 0.62, y: 0 }, { x: w * 0.62, y: one.top - gap }, { x: left, y: one.top - gap }]),
    { x: left, y: two.top - gap }, { x: right, y: two.top - gap },
    ...(phone ? [] : [{ x: right, y: search.top - 36 }, { x: into, y: search.top - 36 }]),
    { x: into, y: three.top - gap }, { x: left, y: three.top - gap },
    { x: left, y: four.top - gap }, { x: right, y: four.top - gap },
    { x: right, y: five.top - gap }, { x: left, y: five.top - gap },
    // Along the top of the plans. On a phone they are under each other, and it goes down beside them.
    ...(phone ? [{ x: left, y: plans.bottom }, { x: right, y: plans.bottom }] : [{ x: left, y: plans.top }, { x: right, y: plans.top }]),
    { x: right, y: end.y }, { x: end.x + mark, y: end.y },
  ];
  const way = plan(corners, phone ? 12 : 26);
  const along = (s: Corner) => {
    const i = way.points.findIndex((p, k) => k > 0 && Math.abs(p.x - s.x) < 1 && p.y >= s.y);
    return i < 0 ? way.along.at(-1)! : way.along[i]! - (way.points[i]!.y - s.y);
  };
  // Where it passes each plan's mark, or on a phone its first line.
  const lights = [...host.querySelectorAll("[data-way=plans] > li")].map((li) => {
    const r = li.getBoundingClientRect();
    if (phone) return along({ x: left, y: r.top - home.top + 70 });
    const x = r.left - home.left + 8;
    const i = way.points.findIndex((p, k) => k > 0 && p.x >= x && Math.abs(p.y - plans.top) < 1 && Math.abs(way.points[k - 1]!.y - plans.top) < 1);
    return i < 0 ? 0 : way.along[i]! - (way.points[i]!.x - x);
  });
  return {
    way, w, h: home.height, plans: lights,
    stops: stops.flatMap((s, i) => (tried[i] ? [{ ...s, ...tried[i], along: i === 2 ? way.along.at(-1)! : along(s) }] : [])),
  };
}
