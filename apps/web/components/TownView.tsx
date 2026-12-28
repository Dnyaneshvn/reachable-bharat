"use client";

import { leads, type RunState, type Speaker } from "@reachable/run";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import { project } from "@/lib/map/project.ts";
import { inScene, NO_STREETS } from "@/lib/map/area.ts";
import { loadRegion, loadTown, loadWeb, webOf, type PlaceName, type TownData } from "@/lib/map/load.ts";
import { MAPPED, PUNE_AREAS, TOWN_REACH, townAt, type TownId } from "@/lib/map/towns.ts";
import { markSeed } from "@/scene/model.ts";
import { sceneModel, type SceneModel } from "@/scene/model.ts";
import { arrange, type Before, type Box, type Layout, type Size } from "@/scene/labels.ts";
import type { Hosted } from "@/scene/host.tsx";
import type { Shot, Town } from "@/scene/town.ts";
import { ShopName } from "./ShopName.tsx";
import css from "./TownView.module.css";

interface Props {
  state: RunState;
  real?: SceneModel | undefined;
  /** Shops are being looked for round the place: a pass of light goes out from it. */
  looking?: boolean | undefined;
  speaking: Speaker | null;
  /** How loud they are, 0 to 1, read every frame. The light on the thread goes with it. */
  loud?: (() => number) | null;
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
  /** The town the search starts in, where there is no `sky` to say so. Fixed once the map has started. */
  start?: TownId;
  still: boolean;
  /** The landing: a picture until the map is ready, then calls along the streets, and a camera that follows the mouse. */
  hero?: boolean;
  /** Another picture to wait behind than the landing's: `/map/<name>.webp` and `<name>-phone.webp`. */
  picture?: string;
  /** Come down from orbit first. A number holds there, that many seconds in. */
  fall?: boolean | number;
  /** The workspace: above all of India until a search begins, and then down. Leave out where the map only shows a town. */
  sky?: Sky | undefined;
  /** The camera is down, or was never up. Also called if the map can't start. */
  onArrive?(): void;
  /** What to call the place the calls are for. "You", unless the reader is playing someone else. */
  origin?: string;
  /** A place chosen anywhere in India: its roads, from `/api/area`, where `sky.home` isn't in a town. */
  area?: { id: string; map: (TownData & { origin: { lat: number; lng: number } }) | null } | undefined;
  /** Shops to show round the place before any search: the invented ones, or the real ones. Never called. */
  pins?: readonly Pin[] | undefined;
  t: Translate;
}

export interface Pin {
  id: string;
  name: string;
  name_local?: string | undefined;
  lat: number;
  lng: number;
  /** Written beside the name, e.g. "Simulated". */
  tag?: string | undefined;
}

export interface Sky {
  up: boolean;
  /** The chosen town, one point of light from there. */
  home: { name: string; lat: number; lng: number };
  /** Come down by flying. Otherwise one picture fades into the other. */
  fly: boolean;
  /** The map lies under the whole page, and this much of it is covered, in pixels. Null: nothing is. */
  covered: (() => { right: number; bottom: number }) | null;
  /** Changes when what covers the map changes without the map changing size: then it is fitted again. */
  cover?: string | undefined;
}

/** Seconds from there to the street. Calls don't wait for it. */
const DROP_S = 3;
const flat = ({ lat, lng }: { lat: number; lng: number }) => {
  const [x, y] = project(lng, lat);
  return { x, z: -y };
};

/** For when a question asks about a place that isn't in the picture yet: the camera gets there first, and then all is still. */
const GLIDE_MS = 1500;
const AREAS: PlaceName[] = PUNE_AREAS.map(({ name, lng, lat }) => {
  const [x, y] = project(lng, lat);
  return { x, y, town: false, area: true, en: name };
});

const calmQuery = "(prefers-reduced-motion: reduce)";
const isPhone = (width: number) => width < 760;
/** Once is enough: whoever comes back from another page finds the town as they left it. */
let fallen = false;

