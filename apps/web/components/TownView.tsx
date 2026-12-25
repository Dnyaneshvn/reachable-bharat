"use client";

import { leads, type RunState, type Speaker } from "@reachable/run";
import { useEffect, useMemo, useRef, useState } from "react";
import { townName, type Translate } from "@/lib/i18n/index.ts";
import { loadRegion, loadTown, type PlaceName } from "@/lib/map/load.ts";
import { sceneModel, type SceneModel } from "@/scene/model.ts";
import type { Shot, Town } from "@/scene/town.ts";
import css from "./TownView.module.css";

interface Props {
  state: RunState;
  speaking: Speaker | null;
  /** Where the camera should look, given what is on the map and whether this is a phone. */
  frame(model: SceneModel, phone: boolean): Shot;
  /** The buyer is deciding: drain the colour and draw nothing new. */
  held?: boolean;
  /** Load the road to Baramati and the town at the end of it. */
  wide?: boolean;
  still: boolean;
  t: Translate;
}

const calmQuery = "(prefers-reduced-motion: reduce)";
const isPhone = (width: number) => width < 760;

export function TownView({ state, speaking, frame, held = false, wide = false, still, t }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const [town, setTown] = useState<Town | null>(null);
  const [places, setPlaces] = useState<PlaceName[]>([]);
  const model = useMemo(() => sceneModel(state, speaking), [state, speaking]);
  const now = useRef({ model, frame, held });
  now.current = { model, frame, held };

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
        onPlace(id, x, y, visible, above) {
          const label = labels.current.get(id);
          if (!label) return;
          label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
          label.style.visibility = visible ? "visible" : "hidden";
          label.toggleAttribute("data-above", above);
        },
      });
      const shot = (active: string | null) =>
        now.current.frame({ ...now.current.model, active }, isPhone(host.clientWidth));
      const fit = () => {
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
  }, [still]);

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
    if (!held) town.hold(false);
    town.sync(model);
    town.look(frame(model, isPhone(box.current?.clientWidth ?? 0)));
    if (held) town.hold(true);
  }, [town, model, frame, held]);

  const place = state.started?.origin.name ?? "";
  const label = (id: string) => (el: HTMLElement | null) => {
    if (el) labels.current.set(id, el);
    else labels.current.delete(id);
  };

  return (
    <div ref={box} className={css.town} data-held={held || undefined} data-ready={town ? "" : undefined}>
      <picture>
        <source media="(max-width: 759px)" srcSet="/map/poster-phone.webp" />
        <img className={css.poster} src="/map/poster.webp" alt="" fetchPriority="high" />
      </picture>
      <canvas ref={canvas} className={css.canvas} role="img" aria-label={t("map.label", { place: townName(place, t.lang) })} />
      <ul className={css.labels}>
        <li ref={label("origin")} className={css.you}><i />{t("map.you")}</li>
        {places.map((p, i) => (
          <li key={`place-${i}`} ref={label(`place-${i}`)} className={css.place} data-town={p.town || undefined}><span>{p.town ? townName(p.en, t.lang) : p[t.lang] ?? p.en}</span></li>
        ))}
        {leads(state).map((lead) => {
          const shop = model.shops.find((s) => s.id === lead.lead_id)!;
          return (
            <li key={lead.lead_id} ref={label(lead.lead_id)} className={css.shop} data-state={shop.state}>
              <i />
              <span>{lead.shop.name}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Required wherever the map shows (ODbL). Each frame places it on a part of the map nothing covers. */
export function MapCredit({ className }: { className?: string | undefined }) {
  return (
    <p className={[css.credit, className].filter(Boolean).join(" ")} lang="en">
      <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      {" · "}
      <a href="https://github.com/microsoft/GlobalMLBuildingFootprints">Buildings: Microsoft, ODbL</a>
    </p>
  );
}
