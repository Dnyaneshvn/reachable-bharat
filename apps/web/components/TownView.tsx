"use client";

import { leads, type RunState, type Speaker } from "@reachable/run";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import { loadRegion, loadTown, type PlaceName } from "@/lib/map/load.ts";
import { sceneModel, type SceneModel } from "@/scene/model.ts";
import { arrange, type Before, type Box, type Layout, type Size } from "@/scene/labels.ts";
import type { Shot, Town } from "@/scene/town.ts";
import { ShopName } from "./ShopName.tsx";
import css from "./TownView.module.css";

interface Props {
  state: RunState;
  speaking: Speaker | null;
  /** Where the camera should look, given what is on the map and whether this is a phone. */
  frame(model: SceneModel, phone: boolean): Shot;
  /** The buyer is deciding: drain the colour and draw nothing new. */
  held?: boolean;
  /** Nobody can see it, so it draws nothing. */
  asleep?: boolean;
  /** Drain the colour, but let the scene settle. */
  dim?: boolean;
  /** Let light run along a ringing thread. Fixed once the map has started. */
  flow?: boolean;
  /** Load the road to Baramati and the town at the end of it. */
  wide?: boolean;
  still: boolean;
  /** The landing's opening picture, shown until the map is ready. */
  poster?: boolean;
  /** What to call the place the calls are for. "You", unless the reader is playing someone else. */
  origin?: string;
  t: Translate;
}

const calmQuery = "(prefers-reduced-motion: reduce)";
const isPhone = (width: number) => width < 760;

