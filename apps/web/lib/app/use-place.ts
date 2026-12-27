"use client";

/** Finding a place as the buyer types, the buyer's own location, and what is known round a place. */
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiProblem, fetchArea, findPlaces, placeAt } from "@/lib/live/api.ts";
import { readArea, readPlace, readPlaces, round, type Area, type Place } from "./places.ts";

/** After the buyer stops typing (docs/API.md, "Anywhere"). */
export const QUIET_MS = 250;
export const MIN_Q = 2;
export const MAX_Q = 80;

export type Found = { status: "idle" } | { status: "looking" } | { status: "found"; places: Place[] } | { status: "failed" };

/** Places for what is typed. An answer to an older question is dropped. */
export function usePlaces(typed: string): Found {
  const q = typed.trim().slice(0, MAX_Q);
  const [found, setFound] = useState<Found & { q?: string }>({ status: "idle" });
  useEffect(() => {
    if (q.length < MIN_Q) return;
    const stop = new AbortController();
    const soon = setTimeout(() => {
      setFound({ status: "looking", q });
      findPlaces(q, stop.signal)
        .then((body) => { if (!stop.signal.aborted) setFound({ status: "found", places: readPlaces(body), q }); })
        .catch(() => { if (!stop.signal.aborted) setFound({ status: "failed", q }); });
    }, QUIET_MS);
    return () => { clearTimeout(soon); stop.abort(); };
  }, [q]);
  return q.length < MIN_Q || found.q !== q ? (q.length < MIN_Q ? { status: "idle" } : { status: "looking" }) : found;
}

export type Locating = "idle" | "asking" | "refused" | "failed" | "outside" | "nothing";

/**
 * The browser's location, only when asked, rounded to about 100 m before it leaves the page, and the named place there.
 * Resolves with the place, or with why there is none.
 */
export function findMe(geo: Geolocation | undefined): Promise<Place | Exclude<Locating, "idle" | "asking">> {
  if (!geo) return Promise.resolve("failed");
  return new Promise((done) => {
    geo.getCurrentPosition(
      ({ coords }) => {
        placeAt(round(coords.latitude), round(coords.longitude))
          .then((body) => done(readPlace((body as { place?: unknown } | null)?.place) ?? "nothing"))
          .catch((error: unknown) => done(error instanceof ApiProblem && error.code === "outside_india" ? "outside" : error instanceof ApiProblem && error.code === "not_found" ? "nothing" : "failed"));
      },
      (error) => done(error.code === 1 ? "refused" : "failed"),
      { maximumAge: 600_000, timeout: 15_000 },
    );
  });
}

export function useLocation(onPlace: (place: Place) => void) {
  const [now, setNow] = useState<Locating>("idle");
  const done = useRef(onPlace);
  done.current = onPlace;
  const locate = useCallback(() => {
    setNow("asking");
    void findMe(typeof navigator === "undefined" ? undefined : navigator.geolocation).then((got) => {
      if (typeof got === "string") return setNow(got);
      setNow("idle");
      done.current(got);
    });
  }, []);
  return { now, locate, forget: () => setNow("idle") };
}

export type Around = { status: "none" } | { status: "loading" } | { status: "ready"; area: Area } | { status: "failed"; busy: boolean };

/** Everything round a chosen place, or round a demo town's centre. The first time anybody asks it can take half a minute. */
export function useArea(place: Pick<Place, "lat" | "lng"> | undefined): Around & { again(): void } {
  const [got, setGot] = useState<{ id: string; around: Around } | null>(null);
  const [turn, setTurn] = useState(0);
  const key = place ? `${round(place.lat)},${round(place.lng)}` : "";
  useEffect(() => {
    if (!place) return;
    const stop = new AbortController();
    fetchArea(round(place.lat), round(place.lng), stop.signal)
      .then((body) => {
        if (stop.signal.aborted) return;
        const area = readArea(body);
        setGot({ id: key, around: area ? { status: "ready", area } : { status: "failed", busy: false } });
      })
      .catch((error: unknown) => { if (!stop.signal.aborted) setGot({ id: key, around: { status: "failed", busy: error instanceof ApiProblem && (error.kind === "busy" || error.kind === "cap") } }); });
    return () => stop.abort();
    // The place's point is what the area is of.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, turn]);
  const again = useCallback(() => { setGot(null); setTurn((n) => n + 1); }, []);
  const around: Around = !place ? { status: "none" } : got?.id === key ? got.around : { status: "loading" };
  return { ...around, again };
}
