"use client";

import { leads, type RunState, type Speaker } from "@reachable/run";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import { loadRegion, loadTown, loadWeb, type PlaceName } from "@/lib/map/load.ts";
import { sceneModel, type SceneModel } from "@/scene/model.ts";
import { arrange, type Before, type Box, type Layout, type Size } from "@/scene/labels.ts";
import type { Hosted } from "@/scene/host.tsx";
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
  /** The landing: a picture until the map is ready, then calls along the streets, and a camera that follows the mouse. */
  hero?: boolean;
  /** Another picture to wait behind than the landing's: `/map/<name>.webp` and `<name>-phone.webp`. */
  picture?: string;
  /** Come down from orbit first. A number holds there, that many seconds in. */
  fall?: boolean | number;
  /** The camera is down, or was never up. Also called if the map can't start. */
  onArrive?(): void;
  /** What to call the place the calls are for. "You", unless the reader is playing someone else. */
  origin?: string;
  t: Translate;
}

const calmQuery = "(prefers-reduced-motion: reduce)";
const isPhone = (width: number) => width < 760;
/** Once is enough: whoever comes back from another page finds the town as they left it. */
let fallen = false;

export function TownView({ state, speaking, frame, held = false, asleep = false, dim = false, flow = true, wide = false, still, hero = false, picture = "poster", fall = false, onArrive, origin, t }: Props) {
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
  const now = useRef({ model, frame, onArrive });
  now.current = { model, frame, onArrive };
  const [night, setNight] = useState(fall !== false && !(fall === true && fallen));
  const [falling, setFalling] = useState(night);
  const stop = held || asleep;

  const putLabels = useCallback(() => {
    const layout = seen.current;
    // Leaving the page, a last call can come after the map is gone.
    if (!layout || !box.current) return;
    for (const [id, el] of labels.current) {
      if (!sizes.current.has(id)) sizes.current.set(id, measure(el));
    }
    over.current ??= overMap(box.current);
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
    let made: Hosted | null = null;
    const arrive = () => {
      fallen = true;
      setFalling(false);
      now.current.onArrive?.();
    };
    const start = async () => {
      const calm = still || matchMedia(calmQuery).matches;
      // Whoever opens the page further down isn't here for the flight.
      const falls = typeof fall === "number" || (fall && !calm && !fallen && scrollY < 40);
      const [scene, data, globe, web] = await Promise.all([
        import("@/scene/host.tsx"), loadTown("phaltan"),
        falls ? import("@/scene/globe.ts").then(({ Globe }) => Globe.load()) : null,
        hero ? loadWeb() : null,
      ]);
      const el = canvas.current;
      const host = box.current;
      if (gone || !el || !host) return globe?.dispose();
      const phone = isPhone(host.clientWidth);
      made = await scene.host(el, host.clientWidth, host.clientHeight, {
        town: data,
        detail: phone ? 4200 : 7000,
        calm,
        flow,
        hero: hero ? { lite: phone || matchMedia("(pointer: coarse)").matches, roads: new scene.Roads(data) } : undefined,
        onArrive: arrive,
        onLayout(layout) {
          seen.current = layout;
          putLabels();
        },
      });
      if (gone) return made.close();
      const { town } = made;
      const shot = (active: string | null) =>
        now.current.frame({ ...now.current.model, active }, isPhone(host.clientWidth));
      const fit = () => {
        over.current = null;
        made?.resize(host.clientWidth, host.clientHeight);
        town.open(shot(now.current.model.active));
      };
      if (globe && web) town.addSky(globe, web);
      town.open(shot(null));
      town.sync(now.current.model);
      await town.ready();
      if (gone) return made.close();
      if (falls) town.fall(typeof fall === "number" ? fall : undefined);
      else arrive();
      observer = new ResizeObserver(fit);
      observer.observe(host);
      setTown(town);
    };
    let observer: ResizeObserver | undefined;
    const failed = (error: unknown) => {
      console.error("The map could not start; the picture of the town stays.", error);
      if (gone) return;
      setNight(false);
      arrive();
    };
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
    const handle = idle(() => void start().catch(failed), { timeout: 1500 });
    return () => {
      gone = true;
      (window.cancelIdleCallback ?? clearTimeout)(handle);
      observer?.disconnect();
      made?.close();
    };
  }, [still, flow, hero, fall, putLabels]);

  // Anything the visitor does means: enough of the flight.
  useEffect(() => {
    if (!town || !falling || typeof fall === "number") return;
    const skip = () => town.skip();
    const on = ["pointerdown", "keydown", "wheel", "touchmove", "scroll"] as const;
    for (const e of on) addEventListener(e, skip, { passive: true });
    return () => { for (const e of on) removeEventListener(e, skip); };
  }, [town, falling, fall]);

  useEffect(() => {
    if (!town || !hero || still) return;
    const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const lean = (e: PointerEvent) => town.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const lift = () => {
      // The last scroll of a page can come after it has gone.
      const host = box.current;
      if (!host) return;
      const part = Math.min(1, Math.max(0, scrollY / host.clientHeight));
      host.style.setProperty("--gone", part.toFixed(3));
      town.lift(part);
    };
    lift();
    if (mouse) addEventListener("pointermove", lean, { passive: true });
    addEventListener("scroll", lift, { passive: true });
    return () => {
      removeEventListener("pointermove", lean);
      removeEventListener("scroll", lift);
    };
  }, [town, hero, still]);

  useEffect(() => {
    if (!town || !wide) return;
    let gone = false;
    void Promise.all([loadRegion(), loadTown("baramati"), import("@/scene/host.tsx")]).then(([region, baramati, { Roads }]) => {
      if (gone) return;
      if (hero) town.addFarRoads(new Roads(region));
      // Villages without a Marathi name in OpenStreetMap are left out rather than shown in the wrong script.
      const named = region.places.filter((p) => p.town || p.mr);
      setPlaces(named);
      town.addRegion({ ...region, places: named });
      void town.addTown(baramati);
    }).catch((error: unknown) => console.error("The road to Baramati could not load.", error));
    return () => { gone = true; };
  }, [town, wide, hero]);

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
    <div ref={box} className={css.town} data-held={held || dim || undefined} data-ready={town ? "" : undefined} data-falling={falling || undefined}>
      {hero && <picture>
        {night && <source media="(prefers-reduced-motion: reduce) and (max-width: 759px)" srcSet="/map/poster-phone.webp" />}
        {night && <source media="(prefers-reduced-motion: reduce)" srcSet="/map/poster.webp" />}
        <source media="(max-width: 759px)" srcSet={`/map/${night ? "night" : picture}-phone.webp`} />
        <img className={css.poster} src={`/map/${night ? "night" : picture}.webp`} alt="" fetchPriority="high" />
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
export function MapCredit({ className, night = false }: { className?: string | undefined; night?: boolean }) {
  return (
    <p data-over-map className={[css.credit, className].filter(Boolean).join(" ")} lang="en">
      <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      {" · "}
      <a href="https://github.com/microsoft/GlobalMLBuildingFootprints">Buildings: Microsoft, ODbL</a>
      {night && <>{" · "}<a href="https://earthobservatory.nasa.gov/features/NightLights">Night lights: NASA Earth Observatory</a></>}
    </p>
  );
}
