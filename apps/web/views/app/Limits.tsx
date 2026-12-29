"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { rupees, type Translate } from "@/lib/i18n/index.ts";
import { amount, KM, MAX_REAL_BUDGET, WHEN, type Limits as Values } from "@/lib/app/limits.ts";
import css from "./Limits.module.css";

type Part = "price" | "by" | "km";

/** The limits as a sentence. Each part of it opens its own small editor underneath; Escape puts it back as it was. */
export function Limits({ value, onChange, t, real = false }: { real?: boolean; value: Values; onChange(next: Values): void; t: Translate }) {
  const [open, setOpen] = useState<Part | null>(null);
  const [draft, setDraft] = useState("");
  const [overLimit, setOverLimit] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(null), [real]);
  const editor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    editor.current?.querySelector<HTMLElement>("input, [aria-pressed=true]")?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(null); };
    addEventListener("pointerdown", away);
    return () => removeEventListener("pointerdown", away);
  }, [open]);

  const close = (part: Part) => {
    setOpen(null);
    box.current?.querySelector<HTMLElement>(`[data-part=${part}]`)?.focus();
  };
  const set = (part: Part, next: Partial<Values>) => {
    onChange({ ...value, ...next });
    close(part);
  };
  const setPrice = () => {
    const price = amount(draft);
    if (price !== null && price > MAX_REAL_BUDGET) {
      setOverLimit(true);
      return;
    }
    set("price", { price });
  };
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      close(open);
    }
    if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      // It stands inside the question's form: Enter here sets the price, it doesn't start the search.
      e.preventDefault();
      setPrice();
    }
  };

  const part = (name: Part, words: string) => (
    <button
      type="button" data-part={name} aria-expanded={open === name} aria-controls={open === name ? "limit" : undefined}
      onClick={() => { setOverLimit(false); setDraft(value.price === null ? "" : String(value.price)); setOpen(open === name ? null : name); }}
    >{words}</button>
  );
  const choices = <T extends string | number>(all: readonly T[], now: T, words: (v: T) => string, pick: (v: T) => void): ReactNode => (
    <div className={css.choices}>
      {all.map((v) => <button key={v} type="button" aria-pressed={v === now} onClick={() => pick(v)}>{words(v)}</button>)}
    </div>
  );

  return (
    <div ref={box} role="group" aria-label={t("app.limits")} onKeyDown={keys}>
      <p className={css.sentence}>
        {part("price", value.price === null ? t("app.price.any") : t("app.price.under", { price: rupees(value.price) }))}
        {!real && <>
          <i aria-hidden="true">·</i>
          {part("by", t(`app.by.${value.by}`))}
          <i aria-hidden="true">·</i>
          {part("km", t("app.km", { km: value.km }))}
        </>}
      </p>
      {open && (
        <div ref={editor} id="limit" role="group" aria-label={t(`app.${open}.ask`)} className={css.editor} key={open}>
          <p aria-hidden="true">{t(`app.${open}.ask`)}</p>
          {open === "price" ? (
            <div className={css.price}>
              <label>
                <span aria-hidden="true">₹</span>
                <input type="text" inputMode="numeric" autoComplete="off" aria-label={t("app.price.ask")}
                  aria-invalid={overLimit || undefined} aria-describedby={overLimit ? "budget-error" : undefined}
                  value={draft} onChange={(e) => { setDraft(e.target.value); setOverLimit(false); }} />
              </label>
              <button type="button" onClick={setPrice}>{t("app.price.set")}</button>
              <button type="button" aria-pressed={value.price === null} onClick={() => set("price", { price: null })}>{t("app.price.any")}</button>
              {overLimit && <p id="budget-error" className={css.error} role="alert">{t("app.price.limit", { max: rupees(MAX_REAL_BUDGET) })}</p>}
            </div>
          ) : open === "by" ? choices(WHEN, value.by, (v) => t(`app.by.${v}`), (by) => set("by", { by }))
            : choices(KM, value.km as (typeof KM)[number], (km) => `${km} km`, (km) => set("km", { km }))}
        </div>
      )}
    </div>
  );
}
