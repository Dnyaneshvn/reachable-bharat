"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button.tsx";
import { Mark } from "@/components/Mark.tsx";
import type { Limits as Values } from "@/lib/app/limits.ts";
import { LANG_NAME, rupees, shopName, townName, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import type { SearchProblem } from "@/lib/live/use-search.ts";
import { match } from "@/lib/run/match.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import css from "./Ask.module.css";
import { Limits } from "./Limits.tsx";

/** What the buyer wants, as they left it. */
export interface Wanted { text: string; limits: Values; speaks: UiLang }

/** Longer than a title, shorter than the 1,000 characters the API takes. */
const MAX_TEXT = 300;
// Marathi first: the town speaks it.
const SPOKEN: UiLang[] = ["mr", "hi", "en"];
const PLAYS = { net: "phaltan-net-found", walker: "phaltan-widen", geyser: "phaltan-declined" } as const;

interface Props {
  wanted: Wanted;
  onChange(next: Wanted): void;
  onFind(): void;
  problem: SearchProblem | { kind: "recording" } | null;
  recordings: RecordingInfo[];
  onWatch(id: string): void;
  t: Translate;
}

/** The first page: the question, its limits, and the language the shops are called in. */
export function Ask({ wanted, onChange, onFind, problem, recordings, onWatch, t }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const [empty, setEmpty] = useState(false);
  const instead = useRef<HTMLDivElement>(null);
  useEffect(() => { if (problem) instead.current?.scrollIntoView({ block: "nearest" }); }, [problem]);
  const wish = match(wanted.text);
  const elsewhere = wish.unknown ?? (wish.town === "baramati" ? townName("Baramati", t.lang) : null);
  const find = (e: FormEvent) => {
    e.preventDefault();
    if (wanted.text.trim()) return onFind();
    setEmpty(true);
    field.current?.focus();
  };
  // The one that is about what they asked for comes first.
  const wishFor = wish.plays && PLAYS[wish.plays];
  const watch = recordings.toSorted((a, b) => Number(b.id === wishFor) - Number(a.id === wishFor));
  return (
    <form className={css.ask} onSubmit={find} noValidate>
      <i className={css.you} aria-hidden="true" />
      <h1><label htmlFor="need">{t("ask.question")}</label></h1>
      <input
        ref={field} id="need" type="text" autoComplete="off" enterKeyHint="go" maxLength={MAX_TEXT} placeholder={t("app.placeholder")}
        aria-describedby="need-note" aria-invalid={empty || undefined} data-focus=""
        value={wanted.text} onChange={(e) => { setEmpty(false); onChange({ ...wanted, text: e.target.value }); }}
      />
      <p id="need-note" className={css.note} role="status">{empty ? t("app.empty") : elsewhere && t("app.origin", { place: elsewhere })}</p>
      <Limits value={wanted.limits} onChange={(limits) => onChange({ ...wanted, limits })} t={t} />
      <fieldset className={css.speaks}>
        <legend>{t("app.speaks")}</legend>
        {SPOKEN.map((l) => (
          <label key={l} lang={l}>
            <input type="radio" name="speaks" value={l} checked={l === wanted.speaks} onChange={() => onChange({ ...wanted, speaks: l })} />
            {LANG_NAME[l]}
          </label>
        ))}
      </fieldset>
      <div className={css.go}><Button type="submit">{t("app.find")}</Button></div>
      <div ref={instead}>
      <div role="alert" className={css.trouble}>
        {problem?.kind === "detail" ? <><p>{t("app.trouble.detail")}</p><p className={css.asked}>{problem.question}</p></>
          : problem && <p>{t(`app.trouble.${problem.kind}`)}</p>}
      </div>
      {problem && problem.kind !== "detail" && (
        <ul className={css.recorded}>
          {watch.map((r) => (
            <Line key={r.id} mark={r.mark && <Mark small seed={r.mark.seed} look={r.mark.look} />} title={(t.lang === "en" && r.item_en) || r.item} onClick={() => onWatch(r.id)}>
              {!r.search ? null : "declined" in r.search ? t("watch.declined", { town: townName(r.search.declined, t.lang) })
                : t("watch.found", { shop: shopName(r.search.found, t.lang), price: r.search.price === null ? "" : rupees(r.search.price) })}
            </Line>
          ))}
        </ul>
      )}
      </div>
    </form>
  );
}

/** One search in a list of them. */
export function Line({ mark, title, children, onClick }: { mark?: ReactNode; title: string; children: ReactNode; onClick(): void }) {
  return (
    <li className={css.line}>
      <button type="button" onClick={onClick}>
        <span className={css.mark}>{mark}</span>
        <span><b>{title}</b><span>{children}</span></span>
      </button>
    </li>
  );
}