export function TownView({ state, speaking, frame, held = false, asleep = false, dim = false, flow = true, wide = false, still, poster = false, origin, t }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const sizes = useRef(new Map<string, Size>());
  const over = useRef<Box[] | null>(null);
  const before = useRef<Before>(new Map());
  const seen = useRef<Layout | null>(null);
  const [town, setTown] = useState<Town | null>(null);
  const [places, setPlaces] = useState<PlaceName[]>([]);
  const model = useMemo(() => sceneModel(state, speaking), [state, speaking]);
  const now = useRef({ model, frame });
  now.current = { model, frame };
  const stop = held || asleep;

  const putLabels = useCallback(() => {
    const layout = seen.current;
    if (!layout) return;
    for (const [id, el] of labels.current) {
      if (!sizes.current.has(id)) sizes.current.set(id, measure(el));
    }
    over.current ??= overMap(box.current!);
    const placed = arrange(layout, sizes.current, before.current, over.current);
    const anchors = new Map([["origin", layout.origin], ...layout.shops.map((s) => [s.id, s] as const)]);
    for (const [id, el] of labels.current) {
      const spot = placed.get(id);
      const at = anchors.get(id) ?? spot;
      const text = el.lastElementChild as HTMLElement;
      // A shop's square stays when there is no room for its name.
      el.style.visibility = at ? "visible" : "hidden";
      text.style.visibility = spot ? "" : "hidden";
      if (!at) continue;
      el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      if (spot) text.style.transform = `translate(${(spot.x - at.x).toFixed(1)}px, ${(spot.y - at.y).toFixed(1)}px)`;
      el.style.setProperty("--x", `${at.x.toFixed(1)}px`);
      el.style.setProperty("--w", `${layout.w}px`);
    }
  }, []);

  // New words, a new language or a bigger name: measure again. The map may be holding still, so don't wait for a frame.
  useLayoutEffect(() => {
    sizes.current.clear();
    over.current = null;
    putLabels();
  });
  useEffect(() => {
    const again = () => {
      sizes.current.clear();
      over.current = null;
      putLabels();
    };
    document.fonts.addEventListener("loadingdone", again);
    return () => document.fonts.removeEventListener("loadingdone", again);
  }, [putLabels]);

  // The page paints first, with the poster. three.js and the map come after.
  useEffect(() => {
    let gone = false;
    let made: Town | null = null;
    const start = async () => {
      const [{ Town }, data] = await Promise.all([import("@/scene/town.ts"), loadTown("phaltan")]);
      const el = canvas.current;
      const host = box.current;
      if (gone || !el || !host) return;
      made = new Town(el, {
        town: data,
        detail: isPhone(host.clientWidth) ? 4200 : 7000,
        calm: still || matchMedia(calmQuery).matches,
        flow,
        onLayout(layout) {
          seen.current = layout;
          putLabels();
        },
      });
      const shot = (active: string | null) =>
        now.current.frame({ ...now.current.model, active }, isPhone(host.clientWidth));
      const fit = () => {
        over.current = null;
        made?.resize(host.clientWidth, host.clientHeight);
        made?.open(shot(now.current.model.active));
      };
      made.resize(host.clientWidth, host.clientHeight);
      made.open(shot(null));
      made.sync(now.current.model);
      observer = new ResizeObserver(fit);
      observer.observe(host);
      setTown(made);
    };
    let observer: ResizeObserver | undefined;
    const failed = (error: unknown) => console.error("The map could not start; the poster stays.", error);
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
    const handle = idle(() => void start().catch(failed), { timeout: 1500 });
    return () => {
      gone = true;
      (window.cancelIdleCallback ?? clearTimeout)(handle);
      observer?.disconnect();
      made?.dispose();
    };
  }, [still, flow, putLabels]);

  useEffect(() => {
    if (!town || !wide) return;
    let gone = false;
    void Promise.all([loadRegion(), loadTown("baramati")]).then(([region, baramati]) => {
      if (gone) return;
      // Villages without a Marathi name in OpenStreetMap are left out rather than shown in the wrong script.
      const named = region.places.filter((p) => p.town || p.mr);
      setPlaces(named);
      town.addRegion({ ...region, places: named });
      town.addTown(baramati);
    }).catch((error: unknown) => console.error("The road to Baramati could not load.", error));
    return () => { gone = true; };
  }, [town, wide]);

  useEffect(() => {
    if (!town) return;
    // Order matters: take in the last event before holding, and let go before moving on.
    if (!stop) town.hold(false);
    town.sync(model);
    town.look(frame(model, isPhone(box.current?.clientWidth ?? 0)));
    if (stop) town.hold(true);
  }, [town, model, frame, stop]);

  const place = state.started?.origin.name ?? "";
  const name = (id: string | null) => {
    const lead = state.leads.find((l) => l.lead_id === id);
    return lead ? shopName(lead.shop, t.lang) : "";
  };
  const label = (id: string) => (el: HTMLElement | null) => {
    if (el) labels.current.set(id, el);
    else labels.current.delete(id);
  };

  return (
    <div ref={box} className={css.town} data-held={held || dim || undefined} data-ready={town ? "" : undefined}>
      {poster && <picture>
        <source media="(max-width: 759px)" srcSet="/map/poster-phone.webp" />
        <img className={css.poster} src="/map/poster.webp" alt="" fetchPriority="high" />
      </picture>}
      <canvas ref={canvas} className={css.canvas} role="img" aria-label={t("map.label", { place: townName(place, t.lang) })} />
      <ul className={css.labels}>
        <li ref={label("origin")} className={css.you}><i /><span>{origin ?? t("map.you")}</span></li>
        {places.map((p, i) => (
          <li key={`place-${i}`} ref={label(`place-${i}`)} className={css.place} data-town={p.town || undefined}><span>{p.town ? townName(p.en, t.lang) : p[t.lang] ?? p.en}</span></li>
        ))}
        {leads(state).map((lead) => {
          const shop = model.shops.find((s) => s.id === lead.lead_id)!;
          return (
            <li key={lead.lead_id} ref={label(lead.lead_id)} className={css.shop} data-state={shop.state} data-approx={shop.approx || undefined}>
              <i />
              <span><ShopName shop={lead.shop} lang={t.lang} />{shop.approx && <span className="sr-only"> ({t("map.approx")})</span>}</span>
            </li>
          );
        })}
        {model.threads.filter((r) => r.kind === "referral").map((r) => (
          <li key={r.id} ref={label(r.id)} className={css.referral}>
            <Referral from={name(r.from)} to={name(r.to)} t={t} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Whatever beside the map is marked `data-over-map`: names must not run under it. */
function overMap(host: HTMLElement): Box[] {
  const { left, top } = host.getBoundingClientRect();
  return [...(host.parentElement?.querySelectorAll("[data-over-map]") ?? [])].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - left + r.width / 2, y: r.top - top + r.height / 2, w: r.width, h: r.height };
  });
}

/** A label's size without its opened part, so opening one doesn't push the others around. */
function measure(el: HTMLElement): Size {
  const text = el.lastElementChild as HTMLElement;
  const word = text.querySelector("b");
  return word ? { w: word.offsetWidth + (text.offsetWidth - text.clientWidth) + 2 * parseFloat(getComputedStyle(text).paddingLeft), h: text.offsetHeight } : { w: text.offsetWidth, h: text.offsetHeight };
}

/** One shop sent us to another. Hover, focus or tap says which. */
function Referral({ from, to, t }: { from: string; to: string; t: Translate }) {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}>
      <b>{t("map.referred")}</b>
      <span className={css.pair}>{from} <i aria-label={t("map.sentTo")} role="img">→</i> {to}</span>
    </button>
  );
}

/** Required wherever the map shows (ODbL). Each frame places it on a part of the map nothing covers. */
export function MapCredit({ className }: { className?: string | undefined }) {
  return (
    <p data-over-map className={[css.credit, className].filter(Boolean).join(" ")} lang="en">
      <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      {" · "}
      <a href="https://github.com/microsoft/GlobalMLBuildingFootprints">Buildings: Microsoft, ODbL</a>
    </p>
  );
}
