"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button.tsx";
import { Growing } from "@/components/Growing.tsx";
import { Mark } from "@/components/Mark.tsx";
import { Camera, Thumb, useShow, Which } from "@/components/Show.tsx";
import { Mic, TimeLine, useSpeak } from "@/components/Speak.tsx";
import type { Limits as Values } from "@/lib/app/limits.ts";
import { LANG_NAME, rupees, shopName, townName, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import type { Town } from "@/lib/app/towns.ts";
import { HAS_API, type Source } from "@/lib/live/api.ts";
import type { SearchProblem } from "@/lib/live/use-search.ts";
import { match } from "@/lib/run/match.ts";
import { listed } from "@/lib/run/listed.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import css from "./Ask.module.css";
import { Limits } from "./Limits.tsx";

/** What the buyer wants, as they left it. */
export interface Wanted { text: string; limits: Values; speaks: UiLang; source?: Source }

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
  /** Where the search starts: chosen at the top of the page. */
  town: Town;
  /** There is more than one to choose from. */
  choice: boolean;
  onWatch(id: string): void;
  t: Translate;
}

/** The first page: the question, its limits, and the language the shops are called in. */
export function Ask({ wanted, onChange, onFind, problem, recordings, town, choice, onWatch, t }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [empty, setEmpty] = useState(false);
  const instead = useRef<HTMLDivElement>(null);
  useEffect(() => { if (problem) instead.current?.scrollIntoView({ block: "nearest" }); }, [problem]);
  const wish = match(wanted.text);
  // A town in the words is only heard, not followed: `match` says Phaltan when there is none.
  const own = [town.name, town.from].some((n) => [n, townName(n, "mr"), townName(n, "hi")].some((w) => wish.unknown?.toLowerCase().includes(w.toLowerCase())));
  const elsewhere = wish.unknown ? (own ? null : wish.unknown) : wish.town !== "phaltan" && wish.town !== town.id ? townName("Baramati", t.lang) : null;
  /** The words of a recording or a photo, put where they can be corrected. Nothing is searched for yet. */
  const fill = (source: Source) => (text: string) => {
    setEmpty(false);
    onChange({ ...wanted, text: text.slice(0, MAX_TEXT), source });
    // On a phone the focus would bring the keyboard up over the words.
    if (matchMedia("(hover: hover)").matches) field.current?.focus();
  };
  const speak = useSpeak(fill("voice"), t);
  const show = useShow(t.lang, fill("photo"), t);
  const busy = speak.busy || show.busy;
  const type = (text: string) => {
    setEmpty(false);
    if (speak.note) speak.cancel();
    // Typing instead of choosing, or starting over, is done with the photo.
    if (show.problem || show.phase === "choosing" || !text) show.clear();
    onChange({ ...wanted, text, source: text ? wanted.source : undefined });
  };
  const place = elsewhere && t(choice ? "app.origin" : "app.origin.only", { place: elsewhere, from: townName(town.from, t.lang) });
  const note = empty ? t("app.empty") : speak.note ?? place;
  const find = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (wanted.text.trim()) return onFind();
    setEmpty(true);
    field.current?.focus();
  };
  // The one that is about what they asked for comes first.
  const wishFor = wish.plays && PLAYS[wish.plays];
  const watch = listed(recordings).toSorted((a, b) => Number(b.id === wishFor) - Number(a.id === wishFor));
  return (
    <form className={css.ask} onSubmit={find} noValidate {...(HAS_API && !busy && show.drop)}>
      <i className={css.you} aria-hidden="true" />
      <h1><label htmlFor="need">{t("app.question")}</label></h1>
      <div className={css.field} data-listening={speak.phase === "listening" || undefined} data-over={show.over || undefined}>
        <Thumb show={show} t={t} />
        <Growing
          ref={field} id="need" autoComplete="off" enterKeyHint="go" maxLength={MAX_TEXT} placeholder={busy || show.thumb ? "" : t("app.placeholder")} readOnly={busy}
          aria-describedby="need-note" aria-invalid={empty || undefined} data-focus="" value={wanted.text} onValue={type}
        />
        {HAS_API && <><Mic speak={speak} disabled={show.busy} t={t} /><Camera show={show} disabled={speak.busy} t={t} /></>}
        <TimeLine speak={speak} />
      </div>
      <p id="need-note" className={css.note} role="status">{note}</p>
      {/* Says how long a photo is kept before the first one is taken, not after. */}
      {HAS_API && <p id="photo-note" className={css.keeps} data-now={show.quiet ? undefined : ""} role="status">{show.note}</p>}
      <Which show={show} t={t} />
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
      <div className={css.go}><Button type="submit" disabled={busy}>{t("app.find")}</Button></div>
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
