"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { placeLine, type Place as Found } from "@/lib/app/places.ts";
import { fromPlace, type Town } from "@/lib/app/towns.ts";
import { MAX_Q, useLocation, usePlaces, type Locating } from "@/lib/app/use-place.ts";
import { address, LANG_NAME, isUiLang, stateName, type MessageKey, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import css from "./Place.module.css";

const named = (code: string, inLang: string) => {
  try {
    return new Intl.DisplayNames([inLang], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};
/** Odia's code in the contract is `od`, the standard's `or`. */
const iso = (lang: string) => (lang.slice(0, 2) === "od" ? "or" : lang.slice(0, 2));

/** A language's name in the reader's language, for a sentence: "Calls in Tamil". */
export const langName = (lang: string, reader: UiLang) => named(iso(lang), reader);

/** A language's name in itself, for choosing it, as the page's own languages are: தமிழ், हिंदी, English. */
export const ownName = (lang: string) => (isUiLang(iso(lang)) ? LANG_NAME[iso(lang) as UiLang] : named(iso(lang), iso(lang)));

/** "Calls in Tamil", or why they are in Hindi. */
export function callsLine(town: Town, t: Translate) {
  const lang = town.place?.language;
  if (!lang?.fallback) return t("place.calls", { lang: langName(town.lang, t.lang) });
  return lang.state_lang ? t("place.fallback", { lang: langName(lang.state_lang, t.lang) }) : t("place.fallback.state", { state: stateName(lang.state, t.lang) });
}

const LOCATING: Partial<Record<Locating, MessageKey>> = {
  asking: "place.locating", refused: "place.refused", failed: "place.unfound", outside: "place.outside", nothing: "place.nothing",
};

/** Where the search starts, written like an address. It opens a search for any place in India, and the towns. */
export function Place({ towns, town, onChoose, t, farther, ask = false, mode = "demo" }: {
  farther?: boolean;
  /** Real shops on a place nobody chose: open by itself, with the buyer's own location first. */
  ask?: boolean;
  mode?: "demo" | "real";
  towns: readonly Town[]; town: Town; onChoose(next: Town): void; t: Translate;
}) {
  const [open, setOpen] = useState(ask);
  useEffect(() => { if (ask) setOpen(true); }, [ask]);
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const found = usePlaces(open ? typed : "");
  const ids = useId();
  const close = () => {
    setOpen(false);
    line.current?.focus();
  };
  const pick = (next: Town) => {
    onChoose(next);
    setTyped("");
    close();
  };
  const here = useLocation((place) => pick(fromPlace(place)));
  useEffect(() => {
    if (!open) return;
    // Opened by itself, it offers the buyer's location first, without throwing a phone's keyboard up.
    if (ask) box.current?.querySelector<HTMLElement>("[data-locate]")?.focus({ preventScroll: true });
    else field.current?.focus();
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", away);
    addEventListener("focusin", away);
    return () => { removeEventListener("pointerdown", away); removeEventListener("focusin", away); };
  }, [open]);
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") return close();
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [field.current!, ...box.current!.querySelectorAll<HTMLElement>("li button, [data-locate]")];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };
  const now = address(town, t.lang);
  const said = LOCATING[here.now];
  const results = found.status === "found" ? found.places : [];
  const locate = (
    <>
      <button type="button" data-locate="" className={css.locate} disabled={here.now === "asking"} onClick={here.locate}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" /><path d="M8 1v3M8 12v3M1 8h3M12 8h3" /></svg>
        {t("place.locate")}
      </button>
      <p className={css.located} role="status">{said ? t(said) : ""}</p>
    </>
  );
  return (
    <div ref={box} className={css.place} onKeyDown={keys}>
      <button ref={line} type="button" className={css.line} aria-expanded={open} aria-controls={open ? `${ids}-towns` : undefined} aria-label={farther ? t("search.look") : t("app.town", { town: now })} onClick={() => setOpen(!open)}>
        {farther ? t("search.look") + " · " + now : now}
        <svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      {open && (
        <div id={`${ids}-towns`} role="group" aria-label={t("app.town.ask")} className={css.towns} data-picker="" data-asking={ask || undefined}>
          {ask && locate}
          <label className={css.find}>
            <span className="sr-only">{t("place.search")}</span>
            <input
              ref={field} type="search" value={typed} maxLength={MAX_Q} autoComplete="off" enterKeyHint="search" placeholder={t("place.search")}
              aria-describedby={`${ids}-found`} onChange={(e) => { setTyped(e.target.value); here.forget(); }}
              onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { e.preventDefault(); pick(fromPlace(results[0])); } }}
            />
          </label>
          <p id={`${ids}-found`} className={css.found} role="status">
            {found.status === "looking" ? t("place.looking") : found.status === "failed" ? t("place.failed") : found.status === "found" && results.length === 0 ? t("place.none") : ""}
          </p>
          {results.length > 0 && (
            <ul className={css.results} aria-label={t("place.search")}>
              {results.map((p) => <li key={p.id}><Choice place={p} chosen={p.id === town.id} onPick={() => pick(fromPlace(p))} t={t} /></li>)}
            </ul>
          )}
          <p className={css.or}>{t("place.towns")}</p>
          <ul>
            {towns.map((one) => (
              <li key={one.id}>
                <button type="button" aria-pressed={one.id === town.id} onClick={() => pick(one)}>
                  <span>{address(one, t.lang)}</span>
                  <span>{langName(one.lang, t.lang)}</span>
                </button>
              </li>
            ))}
          </ul>
          {!ask && locate}
          <p>{t(mode === "real" ? "app.town.note.real" : "app.town.note")}</p>
        </div>
      )}
    </div>
  );
}

function Choice({ place, chosen, onPick, t }: { place: Found; chosen: boolean; onPick(): void; t: Translate }) {
  return (
    <button type="button" aria-pressed={chosen} onClick={onPick}>
      <span><b>{place.name}</b><small>{placeLine(place)}</small></span>
      <span>{place.language.fallback ? langName("hi-IN", t.lang) : langName(place.language.lang, t.lang)}</span>
    </button>
  );
}
