"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Town } from "@/lib/app/towns.ts";
import { address, LANG_NAME, isUiLang, type Translate } from "@/lib/i18n/index.ts";
import css from "./Place.module.css";

/** Where the search starts, written like an address. It opens the list of towns there are. */
export function Place({ towns, town, onChoose, t }: { towns: readonly Town[]; town: Town; onChoose(next: Town): void; t: Translate }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", away);
    addEventListener("focusin", away);
    return () => { removeEventListener("pointerdown", away); removeEventListener("focusin", away); };
  }, [open]);
  const close = () => {
    setOpen(false);
    line.current?.focus();
  };
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") close();
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>("li button")];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };
  const now = address(town, t.lang);
  return (
    <div ref={box} className={css.place} onKeyDown={keys}>
      <button ref={line} type="button" className={css.line} aria-expanded={open} aria-controls={open ? "towns" : undefined} aria-label={t("app.town", { town: now })} onClick={() => setOpen(!open)}>
        {now}
        <svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      {open && (
        <div id="towns" role="group" aria-label={t("app.town.ask")} className={css.towns}>
          <ul>
            {towns.map((one) => {
              const speaks = one.lang.slice(0, 2);
              return (
                <li key={one.id}>
                  <button type="button" aria-pressed={one.id === town.id} onClick={() => { onChoose(one); close(); }}>
                    <span>{address(one, t.lang)}</span>
                    <span lang={speaks}>{isUiLang(speaks) ? LANG_NAME[speaks] : new Intl.DisplayNames([one.lang], { type: "language" }).of(speaks)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p>{t("app.town.note")}</p>
        </div>
      )}
    </div>
  );
}