export function TownView({ state, real, looking = false, speaking, loud = null, frame, held = false, asleep = false, dim = false, flow = true, wide = false, start = "phaltan", still, hero = false, picture = "poster", fall = false, sky, onArrive, origin, area, pins, t }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const sizes = useRef(new Map<string, Size>());
  const over = useRef<Box[] | null>(null);
  const before = useRef<Before>(new Map());
  const seen = useRef<Layout | null>(null);
  const [town, setTown] = useState<Town | null>(null);
  const [places, setPlaces] = useState<PlaceName[]>([]);
  const up = sky?.up ?? false;
  const home = sky?.home;
  const inTown = home && townAt(home);
  /** A town's id, or a chosen place's. */
  const here: string = inTown ?? (home && area ? area.id : start);
  const placed = area && here === area.id ? area : null;
  /** What this map has already, or is getting. */
  const has = useRef(new Set<string>());
  const model = useMemo(() => {
    if (real) return real;
    const seen = sceneModel(state, speaking);
    // From up there a street is less than a pixel. Shops wait for the ground.
    if (up && home) return { ...seen, origin: flat(home), shops: [], threads: [], active: null };
    if (state.started || !home) return seen;
    const marks = (pins ?? []).map((p) => ({ id: p.id, seed: markSeed(here, p.id), name: p.name, ...flat(p), state: "unreached" as const, approx: false }));
    return { ...seen, origin: flat(home), shops: marks };
  }, [real, state, speaking, up, home, pins, here]);
  const refit = useRef<(() => void) | null>(null);
  const now = useRef({ model, frame, onArrive, sky, here, placed });
  now.current = { model, frame, onArrive, sky, here, placed };
  /** No map: the pictures fade into each other, and nobody else says when. */
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (failed && !up) now.current.onArrive?.(); }, [failed, up]);
  const veil = useRef<HTMLCanvasElement>(null);
  /** The globe comes later when the page opened on a town. */
  const globe = useRef<Promise<void> | null>(null);
  const wasUp = useRef<boolean | null>(null);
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
      const { here, placed } = now.current;
      const known = isTown(here);
      // A place's roads may still be on their way. Then they come in later, like another town's.
      has.current = new Set(known || placed ? [here] : []);
      const [scene, data, globe, web] = await Promise.all([
        import("@/scene/host.tsx"), known ? loadTown(here) : streetsOf(placed),
        falls || now.current.sky?.up ? import("@/scene/globe.ts").then(({ Globe }) => Globe.load()) : null,
        hero && known ? loadWeb(here) : null,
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
        hero: hero ? { lite: phone || matchMedia("(pointer: coarse)").matches } : undefined,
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
      let was = "";
      const fit = () => {
        over.current = null;
        const { clientWidth: w, clientHeight: h } = host;
        const inset = now.current.sky?.covered?.() ?? { right: 0, bottom: 0 };
        // After the way down the map gives back what lies under the page beside it. What is left must not move.
        const free = `${w - inset.right} ${h - inset.bottom}`;
        made?.resize(w, h, inset, free === was);
        if (free !== was) town.open(shot(now.current.model.active));
        was = free;
        // A resized canvas is empty until it is drawn, and this comes just before the page is painted.
        if (now.current.sky) town.now();
      };
      if (hero && data.roads.length > 0) town.addStreets(centreOf(here, placed), new scene.Roads(data));
      if (globe) town.addSky(globe);
      if (globe && web && isTown(here)) {
        has.current.add(webOf(here));
        town.addWeb(web);
      }
      if (now.current.sky) made.resize(host.clientWidth, host.clientHeight, now.current.sky.covered?.());
      town.open(shot(null));
      town.sync(now.current.model);
      await town.ready();
      if (gone) return made.close();
      if (now.current.sky?.up && globe) town.orbit(flat(now.current.sky.home));
      if (falls) town.fall(typeof fall === "number" ? fall : undefined);
      else arrive();
      refit.current = fit;
      observer = new ResizeObserver(fit);
      observer.observe(host);
      setTown(town);
    };
    let observer: ResizeObserver | undefined;
    const broken = (error: unknown) => {
      console.error("The map could not start; the picture of the town stays.", error);
      if (gone) return;
      setNight(false);
      setFailed(true);
      arrive();
    };
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
    const handle = idle(() => void start().catch(broken), { timeout: 1500 });
    return () => {
      gone = true;
      (window.cancelIdleCallback ?? clearTimeout)(handle);
      observer?.disconnect();
      refit.current = null;
      made?.close();
    };
  }, [still, flow, hero, fall, putLabels]);

  useLayoutEffect(() => { refit.current?.(); }, [sky?.cover]);

  // Up and down between India and the town.
  useLayoutEffect(() => {
    if (!town || !home) return;
    const before = wasUp.current;
    wasUp.current = up;
    const calm = still || matchMedia(calmQuery).matches;
    /** One picture into the other: the old one lies over the new one and goes. */
    const cross = (change: () => void) => {
      const [from, over] = [canvas.current, veil.current];
      if (!from || !over) return change();
      town.now();
      [over.width, over.height] = [from.width, from.height];
      [over.style.width, over.style.height] = [`${from.clientWidth || from.width}px`, `${from.clientHeight || from.height}px`];
      over.getContext("2d")?.drawImage(from, 0, 0);
      for (const a of over.getAnimations()) a.cancel();
      change();
      over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: "linear" });
    };
    if (up) {
      if (before === true) return town.orbit(flat(home));
      if (before === null) return;
      const there = now.current.here;
      const web = isTown(there) ? webOf(there) : null;
      globe.current ??= Promise.all([import("@/scene/globe.ts").then(({ Globe }) => Globe.load()), !web || has.current.has(web) ? null : loadWeb(there as TownId)]).then(([g, roads]) => {
        if (web) has.current.add(web);
        town.addSky(g);
        if (roads) town.addWeb(roads);
      });
      let gone = false;
      void globe.current.then(() => { if (!gone) cross(() => town.orbit(flat(home))); }).catch((error: unknown) => console.error("The globe could not load.", error));
      return () => { gone = true; };
    }
    if (!before) return;
    if (now.current.sky?.fly && !calm && !isPhone(innerWidth)) {
      setFalling(true);
      town.land(DROP_S);
      return;
    }
    cross(() => town.land(0));
    now.current.onArrive?.();
  }, [town, up, home, still]);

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

  // The towns this search is in or may get to. A map that was once here stays: nothing below has to be undone.
  const road = wide && isTown(here) && here !== "pune";
  useEffect(() => {
    if (!town) return;
    /** Once each, and again after a failure. */
    const once = (what: string, bring: () => Promise<void>) => {
      if (has.current.has(what)) return;
      has.current.add(what);
      bring().catch((error: unknown) => {
        has.current.delete(what);
        console.error(`The map of ${what} could not load.`, error);
      });
    };
    const roads = () => import("@/scene/host.tsx").then(({ Roads }) => Roads);
    if (!isTown(here)) {
      // A place's map is drawn once it has come. Without streets there is nothing to add.
      if (placed) once(here, async () => {
        const [data, Roads] = [streetsOf(placed), await roads()];
        if (hero && data.roads.length > 0) town.addStreets(centreOf(here, placed), new Roads(data));
        await town.addTown(data);
      });
    } else for (const id of road ? [here, "phaltan", "baramati"] as const : [here]) {
      once(id, async () => {
        const [data, Roads] = await Promise.all([loadTown(id), roads()]);
        if (hero) town.addStreets(flat(MAPPED[id]), new Roads(data));
        await town.addTown(data);
      });
      if (hero && sky) once(webOf(id), async () => town.addWeb(await loadWeb(id)));
    }
    if (road) once("region", async () => {
      const [region, Roads] = await Promise.all([loadRegion(), roads()]);
      if (hero) town.addFarRoads(new Roads(region));
      town.addRegion(region);
      // Villages without a Marathi name in OpenStreetMap are left out rather than shown in the wrong script.
      setPlaces((all) => [...all, ...region.places.filter((p) => p.town || p.mr)]);
    });
    if (here === "pune") once("areas", async () => setPlaces((all) => [...all, ...AREAS]));
  }, [town, here, placed, road, hero, sky]);
  useEffect(() => { town?.name(places); }, [town, places]);

  useEffect(() => {
    if (!town) return;
    // Order matters: take in the last event before holding, and let go before moving on.
    if (!stop) town.hold(false);
    town.sync(model);
    town.look(frame(model, isPhone(box.current?.clientWidth ?? 0)));
    if (!stop) return;
    const { target, origin } = model;
    const glides = held && !asleep && !still && target && Math.hypot(target.x - origin.x, target.z - origin.z) < TOWN_REACH && !matchMedia(calmQuery).matches;
    if (!glides) return town.hold(true);
    const there = setTimeout(() => town.hold(true), GLIDE_MS);
    return () => clearTimeout(there);
  }, [town, model, frame, stop, held, asleep, still]);

  useEffect(() => { town?.hear(loud); }, [town, loud]);

  const place = state.started?.origin.name ?? "";
  const name = (id: string | null) => {
    if (real) return real.shops.find(s => s.id === id)?.name ?? "";
    const lead = state.leads.find((l) => l.lead_id === id);
    return lead ? shopName(lead.shop, t.lang) : "";
  };
  const label = (id: string) => (el: HTMLElement | null) => {
    if (el) labels.current.set(id, el);
    else labels.current.delete(id);
  };

  return (
    <div ref={box} className={css.town} data-held={held || dim || undefined} data-ready={town ? "" : undefined} data-falling={falling || undefined} data-up={up || undefined}>
      {hero && <picture>
        {night && <source media="(prefers-reduced-motion: reduce) and (max-width: 759px)" srcSet="/map/poster-phone.webp" />}
        {night && <source media="(prefers-reduced-motion: reduce)" srcSet="/map/poster.webp" />}
        <source media="(max-width: 759px)" srcSet={`/map/${night ? "night" : picture}-phone.webp`} />
        <img className={css.poster} src={`/map/${night ? "night" : picture}.webp`} alt="" fetchPriority="high" />
      </picture>}
      {/* Without a map there is only a picture of Phaltan's streets. For another town, India stays. */}
      {sky && <picture><source media="(max-width: 759px)" srcSet={`/map/${picture}-night-phone.webp`} /><img className={css.poster} data-sky="" data-off={up || here !== "phaltan" ? undefined : ""} src={`/map/${picture}-night.webp`} alt="" /></picture>}
      <canvas ref={canvas} className={css.canvas} role="img" aria-label={t("map.label", { place: townName(place || home?.name || "", t.lang) })} />
      {sky && <canvas ref={veil} className={css.veil} aria-hidden="true" />}
      <ul className={css.labels}>
        <li ref={label("origin")} className={css.you}><i />{looking && <b className={css.sweep} aria-hidden="true" />}<span>{up && home ? townName(home.name, t.lang) : origin ?? t("map.you")}</span></li>
        {places.map((p, i) => (
          <li key={`place-${i}`} ref={label(`place-${i}`)} className={css.place} data-town={p.town || undefined} data-area={p.area}><span>{p.town || p.area ? townName(p.en, t.lang) : p[t.lang] ?? p.en}</span></li>
        ))}
        {!real && !up && !state.started && pins?.map((p) => (
          <li key={p.id} ref={label(p.id)} className={css.shop} data-state="unreached">
            <i />
            <span><ShopName shop={{ name: p.name, ...(p.name_local && { name_local: p.name_local }) }} lang={t.lang} />{p.tag && <em className={css.tag}>{p.tag}</em>}</span>
          </li>
        ))}
        {real?.shops.map(shop => (
          <li key={shop.id} ref={label(shop.id)} className={css.shop} data-state={shop.state} data-approx={shop.approx || undefined} data-ring={shop.ring || undefined}>
            <i />
            {/* On the orbit: where it was found, said on a hover or a tap, because its place on the map says nothing. */}
            <span tabIndex={shop.ring ? 0 : undefined}>
              {shop.name}{shop.approx && <span className="sr-only"> ({t("map.approx")})</span>}
              {shop.ring && <em className={css.web}>{[t("map.web"), shop.web, t("map.unlocated")].filter(Boolean).join(" · ")}</em>}
            </span>
          </li>
        ))}
        {!real && !up && leads(state).map((lead) => {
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

const isTown = (id: string): id is TownId => Object.hasOwn(MAPPED, id);
const streetsOf = (placed: Props["area"] | null): TownData => (placed?.map ? inScene(placed.map) : NO_STREETS);
const centreOf = (id: string, placed: Props["area"] | null) => (isTown(id) ? flat(MAPPED[id]) : flat(placed?.map?.origin ?? { lat: 0, lng: 0 }));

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
export function MapCredit({ className, night = false, buildings = true }: { className?: string | undefined; night?: boolean; buildings?: boolean }) {
  return (
    <p data-over-map className={[css.credit, className].filter(Boolean).join(" ")} lang="en">
      <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      {buildings && <>{" · "}<a href="https://github.com/microsoft/GlobalMLBuildingFootprints">Buildings: Microsoft, ODbL</a></>}
      {night && <>{" · "}<a href="https://earthobservatory.nasa.gov/features/NightLights">Night lights: NASA Earth Observatory</a></>}
    </p>
  );
}
